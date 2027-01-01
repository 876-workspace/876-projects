import {
  type CreateIssuePlanInput,
  type CreatePlanInput,
  type IssuePlan,
  type Plan,
  type PlanDryRun,
  type PlansQuery,
  type UpdatePlanInput,
  type DocumentLink,
  planCreateSchema,
  planUpdateSchema,
  planDecisionFeedbackPayloadSchema,
  type PlanFeedback,
  type PlanFeedbackCreateInput,
  type PlanFeedbackResolveInput,
  type PlanFeedbackQuery,
  planWebUrl,
  planDocumentSummarySchema,
  planDocumentSchema,
  type PlanDocumentKind,
} from '@876/projects/contracts'
import { projectsWebOrigin } from '@876/projects/shared/projects-origins'
import { getError, type ProjectsError } from '../../http/errors.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import {
  resolveRevisionContent,
  revisionConflictError,
  dryRunResult,
  resolvePlanWriteContent,
} from './plans.content.js'
import * as repository from './plans.repository.js'
import { replaceAssociations } from './plan-associations.repository.js'
import { writeIssuePlan as persistIssuePlan } from './plan.repository.js'
import * as issues from '../issues/index.js'
import * as workStructure from '../work-structure/index.js'
import * as delivery from '../delivery/index.js'
import * as collaboration from '../collaboration/index.js'
import * as planArtifacts from '../plan-artifacts/index.js'
import { syncDecisionMentions } from '../delivery/delivery.decision-references.js'
import { planWorkSchema, type PlanWorkInput } from '@876/projects/contracts'
import { type PlanExport } from '@876/projects/contracts'
import { planLineageSchema } from '@876/projects/contracts'
import type { PlanExportRequest } from './plan-export.render.js'
import { renderPlanExport } from './plan-export.render.js'
import * as reads from './plans.reads.js'
import * as documents from './plan-documents.repository.js'
import {
  isPlanKind,
  serializePlanDetail,
  serializePlanFeedback,
  serializePlanPageSummary,
  serializePlanRecord,
  serializePlanRevisionRecord,
  serializePlanSnapshot,
  serializePlanSummary,
  toPlanRow,
} from './serializers.js'
import type {
  SerializedPlanPage,
  SerializedPlanRevision,
} from './plan-serializers.js'
import { associationTitles } from './plans.repository.js'
import { exhibitCatalog } from '@876/projects/exhibits'
import { z } from 'zod'
import { evaluateDocument, findTemplate } from '@876/projects/guidance'
import { resolveForProject } from '../preferences/index.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

/** Shared preflight for individual writes and entire folders, before persistence. */
export async function checkPlanningCompleteness(
  organizationId: string,
  projectId: string,
  documents: () => Promise<
    readonly {
      document: string
      templateKey: string
      body: string
      only?: readonly string[]
    }[]
  >
): Promise<ServiceResult<{ document: string; missingSections: string[] }[]>> {
  const preferences = await resolveForProject(organizationId, projectId, [
    'planning.completenessCheck',
  ])
  if (preferences.error !== null) return preferences
  const mode =
    preferences.data.find(
      (preference) => preference.key === 'planning.completenessCheck'
    )?.value ?? 'off'
  if (mode !== 'warn' && mode !== 'block') return { data: [], error: null }
  const incomplete = (await documents()).flatMap((document) => {
    const findings = evaluateDocument(document.templateKey, document.body, {
      only: document.only,
    })
    const sections = findTemplate(document.templateKey)!.sections
    const missingSections = findings.map(
      (finding) =>
        sections.find((section) => section.key === finding.sectionKey)!.heading
    )
    return missingSections.length
      ? [{ document: document.document, missingSections }]
      : []
  })
  if (mode === 'block' && incomplete.length)
    return {
      data: null,
      error: getError('projects/planning-incomplete', {
        details: { documents: incomplete },
      }),
    }
  return { data: incomplete, error: null }
}

function timestamp() {
  return toDbUnixSeconds(nowUnixSeconds())
}

async function scope(organizationId: string, projectRef: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return { data: { tenantId: tenant.id, projectId: project.id }, error: null }
}

export async function describeExhibits(
  organizationId: string,
  projectRef: string,
  ids: string[]
) {
  const resolved = await scope(organizationId, projectRef)
  if (resolved.error) return resolved
  const missing: string[] = []
  const exhibits = ids.flatMap((id) => {
    const entry = Object.hasOwn(exhibitCatalog, id)
      ? exhibitCatalog[id]
      : undefined
    if (!entry) {
      missing.push(id)
      return []
    }
    return [
      {
        id: entry.id,
        version: entry.version,
        carrier: entry.carrier,
        summary: entry.summary,
        whenToUse: entry.whenToUse,
        whenNotToUse: entry.whenNotToUse,
        jsonSchema: z.toJSONSchema(entry.schema),
        examples: entry.examples,
      },
    ]
  })
  return { data: { exhibits, missing }, error: null }
}

export async function list(
  organizationId: string,
  projectRef: string,
  query: PlansQuery
) {
  return listPlans(organizationId, projectRef, {
    limit: query.limit,
    starting_after: query.starting_after,
    status: query.status,
    kind: query.kind,
    goal_id: query.goalId,
    q: query.q,
    folder: query.folder,
  })
}

export async function retrieve(
  organizationId: string,
  projectRef: string,
  planId: string
): Promise<ServiceResult<Plan>> {
  return retrievePlan(organizationId, projectRef, planId)
}

