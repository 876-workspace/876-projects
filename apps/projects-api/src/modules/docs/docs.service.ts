import { planLineageSchema } from '@876/projects/contracts'
import { getError, type ProjectsError } from '../../http/errors.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import { associationTitles } from './docs.plans.repository.js'
import {
  renderPlanExport,
  type PlanExportRequest,
} from './docs.plan-export.render.js'
import {
  serializePlanPageSummary,
  type SerializedPlanPage,
  type SerializedPlanRevision,
} from './docs.plan-serializers.js'
import * as repository from './docs.repository.js'
import {
  isDocsPlanKind,
  serializeDocsPage,
  serializeDocsPlan,
  serializeDocsPlanSnapshot,
  serializeDocsPlanSummary,
  serializeDocsRevision,
  toPlanPageRow,
} from './docs.serializers.js'

/**
 * Docs-owned plan read service: plan payloads served from Docs tables.
 */

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type PaginatedDocsPages = {
  items: SerializedPlanPage[]
  hasMore: boolean
  totalCount: number | null
}

export type PaginatedDocsRevisions = {
  items: SerializedPlanRevision[]
  hasMore: boolean
  totalCount: number | null
}

/** Mirrors the plan-history item shape (planRevision rows). */
export type DocsPlanHistoryItem = {
  object: 'projects.plan-revision'
  id: string
  pageId: string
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
  page: repository.ResolvedDocsPage['page'],
  ownership: repository.PrimaryIssueRun
): Promise<SerializedPlanPage> {
  const [latest, revisionCount] = await Promise.all([
    repository.latestRevision(page),
    repository.countRevisions(page.id),
  ])
  return serializeDocsPage(
    page,
    ownership,
    page.parentPageId,
    latest,
    revisionCount
  )
}

async function ownershipFor(
  tenantId: string,
  rows: repository.ResolvedDocsPage['page'][]
): Promise<Map<string, repository.PrimaryIssueRun>> {
  return repository.primaryIssueRunForPages(
    tenantId,
    rows.map((row) => row.id)
  )
}

const EMPTY_OWNERSHIP: repository.PrimaryIssueRun = {
  issueId: null,
  runId: null,
}

export async function listPages(
  organizationId: string,
  projectRef: string,
  query: {
    limit: number
    starting_after?: string
    parent_page_id?: string | null
    issue_id?: string
    run_id?: string
  }
): Promise<ServiceResult<PaginatedDocsPages>> {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const rows = await repository.listPages(
    scope.data.tenant.id,
    scope.data.project.id,
    {
      limit: query.limit,
      startingAfter: query.starting_after,
      parentPageId: query.parent_page_id,
      issueId: query.issue_id,
      runId: query.run_id,
    }
  )
  const hasMore = rows.length > query.limit
  const ownership = await ownershipFor(
    scope.data.tenant.id,
    rows.slice(0, query.limit)
  )
  const items = await Promise.all(
    rows.slice(0, query.limit).map(async (row) => {
      return serializePage(
        scope.data.tenant.id,
        row,
        ownership.get(row.id) ?? EMPTY_OWNERSHIP
      )
    })
  )
  return { data: { items, hasMore, totalCount: null }, error: null }
}

