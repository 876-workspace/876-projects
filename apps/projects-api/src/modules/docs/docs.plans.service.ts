import {
  type CreateIssuePlanInput,
  type CreatePlanInput,
  type IssuePlan,
  type Plan,
  type PlansQuery,
  type UpdatePlanInput,
  type DocumentLink,
  planCreateSchema,
  planUpdateSchema,
  planWebUrl,
} from '@876/projects/contracts'
import { getError, type ProjectsError } from '../../http/errors.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import {
  resolveRevisionContent,
  revisionConflictError,
} from './docs.plans.content.js'
import * as repository from './docs.plans.repository.js'
import { replaceAssociations } from './docs.plan-associations.repository.js'
import { writeIssuePlan as persistIssuePlan } from './docs.plan.repository.js'
import { PLAN_BODY_SECTION_KEY } from './docs.plans.repository.js'
import * as issues from '../issues/index.js'
import * as workStructure from '../work-structure/index.js'
import {
  exportPlan as exportDocsPlan,
  listPlans as listDocsPlans,
  planHistory as docsPlanHistory,
  retrievePlan as retrieveDocsPlan,
} from './docs.service.js'
import * as delivery from '../delivery/index.js'
import * as collaboration from '../collaboration/index.js'
import * as planArtifacts from '../plan-artifacts/index.js'
import { planWorkSchema, type PlanWorkInput } from '@876/projects/contracts'
import { type PlanExport } from '@876/projects/contracts'
import type { PlanExportRequest } from './docs.plan-export.render.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

function timestamp() {
  return toDbUnixSeconds(nowUnixSeconds())
}

// Note (M3): the legacy plan-summary branching moved to
// docs.serializers.serializeDocsPlanSummary, which mirrors it exactly.

async function scope(organizationId: string, projectRef: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return { data: { tenantId: tenant.id, projectId: project.id }, error: null }
}

export async function list(
  organizationId: string,
  projectRef: string,
  query: PlansQuery
) {
  return listDocsPlans(organizationId, projectRef, {
    limit: query.limit,
    starting_after: query.starting_after,
    status: query.status,
    kind: query.kind,
    milestone_id: query.milestoneId,
  })
}

export async function retrieve(
  organizationId: string,
  projectRef: string,
  pageRef: string
): Promise<ServiceResult<Plan>> {
  return retrieveDocsPlan(organizationId, projectRef, pageRef)
}

export async function writeIssuePlan(
  organizationId: string,
  projectId: string,
  issueId: string,
  slug: string,
  body: CreateIssuePlanInput
): Promise<ServiceResult<IssuePlan>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const content = resolveRevisionContent({
    body: body.bodyMarkdown,
    content: body.content,
    contentFormat: body.contentFormat,
  })
  if (content.error) return { data: null, error: content.error }
  if (content.data.format === 'richdoc') {
    const pinError = await planArtifacts.validatePins(
      tenant.id,
      projectId,
      content.data.doc
    )
    if (pinError) return { data: null, error: pinError }
  }
  if (content.data.format === 'markdown' && !body.bodyMarkdown) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'bodyMarkdown',
        description: 'A Markdown plan revision requires bodyMarkdown.',
      }),
    }
  }
  const result = await persistIssuePlan({
    ...body,
    bodyMarkdown: content.data.body,
    contentFormat: content.data.format,
    contentJson:
      content.data.format === 'richdoc' ? content.data.doc : undefined,
    expectedRevisionId: body.expectedRevisionId ?? null,
    status: body.status ?? 'active',
    tenantId: tenant.id,
    projectId,
    issueId,
    slug,
    timestamp: timestamp(),
  })
  if (result.status === 'primary-plan')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: `Revise the current primary Plan ${result.pageId} using plan_update.`,
      }),
    }
  if (result.status === 'run-closed')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          'The plan run must be mutable and belong to the same issue.',
      }),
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
  const snapshot = revision.sections.find(
    (section) => section.key === PLAN_BODY_SECTION_KEY
  )
  return {
    data: {
      object: 'projects.plan',
      webUrl: planWebUrl(
        page.projectId,
        page.id,
        process.env.PROJECTS_WEB_URL ?? process.env.NEXT_PUBLIC_PROJECTS_URL
      ),
      id: page.id,
      tenantId: page.tenantId,
      projectId: page.projectId,
      issueId,
      runId: body.runId ?? null,
      revisionId: revision.id,
      status: body.status ?? 'active',
      sourceRef: page.planSourceRef,
      createdByUserId:
        revision.draftedByKind === 'user' ? revision.draftedById : null,
      createdByExecutionId:
        revision.draftedByKind === 'execution' ? revision.draftedById : null,
      title: snapshot?.title ?? page.title,
      summary: page.planSummary,
      bodyMarkdown: snapshot?.bodyMarkdown ?? '',
      contentFormat:
        snapshot?.contentFormat === 'richdoc' ? 'richdoc' : 'markdown',
      revisionCount,
      createdAt: Number(page.createdAt),
      updatedAt: Number(revision.createdAt),
    },
    error: null,
  }
}