export function writeIssuePlan<T extends CreateIssuePlanInput>(
  organizationId: string,
  projectId: string,
  issueId: string,
  slug: string,
  body: T
): Promise<ServiceResult<T extends { dryRun: true } ? PlanDryRun : IssuePlan>>
export async function writeIssuePlan(
  organizationId: string,
  projectId: string,
  issueId: string,
  slug: string,
  body: CreateIssuePlanInput
): Promise<ServiceResult<IssuePlan | PlanDryRun>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const result = await persistIssuePlan({
    ...body,
    bodyMarkdown: '',
    prepareContent: async (previous) => {
      const content = resolvePlanWriteContent(
        {
          body: body.bodyMarkdown,
          content: body.content,
          contentFormat: body.contentFormat,
          source: body.source,
          contentPatch: body.contentPatch,
          expectedRevisionId: body.expectedRevisionId,
        },
        previous
          ? {
              contentFormat: previous.contentFormat,
              content: previous.contentJson,
            }
          : null
      )
      if (content.error) return content
      if (content.data.format === 'markdown' && !body.bodyMarkdown)
        return {
          data: null,
          error: getError('projects/invalid-request', {
            param: 'bodyMarkdown',
            description: 'A Markdown plan revision requires bodyMarkdown.',
          }),
        }
      if (content.data.format === 'richdoc') {
        const pinError = await planArtifacts.validatePins(
          tenant.id,
          projectId,
          content.data.doc
        )
        if (pinError) return { data: null, error: pinError }
      }
      return content
    },
    expectedRevisionId: body.expectedRevisionId ?? null,
    status: body.status ?? 'active',
    tenantId: tenant.id,
    projectId,
    issueId,
    slug,
    timestamp: timestamp(),
  })
  if (result.status === 'invalid')
    return body.dryRun
      ? { data: dryRunResult({ data: null, error: result.error }), error: null }
      : { data: null, error: result.error }
  if (result.status === 'dry-run')
    return {
      data: dryRunResult({ data: result.content, error: null }),
      error: null,
    }
  if (result.status === 'primary-plan') {
    const error = getError('projects/invalid-request', {
      description: `Revise the current primary Plan ${result.planId} using projects_write resource plan action update.`,
    })
    return body.dryRun
      ? { data: dryRunResult({ data: null, error }), error: null }
      : { data: null, error }
  }
  if (result.status === 'run-closed') {
    const error = getError('projects/invalid-request', {
      description: 'The plan run must be mutable and belong to the same issue.',
    })
    return body.dryRun
      ? { data: dryRunResult({ data: null, error }), error: null }
      : { data: null, error }
  }
  if (result.status === 'completed-run') {
    return { data: null, error: getError('plan/completed') }
  }
  if (result.status === 'conflict')
    return {
      data: null,
      error: revisionConflictError(
        body.expectedRevisionId,
        result.currentRevisionId
      ),
    }
  const { page, revision, revisionCount } = result
  return {
    data: {
      object: 'projects.plan',
      webUrl: planWebUrl(
        page.projectId,
        page.id,
        projectsWebOrigin(process.env)
      ),
      id: page.id,
      tenantId: page.tenantId,
      projectId: page.projectId,
      issueId,
      runId: body.runId ?? null,
      revisionId: revision.id,
      status: body.status ?? 'active',
      sourceRef: page.sourceRef,
      createdByUserId:
        revision.draftedByKind === 'user' ? revision.draftedById : null,
      createdByExecutionId:
        revision.draftedByKind === 'execution' ? revision.draftedById : null,
      title: revision.title,
      summary: page.summary,
      bodyMarkdown: revision.bodyMarkdown,
      contentFormat:
        revision.contentFormat === 'richdoc' ? 'richdoc' : 'markdown',
      revisionCount,
      createdAt: Number(page.createdAt),
      updatedAt: Number(revision.createdAt),
    },
    error: null,
  }
}

