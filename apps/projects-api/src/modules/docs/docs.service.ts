import { planLineageSchema } from '@876/projects/contracts'
import { getError, type ProjectsError } from '../../http/errors.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import { associationTitles } from '../wiki/wiki.plans.repository.js'
import {
  renderPlanExport,
  type PlanExportRequest,
} from '../wiki/wiki.plan-export.render.js'
import {
  serializeWikiPageSummary,
  type SerializedWikiPage,
  type SerializedWikiRevision,
} from '../wiki/wiki.serializers.js'
import * as repository from './docs.repository.js'
import {
  isDocsPlanKind,
  serializeDocsPage,
  serializeDocsPlan,
  serializeDocsPlanSnapshot,
  serializeDocsPlanSummary,
  serializeDocsRevision,
  toWikiPageRow,
} from './docs.serializers.js'

/**
 * M3 compatibility read service: Wiki-identical payloads served from Docs
 * tables. Writes stay on the Wiki service until M5.
 */

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type PaginatedDocsPages = {
  items: SerializedWikiPage[]
  hasMore: boolean
  totalCount: number | null
}

export type PaginatedDocsRevisions = {
  items: SerializedWikiRevision[]
  hasMore: boolean
  totalCount: number | null
}

/** Mirrors the legacy plan-history item shape (planRevision rows). */
export type DocsPlanHistoryItem = {
  object: 'projects.wiki-revision'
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
  projectId: string,
  page: repository.ResolvedDocsPage['page'],
  wikiId: string
): Promise<SerializedWikiPage> {
  const [wikiParentId, latest, revisionCount] = await Promise.all([
    page.parentPageId ? repository.wikiIdForDocsPage(page.parentPageId) : null,
    repository.latestRevision(page),
    repository.countRevisions(page.id),
  ])
  return serializeDocsPage(page, wikiId, wikiParentId, latest, revisionCount)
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
  const items = await Promise.all(
    rows.slice(0, query.limit).map(async (row) => {
      const wikiId = (await repository.wikiIdForDocsPage(row.id)) ?? row.id
      return serializePage(
        scope.data.tenant.id,
        scope.data.project.id,
        row,
        wikiId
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
  const standings = await repository.documentStanding(
    scope.data.tenant.id,
    scope.data.project.id,
    rows.slice(0, query.limit).map((row) => row.id),
    query.issue_id
  )
  const items = await Promise.all(
    rows.slice(0, query.limit).map(async (row) => {
      const [wikiId, wikiParentId] = await Promise.all([
        repository.wikiIdForDocsPage(row.id),
        row.parentPageId
          ? repository.wikiIdForDocsPage(row.parentPageId)
          : null,
      ])
      return {
        ...serializeWikiPageSummary(
          toWikiPageRow(row, wikiId ?? row.id, wikiParentId)
        ),
        ...standings.get(row.id),
      }
    })
  )
  return {
    data: { items, hasMore: rows.length > query.limit, totalCount: null },
    error: null,
  }
}

export async function retrievePage(
  organizationId: string,
  projectRef: string,
  pageRef: string
): Promise<ServiceResult<SerializedWikiPage>> {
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
      error: getError('projects/wiki-page-not-found'),
    }
  }
  return {
    data: await serializePage(
      scope.data.tenant.id,
      scope.data.project.id,
      resolved.page,
      resolved.wikiId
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
      error: getError('projects/wiki-page-not-found'),
    }
  }
  const entries = await repository.listRevisions(resolved.page.id, {
    limit: query.limit,
    startingAfterWikiId: query.starting_after,
  })
  const items = entries
    .slice(0, query.limit)
    .map((entry) => serializeDocsRevision(resolved.wikiId, entry))
    .filter((item): item is SerializedWikiRevision => item !== null)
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
): Promise<ServiceResult<SerializedWikiRevision>> {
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
      error: getError('projects/wiki-page-not-found'),
    }
  }
  const entry = await repository.retrieveRevisionByWikiId(
    resolved.page.id,
    revisionRef
  )
  const serialized = entry
    ? serializeDocsRevision(resolved.wikiId, entry)
    : null
  if (!serialized) {
    return {
      data: null,
      error: getError('projects/wiki-revision-not-found'),
    }
  }
  return { data: serialized, error: null }
}