export async function create(
  organizationId: string,
  projectRef: string,
  input: CreatePlanInput,
  captureId?: string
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
  })
  if (content.error) return { data: null, error: content.error }
  if (content.data.format === 'richdoc') {
    const pinError = await planArtifacts.validatePins(
      resolved.data.tenantId,
      resolved.data.projectId,
      content.data.doc
    )
    if (pinError) return { data: null, error: pinError }
  }
  if (content.data.format === 'markdown' && !body.body && !captureId) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'body',
        description: 'A Markdown plan requires a body.',
      }),
    }
  }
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
    captureId
  )
  if (result.error)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: result.error,
      }),
    }
  return retrieve(organizationId, resolved.data.projectId, result.pageId!)
}

export async function history(
  organizationId: string,
  projectRef: string,
  pageRef: string,
  query: { limit: number; starting_after?: string }
) {
  return docsPlanHistory(organizationId, projectRef, pageRef, query)
}

export type { PlanExportRequest } from './docs.plan-export.render.js'

/**
 * Export one plan revision as Markdown, semantic static HTML, or
 * self-contained HTML.
 */
export async function exportPlan(
  organizationId: string,
  projectRef: string,
  pageRef: string,
  options: PlanExportRequest = {}
): Promise<ServiceResult<PlanExport>> {
  return exportDocsPlan(organizationId, projectRef, pageRef, options)
}

export async function update(
  organizationId: string,
  projectRef: string,
  pageRef: string,
  input: UpdatePlanInput
) {
  const body = planUpdateSchema.parse(input)
  const current = await retrieve(organizationId, projectRef, pageRef)
  if (current.error) return current
  if (current.data.kind === 'implementation')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Use issue_plan_upsert to revise a canonical Issue Plan.',
      }),
    }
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
  const hasContentWrite =
    body.body !== undefined ||
    body.content !== undefined ||
    body.contentFormat !== undefined
  const content = hasContentWrite
    ? resolveRevisionContent({
        body: body.body,
        content: body.content,
        contentFormat: body.contentFormat,
      })
    : null
  if (content?.error) return { data: null, error: content.error }
  if (content?.data.format === 'richdoc') {
    const pinError = await planArtifacts.validatePins(
      current.data.page.tenantId,
      current.data.projectId,
      content.data.doc
    )
    if (pinError) return { data: null, error: pinError }
  }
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
  if (written.status === 'conflict')
    return {
      data: null,
      error: revisionConflictError(
        body.expectedRevisionId,
        written.currentRevisionId
      ),
    }
  return retrieve(organizationId, projectRef, current.data.id)
}

export async function linksUpdate(
  organizationId: string,
  projectRef: string,
  pageRef: string,
  links: DocumentLink[],
  authorUserId?: string,
  authorExecutionId?: string
) {
  const current = await retrieve(organizationId, projectRef, pageRef)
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
  pageRef: string,
  input: PlanWorkInput,
  authorUserId: string
) {
  const body = planWorkSchema.parse(input)
  let current = await retrieve(organizationId, projectRef, pageRef)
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
      pageRef,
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
  if (body.action === 'create-milestone') {
    const milestone = await workStructure.milestoneDetails.createMilestone(
      organizationId,
      {
        projectId: plan.projectId,
        key: body.key,
        name: body.name,
        description: body.description ?? plan.summary,
        startDate: body.startDate,
        targetDate: body.targetDate,
        ownerUserId: body.ownerUserId,
        actorUserId: authorUserId,
      }
    )
    if (milestone.error) return milestone
    return linksUpdate(
      organizationId,
      projectRef,
      pageRef,
      [
        ...plan.associations,
        {
          targetType: 'milestone',
          targetId: milestone.data.id,
          relation: 'plans',
        },
      ],
      authorUserId
    )
  }

  const linkedMilestoneIds = plan.associations
    .filter(
      (link) => link.targetType === 'milestone' && link.relation === 'plans'
    )
    .map((link) => link.targetId)
  let milestoneId = body.milestoneId
  if (milestoneId === undefined) {
    if (linkedMilestoneIds.length > 1)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description:
            'Choose one linked Milestone or explicitly select No Milestone before creating Issues from this Plan.',
        }),
      }
    milestoneId = linkedMilestoneIds[0] ?? null
  }
  if (milestoneId) {
    const milestones = await workStructure.listMilestones(
      organizationId,
      plan.projectId
    )
    if (milestones.error) return milestones
    if (!milestones.data.some((milestone) => milestone.id === milestoneId))
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description: 'The selected Milestone must belong to this Project.',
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
      milestoneId,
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
      pageRef,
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