export function create<T extends CreatePlanInput>(
  organizationId: string,
  projectRef: string,
  input: T,
  captureId?: string,
  sourceRef?: string
): Promise<ServiceResult<T extends { dryRun: true } ? PlanDryRun : Plan>>
export async function create(
  organizationId: string,
  projectRef: string,
  input: CreatePlanInput,
  captureId?: string,
  sourceRef?: string
) {
  const body = planCreateSchema.parse(input)
  const resolved = await scope(organizationId, projectRef)
  if (resolved.error) return resolved
  const authorError = await collaboration.validateExecutionAuthor(
    organizationId,
    resolved.data.projectId,
    null,
    body.authorExecutionId
  )
  if (authorError) return { data: null, error: authorError }
  const content = resolveRevisionContent({
    body: body.body,
    content: body.content,
    contentFormat: body.contentFormat,
    source: body.source,
  })
  if (content.error)
    return body.dryRun
      ? { data: dryRunResult(content), error: null }
      : { data: null, error: content.error }
  if (content.data.format === 'richdoc') {
    const pinError = await planArtifacts.validatePins(
      resolved.data.tenantId,
      resolved.data.projectId,
      content.data.doc
    )
    if (pinError)
      return body.dryRun
        ? { data: dryRunResult({ data: null, error: pinError }), error: null }
        : { data: null, error: pinError }
  }
  if (
    content.data.format === 'markdown' &&
    body.body === undefined &&
    !captureId
  ) {
    const error = getError('projects/invalid-request', {
      param: 'body',
      description: 'A Markdown plan requires a body.',
    })
    return body.dryRun
      ? { data: dryRunResult({ data: null, error }), error: null }
      : { data: null, error }
  }
  const completeness = await checkPlanningCompleteness(
    organizationId,
    resolved.data.projectId,
    async () => [
      {
        document: body.title,
        templateKey: 'plan',
        body: content.data.body,
      },
    ]
  )
  if (completeness.error) return completeness
  const result = await repository.createPlan(
    resolved.data.tenantId,
    resolved.data.projectId,
    {
      ...body,
      body: content.data.body,
      contentFormat: content.data.format,
      contentJson: content.data.format === 'richdoc' ? content.data.doc : null,
      contentSchemaVersion:
        content.data.format === 'richdoc' ? content.data.doc.version : null,
    },
    timestamp(),
    captureId,
    sourceRef ?? null
  )
  if (result.error) {
    const error = getError('projects/invalid-request', {
      description: result.error,
    })
    return body.dryRun
      ? { data: dryRunResult({ data: null, error }), error: null }
      : { data: null, error }
  }
  if (body.dryRun) return { data: dryRunResult(content), error: null }
  const retrieved = await retrieve(
    organizationId,
    resolved.data.projectId,
    result.planId!
  )
  if (retrieved.data && content.data.body) {
    await syncDecisionMentions(
      resolved.data.tenantId,
      {
        targetType: 'plan',
        targetId: retrieved.data.id,
        projectId: resolved.data.projectId,
        planId: retrieved.data.id,
        markdown: content.data.body,
      },
      {
        userId: null,
        executionId: body.authorExecutionId ?? null,
      }
    )
  }
  return retrieved.data && completeness.data.length
    ? {
        data: {
          ...retrieved.data,
          missingSections: completeness.data[0].missingSections,
        },
        error: null,
      }
    : retrieved
}

export async function history(
  organizationId: string,
  projectRef: string,
  planId: string,
  query: { limit: number; starting_after?: string }
) {
  return planHistory(organizationId, projectRef, planId, query)
}

export type { PlanExportRequest } from './plan-export.render.js'

export function update<T extends UpdatePlanInput>(
  organizationId: string,
  projectRef: string,
  planId: string,
  input: T
): Promise<ServiceResult<T extends { dryRun: true } ? PlanDryRun : Plan>>
export async function update(
  organizationId: string,
  projectRef: string,
  planId: string,
  input: UpdatePlanInput
) {
  const body = planUpdateSchema.parse(input)
  const current = await retrieve(organizationId, projectRef, planId)
  if (current.error) return current
  if (current.data.kind === 'implementation')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          'Use projects_write resource issue_plan action update to revise a canonical Issue Plan.',
      }),
    }
  if (current.data.status === 'completed')
    return { data: null, error: getError('plan/completed') }
  const authorError = await collaboration.validateExecutionAuthor(
    organizationId,
    current.data.projectId,
    null,
    body.authorExecutionId
  )
  if (authorError) return { data: null, error: authorError }
  if (body.expectedRevisionId === undefined) {
    return {
      data: null,
      error: revisionConflictError(
        undefined,
        current.data.page.currentRevisionId ?? null
      ),
    }
  }
  const latest = current.data.page
  if (body.expectedRevisionId !== latest.currentRevisionId)
    return {
      data: null,
      error: revisionConflictError(
        body.expectedRevisionId,
        latest.currentRevisionId ?? null
      ),
    }
  const hasContentWrite =
    body.body !== undefined ||
    body.content !== undefined ||
    body.source !== undefined ||
    body.contentFormat !== undefined ||
    body.contentPatch !== undefined
  const content = hasContentWrite
    ? resolvePlanWriteContent(
        {
          body: body.body,
          content: body.content,
          contentFormat: body.contentFormat,
          source: body.source,
          contentPatch: body.contentPatch,
          expectedRevisionId: body.expectedRevisionId,
        },
        { contentFormat: latest.contentFormat, content: latest.content }
      )
    : null
  if (content?.error)
    return body.dryRun
      ? { data: dryRunResult(content), error: null }
      : { data: null, error: content.error }
  if (content?.data.format === 'richdoc') {
    const pinError = await planArtifacts.validatePins(
      current.data.page.tenantId,
      current.data.projectId,
      content.data.doc
    )
    if (pinError)
      return body.dryRun
        ? { data: dryRunResult({ data: null, error: pinError }), error: null }
        : { data: null, error: pinError }
  }
  const completeness = await checkPlanningCompleteness(
    organizationId,
    current.data.projectId,
    async () => [
      {
        document: body.title ?? current.data.title,
        templateKey: 'plan',
        body: content ? content.data.body : latest.body,
      },
    ]
  )
  if (completeness.error) return completeness
  const written = await repository.updatePlan(
    current.data.page.tenantId,
    current.data.projectId,
    current.data.id,
    {
      ...body,
      // Metadata-only writes inherit the latest snapshot verbatim so rich
      // pages are never downgraded by a status change.
      body: content ? content.data.body : latest.body,
      contentFormat: content
        ? content.data.format
        : latest.contentFormat === 'richdoc'
          ? 'richdoc'
          : 'markdown',
      contentJson: content
        ? content.data.format === 'richdoc'
          ? content.data.doc
          : null
        : (latest.content ?? null),
      contentSchemaVersion: content
        ? content.data.format === 'richdoc'
          ? content.data.doc.version
          : null
        : (latest.contentSchemaVersion ?? null),
    },
    timestamp(),
    body.expectedRevisionId
  )
  if (written.status === 'not-found')
    return { data: null, error: getError('projects/plan-not-found') }
  if (written.status === 'completed-run')
    return { data: null, error: getError('plan/completed') }
  if (written.status === 'invalid-status') {
    const error = getError('projects/invalid-request', {
      param: 'status',
      description: written.error,
    })
    return body.dryRun
      ? { data: dryRunResult({ data: null, error }), error: null }
      : { data: null, error }
  }
  if (written.status === 'conflict')
    return {
      data: null,
      error: revisionConflictError(
        body.expectedRevisionId,
        written.currentRevisionId
      ),
    }
  if (written.status === 'dry-run')
    return {
      data: content
        ? dryRunResult(content)
        : { valid: true, issues: [], content: latest.content ?? latest.body },
      error: null,
    }
  const retrieved = await retrieve(organizationId, projectRef, current.data.id)
  if (retrieved.data && content?.data?.body) {
    await syncDecisionMentions(
      current.data.page.tenantId,
      {
        targetType: 'plan',
        targetId: retrieved.data.id,
        projectId: current.data.projectId,
        planId: retrieved.data.id,
        markdown: content.data.body,
      },
      {
        userId: null,
        executionId: body.authorExecutionId ?? null,
      }
    )
  }
  return retrieved.data && completeness.data.length
    ? {
        data: {
          ...retrieved.data,
          missingSections: completeness.data[0].missingSections,
        },
        error: null,
      }
    : retrieved
}