export async function listPageSummaries(
  organizationId: string,
  projectRef: string,
  query: {
    limit: number
    starting_after?: string
    parent_page_id?: string | null
    issue_id?: string
    run_id?: string
  }
) {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const rows = await repository.listPages(
    scope.data.tenant.id,
    scope.data.project.id,
    {
      limit: query.limit,
      startingAfter: query.starting_after,
      parentPageId: query.parent_page_id,
      issueId: query.issue_id,
      runId: query.run_id,
    }
  )
  const pageRows = rows.slice(0, query.limit)
  const [standings, ownership] = await Promise.all([
    repository.documentStanding(
      scope.data.tenant.id,
      scope.data.project.id,
      pageRows.map((row) => row.id),
      query.issue_id
    ),
    ownershipFor(scope.data.tenant.id, pageRows),
  ])
  const items = pageRows.map((row) => ({
    ...serializePlanPageSummary(
      toPlanPageRow(
        row,
        ownership.get(row.id) ?? EMPTY_OWNERSHIP,
        row.parentPageId
      )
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
  pageRef: string
): Promise<ServiceResult<SerializedPlanPage>> {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const resolved = await repository.resolvePageRef(
    scope.data.tenant.id,
    scope.data.project.id,
    pageRef
  )
  if (!resolved) {
    return {
      data: null,
      error: getError('projects/plan-not-found'),
    }
  }
  const ownership = await ownershipFor(scope.data.tenant.id, [resolved.page])
  return {
    data: await serializePage(
      scope.data.tenant.id,
      resolved.page,
      ownership.get(resolved.page.id) ?? EMPTY_OWNERSHIP
    ),
    error: null,
  }
}

export async function listRevisions(
  organizationId: string,
  projectRef: string,
  pageRef: string,
  query: { limit: number; starting_after?: string }
): Promise<ServiceResult<PaginatedDocsRevisions>> {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const resolved = await repository.resolvePageRef(
    scope.data.tenant.id,
    scope.data.project.id,
    pageRef
  )
  if (!resolved) {
    return {
      data: null,
      error: getError('projects/plan-not-found'),
    }
  }
  const entries = await repository.listRevisions(resolved.page.id, {
    limit: query.limit,
    startingAfter: query.starting_after,
  })
  const items = entries
    .slice(0, query.limit)
    .map((entry) => serializeDocsRevision(resolved.page.id, entry))
    .filter((item): item is SerializedPlanRevision => item !== null)
  return {
    data: { items, hasMore: entries.length > query.limit, totalCount: null },
    error: null,
  }
}

export async function retrieveRevision(
  organizationId: string,
  projectRef: string,
  pageRef: string,
  revisionRef: string
): Promise<ServiceResult<SerializedPlanRevision>> {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const resolved = await repository.resolvePageRef(
    scope.data.tenant.id,
    scope.data.project.id,
    pageRef
  )
  if (!resolved) {
    return {
      data: null,
      error: getError('projects/plan-not-found'),
    }
  }
  const entry = await repository.retrieveRevisionById(
    resolved.page.id,
    revisionRef
  )
  const serialized = entry
    ? serializeDocsRevision(resolved.page.id, entry)
    : null
  if (!serialized) {
    return {
      data: null,
      error: getError('projects/plan-revision-not-found'),
    }
  }
  return { data: serialized, error: null }
}

export async function listPagesByRun(
  organizationId: string,
  projectRef: string,
  runId: string,
  kind?: string | null
): Promise<ServiceResult<SerializedPlanPage[]>> {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const rows = await repository.listPagesByRun(
    scope.data.tenant.id,
    scope.data.project.id,
    runId,
    kind
  )
  const ownership = await ownershipFor(scope.data.tenant.id, rows)
  const items: SerializedPlanPage[] = []
  for (const row of rows) {
    items.push(
      await serializePage(
        scope.data.tenant.id,
        row,
        ownership.get(row.id) ?? EMPTY_OWNERSHIP
      )
    )
  }
  return { data: items, error: null }
}

export async function listPagesByIssue(
  organizationId: string,
  projectRef: string,
  issueId: string,
  kind?: string | null
) {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const rows = await repository.listPagesByIssue(
    scope.data.tenant.id,
    scope.data.project.id,
    issueId,
    kind
  )
  const [standings, ownership] = await Promise.all([
    repository.documentStanding(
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
  pageRef: string,
  revisionRef: string
) {
  const page = await retrievePage(organizationId, projectRef, pageRef)
  if (page.error !== null) return page
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const resolved = await repository.resolvePageRef(
    scope.data.tenant.id,
    scope.data.project.id,
    pageRef
  )
  if (!resolved) {
    return {
      data: null,
      error: getError('projects/plan-not-found'),
    }
  }
  const entry = await repository.retrieveRevisionById(
    resolved.page.id,
    revisionRef
  )
  const snapshot = entry
    ? serializeDocsPlanSnapshot(page.data, entry.revision.id, entry, {
        status: entry.revision.planStatus,
        summary: entry.revision.planSummary,
        sourceRef: entry.revision.planSourceRef,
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
    milestone_id?: string
  }
) {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const rows = await repository.listPlans(
    scope.data.tenant.id,
    scope.data.project.id,
    {
      limit: query.limit,
      startingAfter: query.starting_after,
      status: query.status,
      kind: query.kind,
      milestoneId: query.milestone_id,
    }
  )
  const hasMore = rows.length > query.limit
  const items = await Promise.all(
    rows.slice(0, query.limit).map(async (row) => {
      const [latest, revisionCount] = await Promise.all([
        repository.latestRevision(row),
        repository.countRevisions(row.id),
      ])
      return serializeDocsPlanSummary({
        page: row,
        format:
          latest?.snapshot?.contentFormat === 'richdoc'
            ? 'richdoc'
            : 'markdown',
        revisionCount,
      })
    })
  )
  return { data: { items, hasMore, totalCount: null }, error: null }
}

export async function retrievePlan(
  organizationId: string,
  projectRef: string,
  pageRef: string
) {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const resolved = await repository.resolvePageRef(
    scope.data.tenant.id,
    scope.data.project.id,
    pageRef
  )
  if (!resolved) {
    return {
      data: null,
      error: getError('projects/plan-not-found'),
    }
  }
  if (!isDocsPlanKind(resolved.page.planKind)) {
    return {
      data: null,
      error: getError('projects/plan-not-found'),
    }
  }
  const [context, associations, latest, revisionCount, ownership] =
    await Promise.all([
      repository.planContext(
        scope.data.tenant.id,
        scope.data.project.id,
        resolved.page.id
      ),
      repository.readAssociations(resolved.page),
      repository.latestRevision(resolved.page),
      repository.countRevisions(resolved.page.id),
      ownershipFor(scope.data.tenant.id, [resolved.page]),
    ])
  const titles = await associationTitles(
    scope.data.tenant.id,
    scope.data.project.id,
    associations
  )
  return {
    data: serializeDocsPlan({
      page: resolved.page,
      ownership: ownership.get(resolved.page.id) ?? EMPTY_OWNERSHIP,
      parentId: resolved.page.parentPageId,
      latest,
      format:
        latest?.snapshot?.contentFormat === 'richdoc' ? 'richdoc' : 'markdown',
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

export async function planHistory(
  organizationId: string,
  projectRef: string,
  pageRef: string,
  query: { limit: number; starting_after?: string }
): Promise<
  ServiceResult<{
    items: DocsPlanHistoryItem[]
    hasMore: boolean
    totalCount: null
  }>
> {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const resolved = await repository.resolvePageRef(
    scope.data.tenant.id,
    scope.data.project.id,
    pageRef
  )
  if (!resolved) {
    return {
      data: null,
      error: getError('projects/plan-not-found'),
    }
  }
  const entries = await repository.listRevisions(resolved.page.id, {
    limit: query.limit,
    startingAfter: query.starting_after,
  })
  const items: DocsPlanHistoryItem[] = entries
    .slice(0, query.limit)
    .map((entry) => ({
      object: 'projects.plan-revision' as const,
      id: entry.revision.id,
      pageId: resolved.page.id,
      title: entry.snapshot?.title ?? resolved.page.title,
      authorUserId:
        entry.revision.draftedByKind === 'user'
          ? entry.revision.draftedById
          : null,
      authorExecutionId:
        entry.revision.draftedByKind === 'execution'
          ? entry.revision.draftedById
          : null,
      createdAt: Number(entry.revision.createdAt),
    }))
  return {
    data: { items, hasMore: entries.length > query.limit, totalCount: null },
    error: null,
  }
}

export async function exportPlan(
  organizationId: string,
  projectRef: string,
  pageRef: string,
  options: PlanExportRequest = {}
) {
  const plan = await retrievePlan(organizationId, projectRef, pageRef)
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
  pageRef: string
) {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const resolved = await repository.resolvePageRef(
    scope.data.tenant.id,
    scope.data.project.id,
    pageRef
  )
  if (!resolved) {
    return {
      data: null,
      error: getError('projects/plan-not-found'),
    }
  }
  const links = await repository.listSupersedesLinks(
    scope.data.tenant.id,
    scope.data.project.id,
    resolved.page.id
  )
  const items = links.slice(0, 100).map((link) =>
    planLineageSchema.parse({
      object: 'projects.plan-lineage',
      id: link.id,
      tenantId: scope.data.tenant.id,
      projectId: scope.data.project.id,
      successorId: link.successorDocsId,
      predecessorIds: link.predecessorDocsIds,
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

/** Pinned plan revision body for change tours. Null when unresolved. */
export async function readPlanRevisionBody(
  tenantId: string,
  pageId: string,
  revisionId: string
) {
  return repository.findPlanRevisionBody(tenantId, pageId, revisionId)
}
