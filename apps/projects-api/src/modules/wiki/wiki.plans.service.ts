import {
  planSchema,
  planSummarySchema,
  planWebUrl,
  type CreatePlanInput,
  type Plan,
  type PlansQuery,
  type UpdatePlanInput,
  type DocumentLink,
  planCreateSchema,
  planUpdateSchema,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import * as wiki from './wiki.service.js'
import {
  resolveRevisionContent,
  revisionConflictError,
} from './wiki.content.js'
import * as repository from './wiki.plans.repository.js'
import {
  readAssociations,
  replaceAssociations,
} from './wiki.associations.repository.js'
import * as issues from '../issues/index.js'
import * as workStructure from '../work-structure/index.js'
import * as delivery from '../delivery/index.js'
import * as collaboration from '../collaboration/index.js'
import * as planArtifacts from '../plan-artifacts/index.js'
import { planWorkSchema, type PlanWorkInput } from '@876/projects/contracts'
import {
  extractExportHeadings,
  importMarkdown,
  migrateRichDoc,
  renderExportDocument,
  RichDocError,
  richDocToStaticHtml,
  validateRichDoc,
  type RichDoc,
  type RichDocLoss,
} from '@876/projects/richdoc'
import {
  planExportSchema,
  type PlanExport,
  type PlanExportFormat,
} from '@876/projects/contracts'
import {
  PLAN_EXPORT_HTML_CONVERTER_VERSIONS,
  PLAN_EXPORT_CONVERTER_VERSIONS,
} from './wiki.content.js'
import {
  collectExportImageUrls,
  embedExportImages,
  rewriteEmbeddedSources,
} from './wiki.plan-export.assets.js'

function timestamp() {
  return toDbUnixSeconds(nowUnixSeconds())
}

function summary(
  page: {
    id: string
    projectId: string
    title: string
    kind: string | null
    implementationPlanStatus: string | null
    implementationPlanSummary: string | null
    updatedAt: number | bigint
    revisionCount?: number
    _count?: { revisions: number }
    contentFormat?: string | null
  },
  metadata: { kind: string; status: string; summary: string | null } | null
) {
  return planSummarySchema.parse({
    object: 'projects.plan',
    id: page.id,
    projectId: page.projectId,
    title: page.title,
    kind:
      page.kind === 'implementation-plan' ? 'implementation' : metadata?.kind,
    status:
      page.kind === 'implementation-plan'
        ? (page.implementationPlanStatus ?? 'active')
        : metadata?.status,
    summary:
      page.kind === 'implementation-plan'
        ? page.implementationPlanSummary
        : metadata?.summary,
    format: page.contentFormat === 'richdoc' ? 'richdoc' : 'markdown',
    updatedAt: Number(page.updatedAt),
    currentRevision: page.revisionCount ?? page._count?.revisions ?? 0,
    webUrl: planWebUrl(
      page.projectId,
      page.id,
      process.env.PROJECTS_WEB_URL ?? process.env.NEXT_PUBLIC_PROJECTS_URL
    ),
  })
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

export async function list(
  organizationId: string,
  projectRef: string,
  query: PlansQuery
) {
  const resolved = await scope(organizationId, projectRef)
  if (resolved.error) return resolved
  const rows = await repository.listPlans(
    resolved.data.tenantId,
    resolved.data.projectId,
    query
  )
  const formats = await repository.currentRevisionFormats(
    resolved.data.tenantId,
    rows
      .map((row) => row.currentRevisionId)
      .filter((id): id is string => typeof id === 'string')
  )
  return {
    data: {
      items: rows.slice(0, query.limit).map((row) =>
        summary(
          {
            ...row,
            contentFormat: row.currentRevisionId
              ? (formats.get(row.currentRevisionId) ?? 'markdown')
              : 'markdown',
          },
          row.planMetadata
        )
      ),
      hasMore: rows.length > query.limit,
      totalCount: null,
    },
    error: null,
  }
}

export async function retrieve(
  organizationId: string,
  projectRef: string,
  pageRef: string
): Promise<wiki.ServiceResult<Plan>> {
  const result = await wiki.retrievePage(organizationId, projectRef, pageRef)
  if (result.error) return result
  const page = result.data
  if (!['plan', 'implementation-plan'].includes(page.kind ?? ''))
    return { data: null, error: getError('projects/wiki-page-not-found') }
  const [context, associations] = await Promise.all([
    repository.planContext(page.tenantId, page.projectId, page.id),
    readAssociations(page),
  ])
  const titles = await repository.associationTitles(
    page.tenantId,
    page.projectId,
    associations
  )
  return {
    data: planSchema.parse({
      ...summary(page, context.metadata),
      page,
      associations: associations.map((link) => ({
        ...link,
        title: titles.get(link.targetId) ?? null,
      })),
      pinnedRuns: context.pinnedRuns,
    }),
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
  const plan = await retrieve(organizationId, projectRef, pageRef)
  if (plan.error) return plan
  const rows = await repository.planHistory(
    plan.data.page.tenantId,
    plan.data.id,
    query
  )
  return {
    data: {
      items: rows.slice(0, query.limit).map((row) => ({
        ...row,
        object: 'projects.wiki-revision' as const,
        createdAt: Number(row.createdAt),
      })),
      hasMore: rows.length > query.limit,
      totalCount: null,
    },
    error: null,
  }
}

export interface PlanExportRequest {
  format?: PlanExportFormat
  revisionId?: string
  /** Approved https hosts for self-contained embeds. Defaults to env. */
  assetHosts?: readonly string[]
  fetchImpl?: Parameters<typeof embedExportImages>[1]['fetchImpl']
}

function exportAssetHosts(override?: readonly string[]): string[] {
  if (override) return [...override]
  const raw = process.env.PLAN_EXPORT_ASSET_HOSTS ?? ''
  return raw
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter((host) => host.length > 0)
}

function storedRichDoc(
  content: unknown
):
  | { doc: RichDoc; error: null }
  | { doc: null; error: ReturnType<typeof getError> } {
  const validated = validateRichDoc(content)
  if (!validated.success) {
    return {
      doc: null,
      error: getError('projects/internal-error', {
        description: `Stored rich content failed validation: ${validated.issues[0]?.message ?? validated.issues[0]?.code ?? 'unknown'}.`,
      }),
    }
  }
  try {
    return { doc: migrateRichDoc(validated.doc), error: null }
  } catch (error) {
    const issue = error instanceof RichDocError ? error.issues[0] : undefined
    return {
      doc: null,
      error: getError('projects/internal-error', {
        description: `Stored rich content is unsupported: ${issue?.message ?? issue?.code ?? 'unknown'}.`,
      }),
    }
  }
}

/**
 * Export one plan revision as Markdown, semantic static HTML, or
 * self-contained HTML. HTML builds on the A2 static renderer; Markdown
 * sources pass through the importer with disclosed losses. Self-contained
 * output embeds only approved-host images within budget and reports
 * honestly when remote references remain.
 */
export async function exportPlan(
  organizationId: string,
  projectRef: string,
  pageRef: string,
  options: PlanExportRequest = {}
): Promise<wiki.ServiceResult<PlanExport>> {
  const format = options.format ?? 'markdown'
  const plan = await retrieve(organizationId, projectRef, pageRef)
  if (plan.error) return plan
  const page = plan.data.page

  let revisionId = page.currentRevisionId ?? ''
  let title = plan.data.title
  let body = page.body
  let sourceFormat: 'markdown' | 'richdoc' =
    page.contentFormat === 'richdoc' ? 'richdoc' : 'markdown'
  let storedContent: unknown = page.content

  if (options.revisionId !== undefined) {
    const revision = await wiki.retrieveRevision(
      organizationId,
      projectRef,
      pageRef,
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

  const exportedAt = nowUnixSeconds()
  if (format === 'markdown') {
    return {
      data: planExportSchema.parse({
        object: 'projects.plan-export',
        format,
        contentType: 'text/markdown; charset=utf-8',
        sourceFormat,
        converterVersion: PLAN_EXPORT_CONVERTER_VERSIONS[sourceFormat],
        title,
        body,
        webUrl: plan.data.webUrl,
        revisionId,
        exportedAt,
      }),
      error: null,
    }
  }

  let doc: RichDoc
  let losses: RichDocLoss[] = []
  if (sourceFormat === 'richdoc') {
    const resolved = storedRichDoc(storedContent)
    if (resolved.error) return { data: null, error: resolved.error }
    doc = resolved.doc
  } else {
    const imported = importMarkdown(body)
    doc = imported.doc
    losses = [...imported.losses]
  }

  let bodyHtml = richDocToStaticHtml(doc)
  const imageUrls = collectExportImageUrls(doc)
  let externalRefs: { url: string; reason: string }[] = []
  let assetsEmbedded: { count: number; bytes: number } | undefined
  if (format === 'self-contained-html' && imageUrls.length > 0) {
    const embedded = await embedExportImages(imageUrls, {
      allowedHosts: exportAssetHosts(options.assetHosts),
      fetchImpl: options.fetchImpl ?? fetch,
    })
    bodyHtml = rewriteEmbeddedSources(bodyHtml, embedded.embedded)
    externalRefs = embedded.externalRefs
    assetsEmbedded = embedded.assetsEmbedded
  } else if (imageUrls.length > 0) {
    externalRefs = imageUrls.map((url) => ({
      url,
      reason: 'linked remotely in static-html exports',
    }))
  }

  const selfContained = externalRefs.length === 0
  const shellDisclosures = externalRefs.map(
    (ref) => `Image kept remote: ${ref.url} (${ref.reason})`
  )
  const html = renderExportDocument({
    title,
    bodyHtml,
    headings: extractExportHeadings(doc),
    revisionId,
    sourceFormat,
    converterVersion: PLAN_EXPORT_HTML_CONVERTER_VERSIONS[sourceFormat],
    exportedAt: new Date(exportedAt * 1000).toISOString(),
    webUrl: plan.data.webUrl,
    disclosures: shellDisclosures,
  })

  return {
    data: planExportSchema.parse({
      object: 'projects.plan-export',
      format,
      contentType: 'text/html; charset=utf-8',
      sourceFormat,
      converterVersion: PLAN_EXPORT_HTML_CONVERTER_VERSIONS[sourceFormat],
      title,
      body: html,
      webUrl: plan.data.webUrl,
      revisionId,
      exportedAt,
      selfContained,
      ...(externalRefs.length > 0 ? { externalRefs } : {}),
      ...(assetsEmbedded && assetsEmbedded.count > 0 ? { assetsEmbedded } : {}),
      ...(losses.length > 0 ? { losses } : {}),
    }),
    error: null,
  }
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
        description:
          'Use implementation_plan_upsert to revise a canonical Issue implementation plan.',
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
    return { data: null, error: getError('projects/wiki-page-not-found') }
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
  if (body.action === 'implementation-plan') {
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
  if (body.action === 'create-phase') {
    const phase = await workStructure.milestoneDetails.createMilestone(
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
    if (phase.error) return phase
    return linksUpdate(
      organizationId,
      projectRef,
      pageRef,
      [
        ...plan.associations,
        { targetType: 'phase', targetId: phase.data.id, relation: 'plans' },
      ],
      authorUserId
    )
  }

  const linkedPhaseIds = plan.associations
    .filter((link) => link.targetType === 'phase' && link.relation === 'plans')
    .map((link) => link.targetId)
  let milestoneId = body.phaseId
  if (milestoneId === undefined) {
    if (linkedPhaseIds.length > 1)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description:
            'Choose one linked Project Phase or explicitly select No Phase before creating Issues from this Plan.',
        }),
      }
    milestoneId = linkedPhaseIds[0] ?? null
  }
  if (milestoneId) {
    const milestones = await workStructure.listMilestones(
      organizationId,
      plan.projectId
    )
    if (milestones.error) return milestones
    if (!milestones.data.some((phase) => phase.id === milestoneId))
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description:
            'The selected Project Phase must belong to this Project.',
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