export async function linksUpdate(
  organizationId: string,
  projectRef: string,
  planId: string,
  links: DocumentLink[],
  authorUserId?: string,
  authorExecutionId?: string
) {
  const current = await retrieve(organizationId, projectRef, planId)
  if (current.error) return current
  const authorError = await collaboration.validateExecutionAuthor(
    organizationId,
    current.data.projectId,
    null,
    authorExecutionId
  )
  if (authorError) return { data: null, error: authorError }
  const invalid = await replaceAssociations(
    current.data.page,
    links,
    timestamp(),
    authorUserId,
    authorExecutionId
  )
  if (invalid)
    return {
      data: null,
      error: getError('projects/invalid-request', { description: invalid }),
    }
  return retrieve(organizationId, projectRef, current.data.id)
}

export async function createWork(
  organizationId: string,
  projectRef: string,
  planId: string,
  input: PlanWorkInput,
  authorUserId: string
) {
  const body = planWorkSchema.parse(input)
  let current = await retrieve(organizationId, projectRef, planId)
  if (current.error) return current
  if (
    current.data.associations.length +
      (body.action === 'create-issues' ? body.items.length : 1) >
    100
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'A Plan supports at most 100 associations.',
      }),
    }
  const plan = current.data
  if (body.action === 'plan') {
    const issue = await issues.retrieve(organizationId, body.issueId)
    if (issue.error) return issue
    if (issue.data.projectId !== plan.projectId)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description: 'The Issue must belong to this Project.',
        }),
      }
    const canonical = await delivery.upsertIssuePlan(
      organizationId,
      issue.data.id,
      {
        title: plan.title,
        bodyMarkdown: plan.page.body,
        summary: plan.summary,
        sourceRef: plan.id,
        status: 'active',
        createdByUserId: authorUserId,
      }
    )
    if (canonical.error) return canonical
    return linksUpdate(
      organizationId,
      projectRef,
      planId,
      [
        ...plan.associations.filter(
          (link) =>
            !(
              link.targetType === 'issue' &&
              link.targetId === issue.data.id &&
              link.relation === 'plans'
            )
        ),
        { targetType: 'issue', targetId: issue.data.id, relation: 'plans' },
      ],
      authorUserId
    )
  }
  if (body.action === 'create-goal') {
    const goal = await workStructure.goalDetails.createGoal(organizationId, {
      projectId: plan.projectId,
      key: body.key,
      name: body.name,
      description: body.description ?? plan.summary,
      startDate: body.startDate,
      targetDate: body.targetDate,
      ownerUserId: body.ownerUserId,
      actorUserId: authorUserId,
    })
    if (goal.error) return goal
    return linksUpdate(
      organizationId,
      projectRef,
      planId,
      [
        ...plan.associations,
        {
          targetType: 'goal',
          targetId: goal.data.id,
          relation: 'plans',
        },
      ],
      authorUserId
    )
  }

  const linkedGoalIds = plan.associations
    .filter((link) => link.targetType === 'goal' && link.relation === 'plans')
    .map((link) => link.targetId)
  let goalId = body.goalId
  if (goalId === undefined) {
    if (linkedGoalIds.length > 1)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description:
            'Choose one linked Goal or explicitly select No Goal before creating Issues from this Plan.',
        }),
      }
    goalId = linkedGoalIds[0] ?? null
  }
  if (goalId) {
    const goals = await workStructure.listGoals(organizationId, plan.projectId)
    if (goals.error) return goals
    if (!goals.data.some((goal) => goal.id === goalId))
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description: 'The selected Goal must belong to this Project.',
        }),
      }
  }

  let parentIssueId = body.parentIssueId ?? null
  if (parentIssueId) {
    const parent = await issues.retrieve(organizationId, parentIssueId)
    if (parent.error) return parent
    if (parent.data.projectId !== plan.projectId)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description: 'The parent Issue must belong to this Project.',
        }),
      }
    parentIssueId = parent.data.id
  }

  const linkedIssueIds: string[] = []
  for (const item of body.items) {
    const existingLink = current.data.associations.find(
      (link) =>
        link.targetType === 'issue' &&
        link.relation === 'plans' &&
        link.title === item.title
    )
    if (existingLink) {
      linkedIssueIds.push(existingLink.targetId)
      continue
    }
    const issue = await issues.create(organizationId, {
      projectId: plan.projectId,
      title: item.title,
      description: `Plan: ${plan.webUrl}${
        (item.description ?? plan.summary)
          ? `\n\n${item.description ?? plan.summary}`
          : ''
      }`,
      typeKey: item.typeKey,
      priority: item.priority,
      goalId,
      parentIssueId,
      creatorUserId: authorUserId,
    })
    if (issue.error) {
      if (linkedIssueIds.length === 0) return issue
      return {
        data: null,
        error: {
          ...issue.error,
          description: `Created or reused ${linkedIssueIds.length} of ${body.items.length} Issues (${linkedIssueIds.join(', ')}). Failed on "${item.title}": ${issue.error.description ?? issue.error.message} Retry the same batch; Issues already linked to this Plan will be reused to avoid duplication.`,
        },
      }
    }
    if (current.error) return current
    const next = await linksUpdate(
      organizationId,
      projectRef,
      planId,
      [
        ...current.data.associations,
        { targetType: 'issue', targetId: issue.data.id, relation: 'plans' },
      ],
      authorUserId
    )
    if (next.error)
      return {
        data: null,
        error: {
          ...next.error,
          description: `${next.error.description ?? next.error.message} Created Issue ${issue.data.id} ("${item.title}") was not linked, and ${linkedIssueIds.length} earlier Issue(s) remain linked${linkedIssueIds.length > 0 ? ` (${linkedIssueIds.join(', ')})` : ''}. Link ${issue.data.id} to this Plan before retrying the batch to avoid duplication.`,
        },
      }
    linkedIssueIds.push(issue.data.id)
    current = next
  }
  return current
}