export async function listPagesByRun(
  organizationId: string,
  projectRef: string,
  runId: string,
  kind?: string | null
): Promise<ServiceResult<SerializedWikiPage[]>> {
  const scope = await resolveScope(organizationId, projectRef)
  if (scope.error) return { data: null, error: scope.error }
  const rows = await repository.listPagesByRun(
    scope.data.tenant.id,
    scope.data.project.id,
    runId,
    kind
  )
  const items: SerializedWikiPage[] = []
  for (const row of rows) {
    const wikiId = (await repository.wikiIdForDocsPage(row.id)) ?? row.id
    items.push(
      await serializePage(
        scope.data.tenant.id,
        scope.data.project.id,
        row,
        wikiId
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
  const standings = await repository.documentStanding(
    scope.data.tenant.id,
    scope.data.project.id,
    rows.map((row) => row.id),
    issueId
  )
  const items = []
  for (const row of rows) {
    const wikiId = (await repository.wikiIdForDocsPage(row.id)) ?? row.id
    items.push({
      ...(await serializePage(
        scope.data.tenant.id,
        scope.data.project.id,
        row,
        wikiId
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
      error: getError('projects/wiki-page-not-found'),
    }
  }
  const entry = await repository.retrieveRevisionByWikiId(
    resolved.page.id,
    revisionRef
  )
  const snapshot =
    entry && entry.revision.wikiSourceRef
      ? serializeDocsPlanSnapshot(
          page.data,
          entry.revision.wikiSourceRef,
          entry
        )
      : null
  if (!snapshot) {
    return {
      data: null,
      error: getError('projects/wiki-revision-not-found'),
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
      const wikiId = (await repository.wikiIdForDocsPage(row.id)) ?? row.id
      const [latest, revisionCount] = await Promise.all([
        repository.latestRevision(row),
        repository.countRevisions(row.id),
      ])
      return serializeDocsPlanSummary({
        page: row,
        wikiId,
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
      error: getError('projects/wiki-page-not-found'),
    }
  }
  if (!isDocsPlanKind(resolved.page.planKind)) {
    return {
      data: null,
      error: getError('projects/wiki-page-not-found'),
    }
  }
  const [context, associations, latest, revisionCount, wikiParentId] =
    await Promise.all([
      repository.planContext(
        scope.data.tenant.id,
        scope.data.project.id,
        resolved.wikiId
      ),
      repository.readAssociations(resolved.page),
      repository.latestRevision(resolved.page),
      repository.countRevisions(resolved.page.id),
      resolved.page.parentPageId
        ? repository.wikiIdForDocsPage(resolved.page.parentPageId)
        : null,
    ])
  const titles = await associationTitles(
    scope.data.tenant.id,
    scope.data.project.id,
    associations
  )
  return {
    data: serializeDocsPlan({
      page: resolved.page,
      wikiId: resolved.wikiId,
      wikiParentId,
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
      error: getError('projects/wiki-page-not-found'),
    }
  }
  const entries = await repository.listRevisions(resolved.page.id, {
    limit: query.limit,
    startingAfterWikiId: query.starting_after,
  })
  const items: DocsPlanHistoryItem[] = entries
    .slice(0, query.limit)
    .map((entry) => ({
      object: 'projects.wiki-revision' as const,
      id: entry.revision.wikiSourceRef ?? entry.revision.id,
      pageId: resolved.wikiId,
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
      error: getError('projects/wiki-page-not-found'),
    }
  }
  const links = await repository.listSupersedesLinks(
    scope.data.tenant.id,
    scope.data.project.id,
    resolved.page.id
  )
  const docsIds = [
    ...new Set(
      links.flatMap((l) => [l.successorDocsId, ...l.predecessorDocsIds])
    ),
  ]
  const wikiIds = await repository.wikiIdsForDocsPages(docsIds)
  const items = links.slice(0, 100).map((link) =>
    planLineageSchema.parse({
      object: 'projects.plan-lineage',
      id: link.id,
      tenantId: scope.data.tenant.id,
      projectId: scope.data.project.id,
      successorId: wikiIds.get(link.successorDocsId) ?? link.successorDocsId,
      predecessorIds: link.predecessorDocsIds.map(
        (id) => wikiIds.get(id) ?? id
      ),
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