// ---------------------------------------------------------------------------
// Read layer: plan retrieval, history, export, lineage, and snapshots.
// ---------------------------------------------------------------------------

export type PaginatedPlans = {
  items: SerializedPlanPage[]
  hasMore: boolean
  totalCount: null
}

export type PaginatedPlanRevisions = {
  items: SerializedPlanRevision[]
  hasMore: boolean
  totalCount: null
}

export type PlanHistoryItem = {
  object: 'projects.plan-revision'
  id: string
  planId: string
  title: string
  authorUserId: string | null
  authorExecutionId: string | null
  createdAt: number
}

async function resolveScope(organizationId: string, projectRef: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return { data: { tenant, project }, error: null }
}

async function serializePage(
  tenantId: string,
  plan: reads.ResolvedPlan['plan'],
  ownership: reads.PrimaryIssueRun
): Promise<SerializedPlanPage> {
  const [latest, revisionCount] = await Promise.all([
    reads.latestRevision(plan),
    reads.countRevisions(plan.id),
  ])
  return serializePlanRecord(plan, ownership, latest, revisionCount)
}

async function ownershipFor(
  tenantId: string,
  rows: reads.ResolvedPlan['plan'][]
): Promise<Map<string, reads.PrimaryIssueRun>> {
  return reads.primaryIssueRunForPlans(
    tenantId,
    rows.map((row) => row.id)
  )
}

const EMPTY_OWNERSHIP: reads.PrimaryIssueRun = {
  issueId: null,
  runId: null,
}

export async function listPageSummaries(
  organizationId: string,
  projectRef: string,
  query: {
    limit: number
    starting_after?: string
    issue_id?: string
    run_id?: string
  }
) {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const rows = await reads.listPlansForSummaries(
    scope.data.tenant.id,
    scope.data.project.id,
    {
      limit: query.limit,
      startingAfter: query.starting_after,
      issueId: query.issue_id,
      runId: query.run_id,
    }
  )
  const planRows = rows.slice(0, query.limit)
  const [standings, ownership] = await Promise.all([
    reads.documentStanding(
      scope.data.tenant.id,
      scope.data.project.id,
      planRows.map((row) => row.id),
      query.issue_id
    ),
    ownershipFor(scope.data.tenant.id, planRows),
  ])
  const items = planRows.map((row) => ({
    ...serializePlanPageSummary(
      toPlanRow(row, ownership.get(row.id) ?? EMPTY_OWNERSHIP)
    ),
    ...standings.get(row.id),
  }))
  return {
    data: { items, hasMore: rows.length > query.limit, totalCount: null },
    error: null,
  }
}

export async function retrievePage(
  organizationId: string,
  projectRef: string,
  planId: string
): Promise<ServiceResult<SerializedPlanPage>> {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const resolved = await reads.resolvePlanId(
    scope.data.tenant.id,
    scope.data.project.id,
    planId
  )
  if (!resolved) {
    return {
      data: null,
      error: getError('projects/plan-not-found'),
    }
  }
  const ownership = await ownershipFor(scope.data.tenant.id, [resolved.plan])
  return {
    data: await serializePage(
      scope.data.tenant.id,
      resolved.plan,
      ownership.get(resolved.plan.id) ?? EMPTY_OWNERSHIP
    ),
    error: null,
  }
}

export async function listRevisions(
  organizationId: string,
  projectRef: string,
  planId: string,
  query: { limit: number; starting_after?: string }
): Promise<ServiceResult<PaginatedPlanRevisions>> {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const resolved = await reads.resolvePlanId(
    scope.data.tenant.id,
    scope.data.project.id,
    planId
  )
  if (!resolved) {
    return {
      data: null,
      error: getError('projects/plan-not-found'),
    }
  }
  const entries = await reads.listRevisions(resolved.plan.id, {
    limit: query.limit,
    startingAfter: query.starting_after,
  })
  const items = entries
    .slice(0, query.limit)
    .map((entry) => serializePlanRevisionRecord(resolved.plan.id, entry))
  return {
    data: { items, hasMore: entries.length > query.limit, totalCount: null },
    error: null,
  }
}

export async function retrieveRevision(
  organizationId: string,
  projectRef: string,
  planId: string,
  revisionRef: string
): Promise<ServiceResult<SerializedPlanRevision>> {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const resolved = await reads.resolvePlanId(
    scope.data.tenant.id,
    scope.data.project.id,
    planId
  )
  if (!resolved) {
    return {
      data: null,
      error: getError('projects/plan-not-found'),
    }
  }
  const entry = await reads.retrieveRevisionById(resolved.plan.id, revisionRef)
  const serialized = entry
    ? serializePlanRevisionRecord(resolved.plan.id, entry)
    : null
  if (!serialized) {
    return {
      data: null,
      error: getError('projects/plan-revision-not-found'),
    }
  }
  return { data: serialized, error: null }
}

export async function listPagesByIssue(
  organizationId: string,
  projectRef: string,
  issueId: string,
  kind?: string | null
) {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const rows = await reads.listPlansByIssue(
    scope.data.tenant.id,
    scope.data.project.id,
    issueId,
    kind
  )
  const [standings, ownership] = await Promise.all([
    reads.documentStanding(
      scope.data.tenant.id,
      scope.data.project.id,
      rows.map((row) => row.id),
      issueId
    ),
    ownershipFor(scope.data.tenant.id, rows),
  ])
  const items = []
  for (const row of rows) {
    items.push({
      ...(await serializePage(
        scope.data.tenant.id,
        row,
        ownership.get(row.id) ?? EMPTY_OWNERSHIP
      )),
      ...standings.get(row.id),
    })
  }
  return { data: items, error: null }
}

export async function retrievePlanSnapshot(
  organizationId: string,
  projectRef: string,
  planId: string,
  revisionRef: string
) {
  const page = await retrievePage(organizationId, projectRef, planId)
  if (page.error !== null) return page
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const resolved = await reads.resolvePlanId(
    scope.data.tenant.id,
    scope.data.project.id,
    planId
  )
  if (!resolved) {
    return {
      data: null,
      error: getError('projects/plan-not-found'),
    }
  }
  const entry = await reads.retrieveRevisionById(resolved.plan.id, revisionRef)
  const snapshot = entry
    ? serializePlanSnapshot(page.data, entry.id, entry, {
        status: entry.status,
        summary: entry.summary,
        sourceRef: entry.sourceRef,
      })
    : null
  if (!snapshot) {
    return {
      data: null,
      error: getError('projects/plan-revision-not-found'),
    }
  }
  return { data: snapshot, error: null }
}

export async function listPlans(
  organizationId: string,
  projectRef: string,
  query: {
    limit: number
    starting_after?: string
    status?: string
    kind?: string
    goal_id?: string
    q?: string
    folder?: string
  }
) {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const rows = await reads.listPlans(
    scope.data.tenant.id,
    scope.data.project.id,
    {
      limit: query.limit,
      startingAfter: query.starting_after,
      status: query.status,
      kind: query.kind,
      goalId: query.goal_id,
      q: query.q,
      folder: query.folder,
    }
  )
  const hasMore = rows.length > query.limit
  const items = await Promise.all(
    rows.slice(0, query.limit).map(async (row) => {
      const [latest, revisionCount] = await Promise.all([
        reads.latestRevision(row),
        reads.countRevisions(row.id),
      ])
      return serializePlanSummary({
        plan: row,
        format: latest?.contentFormat === 'richdoc' ? 'richdoc' : 'markdown',
        revisionCount,
      })
    })
  )
  return { data: { items, hasMore, totalCount: null }, error: null }
}

export async function retrievePlan(
  organizationId: string,
  projectRef: string,
  planId: string
) {
  const scope = await resolvePlanReadScope(organizationId, projectRef, planId)
  if (scope.error) return { data: null, error: scope.error }
  const resolved = scope.data
  const [context, associations, latest, revisionCount, ownership] =
    await Promise.all([
      reads.planContext(
        scope.data.tenant.id,
        scope.data.project.id,
        resolved.plan.id
      ),
      reads.readAssociations(resolved.plan),
      reads.latestRevision(resolved.plan),
      reads.countRevisions(resolved.plan.id),
      ownershipFor(scope.data.tenant.id, [resolved.plan]),
    ])
  const titles = await associationTitles(
    scope.data.tenant.id,
    scope.data.project.id,
    associations
  )
  return {
    data: serializePlanDetail({
      plan: resolved.plan,
      ownership: ownership.get(resolved.plan.id) ?? EMPTY_OWNERSHIP,
      latest,
      format: latest?.contentFormat === 'richdoc' ? 'richdoc' : 'markdown',
      revisionCount,
      associations: associations.map((link) => ({
        ...link,
        title: titles.get(link.targetId) ?? null,
      })),
      pinnedRuns: context.pinnedRuns,
    }),
    error: null,
  }
}

async function resolvePlanReadScope(
  organizationId: string,
  projectRef: string,
  planId: string
) {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const resolved = await reads.resolvePlanId(
    scope.data.tenant.id,
    scope.data.project.id,
    planId
  )
  if (!resolved || !isPlanKind(resolved.plan.kind)) {
    return { data: null, error: getError('projects/plan-not-found') }
  }
  return { data: { ...scope.data, plan: resolved.plan }, error: null }
}

export async function listPlanDocuments(
  organizationId: string,
  planId: string,
  kind?: PlanDocumentKind
) {
  const scope = await resolvePlanDocumentReadScope(organizationId, planId)
  if (scope.error) return { data: null, error: scope.error }
  const rows = await documents.listPlanDocuments(
    scope.data.tenant.id,
    scope.data.plan.id,
    kind
  )
  return {
    data: {
      object: 'list' as const,
      data: rows.map((row) =>
        planDocumentSummarySchema.parse({
          ...row,
          updatedAt: Number(row.updatedAt),
        })
      ),
    },
    error: null,
  }
}

export async function getPlanDocument(
  organizationId: string,
  planId: string,
  path: string
) {
  const scope = await resolvePlanDocumentReadScope(organizationId, planId)
  if (scope.error) return { data: null, error: scope.error }
  const row = await documents.getPlanDocument(
    scope.data.tenant.id,
    scope.data.plan.id,
    path
  )
  if (!row) return { data: null, error: getError('projects/plan-not-found') }
  return {
    data: planDocumentSchema.parse({
      ...row,
      updatedAt: Number(row.updatedAt),
    }),
    error: null,
  }
}

async function resolvePlanDocumentReadScope(
  organizationId: string,
  planId: string
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const plan = await reads.resolvePlanById(tenant.id, planId)
  if (!plan) return { data: null, error: getError('projects/plan-not-found') }
  return resolvePlanReadScope(organizationId, plan.projectId, plan.id)
}

export async function planHistory(
  organizationId: string,
  projectRef: string,
  planId: string,
  query: { limit: number; starting_after?: string }
): Promise<
  ServiceResult<{
    items: PlanHistoryItem[]
    hasMore: boolean
    totalCount: null
  }>
> {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const resolved = await reads.resolvePlanId(
    scope.data.tenant.id,
    scope.data.project.id,
    planId
  )
  if (!resolved) {
    return {
      data: null,
      error: getError('projects/plan-not-found'),
    }
  }
  const entries = await reads.listRevisions(resolved.plan.id, {
    limit: query.limit,
    startingAfter: query.starting_after,
  })
  const items: PlanHistoryItem[] = entries
    .slice(0, query.limit)
    .map((entry) => ({
      object: 'projects.plan-revision' as const,
      id: entry.id,
      planId: resolved.plan.id,
      title: entry.title,
      authorUserId: entry.draftedByKind === 'user' ? entry.draftedById : null,
      authorExecutionId:
        entry.draftedByKind === 'execution' ? entry.draftedById : null,
      createdAt: Number(entry.createdAt),
    }))
  return {
    data: { items, hasMore: entries.length > query.limit, totalCount: null },
    error: null,
  }
}

export async function exportPlan(
  organizationId: string,
  projectRef: string,
  planId: string,
  options: PlanExportRequest = {}
): Promise<ServiceResult<PlanExport>> {
  const plan = await retrievePlan(organizationId, projectRef, planId)
  if (plan.error) return plan
  const page = plan.data.page

  let revisionId = page.currentRevisionId ?? ''
  let title = plan.data.title
  let body = page.body
  let sourceFormat: 'markdown' | 'richdoc' =
    page.contentFormat === 'richdoc' ? 'richdoc' : 'markdown'
  let storedContent: unknown = page.content

  if (options.revisionId !== undefined) {
    const revision = await retrieveRevision(
      organizationId,
      projectRef,
      planId,
      options.revisionId
    )
    if (revision.error) return revision
    revisionId = revision.data.id
    title = revision.data.title
    body = revision.data.body
    sourceFormat =
      revision.data.contentFormat === 'richdoc' ? 'richdoc' : 'markdown'
    storedContent = revision.data.content
  }

  return renderPlanExport(
    {
      title,
      body,
      sourceFormat,
      storedContent,
      webUrl: plan.data.webUrl,
      revisionId,
    },
    options
  )
}

export async function planLineage(
  organizationId: string,
  projectRef: string,
  planId: string
) {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const resolved = await reads.resolvePlanId(
    scope.data.tenant.id,
    scope.data.project.id,
    planId
  )
  if (!resolved) {
    return {
      data: null,
      error: getError('projects/plan-not-found'),
    }
  }
  const links = await reads.listSupersedesLinks(
    scope.data.tenant.id,
    scope.data.project.id,
    resolved.plan.id
  )
  const items = links.slice(0, 100).map((link) =>
    planLineageSchema.parse({
      object: 'projects.plan-lineage',
      id: link.id,
      tenantId: scope.data.tenant.id,
      projectId: scope.data.project.id,
      successorId: link.successorPlanId,
      predecessorIds: link.predecessorPlanIds,
      targetType: link.targetType,
      targetId: link.targetId,
      reason: link.reason,
      provenance: link.provenance,
      createdAt: Number(link.createdAt),
    })
  )
  return {
    data: { items, hasMore: links.length > 100, totalCount: null },
    error: null,
  }
}

export async function createFeedback(
  organizationId: string,
  projectRef: string,
  planId: string,
  input: PlanFeedbackCreateInput,
  authorUserId: string
): Promise<ServiceResult<PlanFeedback>> {
  const resolved = await scope(organizationId, projectRef)
  if (resolved.error) return resolved

  const { tenantId, projectId } = resolved.data
  const resolvedPlan = await reads.resolvePlanId(tenantId, projectId, planId)
  if (!resolvedPlan || !isPlanKind(resolvedPlan.plan.kind)) {
    return { data: null, error: getError('projects/plan-not-found') }
  }

  const revision = await repository.findPlanRevision(
    tenantId,
    projectId,
    resolvedPlan.plan.id,
    input.revisionId
  )
  if (!revision) {
    return { data: null, error: getError('projects/plan-revision-not-found') }
  }

  const content = revision.contentJson as { blocks?: unknown[] } | null
  const blocks = Array.isArray(content?.blocks) ? content.blocks : []
  const block = blocks.find(
    (b): b is { id: string; type: string; data?: Record<string, unknown> } =>
      Boolean(b && typeof b === 'object' && 'id' in b && b.id === input.blockId)
  )
  if (!block) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'blockId',
        description: 'Block does not exist in this revision.',
      }),
    }
  }

  let validatedPayload: unknown
  if (input.kind === 'decision') {
    if (block.type !== 'decision') {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'blockId',
          description: 'Target block is not a decision block.',
        }),
      }
    }
    const parsed = planDecisionFeedbackPayloadSchema.safeParse(input.payload)
    if (!parsed.success) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'payload',
          description: 'Decision payload must contain a valid optionId.',
        }),
      }
    }
    const options = Array.isArray(block.data?.options) ? block.data.options : []
    const optionExists = options.some((opt): opt is { id: string } =>
      Boolean(
        opt &&
        typeof opt === 'object' &&
        'id' in opt &&
        opt.id === parsed.data.optionId
      )
    )
    if (!optionExists) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'payload',
          description: 'Option does not exist on this decision block.',
        }),
      }
    }
    validatedPayload = { optionId: parsed.data.optionId }
  } else if (input.kind === 'comment') {
    const rawPayload = input.payload
    const commentInput: collaboration.CommentContentInput =
      rawPayload && typeof rawPayload === 'object' && 'schema' in rawPayload
        ? { contentFormat: 'richdoc', content: rawPayload }
        : typeof rawPayload === 'object' && rawPayload !== null
          ? (rawPayload as collaboration.CommentContentInput)
          : { contentFormat: 'markdown', body: String(rawPayload ?? '') }

    const resolvedContent = collaboration.resolveCommentContent(commentInput)
    if (resolvedContent.error) {
      return { data: null, error: resolvedContent.error }
    }
    validatedPayload = {
      contentFormat: resolvedContent.data.format,
      body: resolvedContent.data.body,
      ...(resolvedContent.data.format === 'richdoc'
        ? { content: resolvedContent.data.doc }
        : {}),
    }
  } else {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'kind',
        description: 'Kind must be "decision" or "comment".',
      }),
    }
  }

  const saved = await repository.saveFeedback(tenantId, resolvedPlan.plan.id, {
    revisionId: input.revisionId,
    blockId: input.blockId,
    kind: input.kind,
    payload:
      validatedPayload as import('../../db/generated/prisma/client.js').Prisma.InputJsonValue,
    authorUserId,
    timestamp: timestamp(),
  })

  return {
    data: serializePlanFeedback({ ...saved, projectId }),
    error: null,
  }
}

export async function listFeedback(
  organizationId: string,
  projectRef: string,
  planId: string,
  query?: PlanFeedbackQuery
): Promise<ServiceResult<PlanFeedback[]>> {
  const resolved = await scope(organizationId, projectRef)
  if (resolved.error) return resolved

  const { tenantId, projectId } = resolved.data
  const resolvedPlan = await reads.resolvePlanId(tenantId, projectId, planId)
  if (!resolvedPlan || !isPlanKind(resolvedPlan.plan.kind)) {
    return { data: null, error: getError('projects/plan-not-found') }
  }

  const rows = await repository.listFeedback(
    tenantId,
    resolvedPlan.plan.id,
    query?.revisionId ? { revisionId: query.revisionId } : undefined
  )

  return {
    data: rows.map((r) => serializePlanFeedback({ ...r, projectId })),
    error: null,
  }
}

export async function resolveFeedback(
  organizationId: string,
  projectRef: string,
  feedbackId: string,
  input: PlanFeedbackResolveInput
): Promise<ServiceResult<PlanFeedback>> {
  const resolved = await scope(organizationId, projectRef)
  if (resolved.error) return resolved

  const { tenantId, projectId } = resolved.data
  const feedback = await repository.findFeedbackById(tenantId, feedbackId)
  if (!feedback) {
    return { data: null, error: getError('projects/plan-feedback-not-found') }
  }

  const resolvedPlan = await reads.resolvePlanId(
    tenantId,
    projectId,
    feedback.planId
  )
  if (!resolvedPlan || !isPlanKind(resolvedPlan.plan.kind)) {
    return { data: null, error: getError('projects/plan-not-found') }
  }

  const revision = await repository.findPlanRevision(
    tenantId,
    projectId,
    feedback.planId,
    input.revisionId
  )
  if (!revision) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'revisionId',
        description: 'The revision does not belong to the plan.',
      }),
    }
  }

  const updated = await repository.resolveFeedback(
    tenantId,
    feedbackId,
    input.revisionId
  )

  return {
    data: serializePlanFeedback({ ...updated, projectId }),
    error: null,
  }
}
