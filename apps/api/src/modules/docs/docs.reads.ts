import type {
  DocsCatalog,
  DocsNavPage,
  DocsPage,
  DocsPageDetail,
  DocsPageReadOptions,
  DocsRevision,
  DocsSearchResult,
  DocsSection,
  DocsSetMenu,
} from '@876/projects/contracts'
import {
  docsProvenanceSchema,
  docsPublicationBoundarySchema,
  docsPublicationEvidenceSchema,
} from '@876/projects/contracts'
import {
  docsSetKeySchema,
  referenceSnapshotSchema,
} from '@876/projects/contracts'
import type {
  DocsPage as DocsPageRow,
  DocsRevision as DocsRevisionRow,
  DocsSection as DocsSectionRow,
  DocsGeneratedSource,
} from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import * as projects from '../projects/index.js'
import {
  canReadProject,
  listEntityStatements,
  renderBusinessRuleFieldsFromStatements,
  type KnowledgeActor,
} from '../software/index.js'
import * as tenants from '../tenants/index.js'
import * as pages from './docs.repository.js'
import * as repository from './docs.reads.repository.js'
import * as catalogRepository from './docs.catalog.repository.js'
import {
  endpointContract,
  sdkMethodContract,
  typeContract,
} from './docs.reference-contracts.js'
import {
  buildCatalog,
  buildSetMenu,
  createPlacer,
  generatorForSections,
  parseFieldsMarkdown,
  selectPlacedPages,
  toPlacement,
} from './docs.catalog.js'
import { getProjectConfig } from './docs.project-config.js'
import { approvalDetail } from './docs.approval-detail.js'
import { scopedPageDetail, type DocsReadScope } from './docs.reads.tiers.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import { resolveApprovalActor } from './docs.approval-actor.js'

export function listEntityDocs(
  ...args: Parameters<typeof repository.listEntityDocs>
) {
  return repository.listEntityDocs(...args)
}
export function countProjectUnitPagesByStatus(
  ...args: Parameters<typeof repository.countProjectUnitPagesByStatus>
) {
  return repository.countProjectUnitPagesByStatus(...args)
}
export function listProjectUnitPages(
  ...args: Parameters<typeof repository.listProjectUnitPages>
) {
  return repository.listProjectUnitPages(...args)
}
export function findPageProvenanceSource(
  ...args: Parameters<typeof repository.findPageProvenanceSource>
) {
  return repository.findPageProvenanceSource(...args)
}
export function listPageLinksForTarget(
  ...args: Parameters<typeof repository.listPageLinksForTarget>
) {
  return repository.listPageLinksForTarget(...args)
}
export function findPageSummary(
  ...args: Parameters<typeof repository.findPageSummary>
) {
  return repository.findPageSummary(...args)
}
export function markSectionsPossiblyStale(
  ...args: Parameters<typeof repository.markSectionsPossiblyStale>
) {
  return repository.markSectionsPossiblyStale(...args)
}
export function listPageTitles(
  ...args: Parameters<typeof repository.listPageTitles>
) {
  return repository.listPageTitles(...args)
}

export function listPageProjects(
  ...args: Parameters<typeof repository.listPageProjects>
) {
  return repository.listPageProjects(...args)
}

export function listEntityPageSummaries(
  ...args: Parameters<typeof repository.listEntityPageSummaries>
) {
  return repository.listEntityPageSummaries(...args)
}

export function listReadableDecisionPages(
  ...args: Parameters<typeof repository.listReadableDecisionPages>
) {
  return repository.listReadableDecisionPages(...args)
}

export function markDecisionPagesStale(
  ...args: Parameters<typeof repository.markDecisionPagesStale>
) {
  return repository.markDecisionPagesStale(...args)
}

export async function listSystemMapUnitPages(
  ...args: Parameters<typeof repository.listSystemMapUnitPages>
) {
  const rows = await repository.listSystemMapUnitPages(...args)
  return rows.map((row) => ({
    entityId: row.entityId,
    projectId: row.projectId,
    unitStatus: row.unitStatus,
    fields: parseFieldsMarkdown(row.sections[0]?.bodyMarkdown ?? null),
  }))
}

/**
 * Normal readers see published state; pending approval reads require an
 * explicit opt-in and verified maintainer authority.
 */
export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

type NavRow = {
  id: string
  key: string
  title: string
  summary: string | null
  mode: string
  lifecycle: string
  entityId: string | null
  unitKind?: string | null
  unitKey?: string | null
  unitStatus?: string | null
  parentPageId: string | null
  navigationOrder: number | null
  archivedAt?: Date | null
  entity?: { docDepth: string } | null
}

function anchorPaths(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [
    ...new Set(
      value.flatMap((anchor) =>
        anchor &&
        typeof anchor === 'object' &&
        typeof (anchor as { path?: unknown }).path === 'string'
          ? [(anchor as { path: string }).path]
          : []
      )
    ),
  ]
}

function toNavPage(row: NavRow, includeArchived = false): DocsNavPage {
  const base: DocsNavPage = {
    id: row.id,
    key: row.key,
    title: row.title,
    summary: row.summary,
    mode: row.mode as DocsNavPage['mode'],
    lifecycle: row.lifecycle as DocsNavPage['lifecycle'],
    entityId: row.entityId,
    unitKind: row.unitKind ?? null,
    unitKey: row.unitKey ?? null,
    unitStatus: row.unitStatus ?? null,
    parentPageId: row.parentPageId,
    navigationOrder: row.navigationOrder,
    incomplete: row.entity?.docDepth === 'outline',
  }
  if (!includeArchived) return base
  return {
    ...base,
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
  }
}

function toPage(row: DocsPageRow): DocsPage {
  return {
    object: 'projects.docs-page',
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    key: row.key,
    title: row.title,
    summary: row.summary,
    entityId: row.entityId,
    unitKind: row.unitKind,
    unitKey: row.unitKey,
    unitStatus: row.unitStatus,
    sourcePaths: anchorPaths(row.sourceAnchors),
    sourceReferences: row.sourceReferences,
    mode: row.mode as DocsPage['mode'],
    audience: row.audience as DocsPage['audience'],
    visibility: row.visibility as DocsPage['visibility'],
    lifecycle: row.lifecycle as DocsPage['lifecycle'],
    parentPageId: row.parentPageId,
    navigationOrder: row.navigationOrder,
    publishedRevisionId: row.publishedRevisionId,
    structureVersion: row.structureVersion,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  }
}

function toSection(
  row: DocsSectionRow & { generatedSource?: DocsGeneratedSource | null }
): DocsSection {
  const source = row.generatedSource
  const generated =
    source?.rendererKey && source.snapshotJson != null
      ? referenceSnapshotSchema.parse({
          rendererKey: source.rendererKey,
          snapshot: source.snapshotJson,
        })
      : null
  return {
    ...(generated
      ? {
          generated: {
            ...generated,
            generatorVersion: source!.generatorVersion,
            verifiedSha: source!.verifiedSha,
          },
        }
      : {}),
    object: 'projects.docs-section',
    possiblyStale: row.possiblyStale,
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    pageId: row.pageId,
    key: row.key,
    title: row.title,
    order: row.order,
    owner: row.owner as DocsSection['owner'],
    bodyMarkdown: row.bodyMarkdown,
    sourceFingerprint: row.sourceFingerprint,
    ...(row.provenance
      ? { provenance: docsProvenanceSchema.parse(row.provenance) }
      : {}),
    verifiedRevision: row.verifiedRevision,
    verifiedAt: row.verifiedAt === null ? null : Number(row.verifiedAt),
    visibility: row.visibility as DocsSection['visibility'],
    version: row.version,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  }
}

function toRevision(row: DocsRevisionRow): DocsRevision {
  return {
    object: 'projects.docs-revision',
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    pageId: row.pageId,
    state: row.state as DocsRevision['state'],
    runId: row.runId,
    executionId: row.executionId,
    branch: row.branch,
    pullRequestUrl: row.pullRequestUrl,
    baseRevision: row.baseRevision,
    headRevision: row.headRevision,
    mergeRevision: row.mergeRevision,
    publicationBoundary:
      row.publicationBoundary as DocsRevision['publicationBoundary'],
    publicationRevision: row.publicationRevision,
    publicationEvidence: row.publicationEvidence
      ? docsPublicationEvidenceSchema.parse(row.publicationEvidence)
      : null,
    draftedBy: {
      kind: row.draftedByKind as DocsRevision['draftedBy']['kind'],
      id: row.draftedById,
    },
    reason: row.reason,
    createdAt: Number(row.createdAt),
    publishedAt: row.publishedAt === null ? null : Number(row.publishedAt),
  }
}

async function resolveScope(
  organizationId: string,
  projectRef: string,
  actor?: KnowledgeActor
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  if (
    actor &&
    actor.kind !== 'service' &&
    (project.visibility === 'private' || actor.delegatedProjectId)
  ) {
    if (
      !(await canReadProject(
        {
          id: project.id,
          tenantId: project.tenantId,
          visibility: project.visibility,
        },
        actor
      ))
    )
      return { data: null, error: getError('projects/project-not-found') }
  }
  return { data: { tenant, project }, error: null }
}

/**
 * Cross-module existence check. Other domains route docs-page subject
 * checks through here instead of querying Docs tables directly.
 */
export async function docsPageExists(
  tenantId: string,
  projectId: string,
  pageId: string
): Promise<boolean> {
  return pages.docsPageExists(tenantId, projectId, pageId)
}

export async function listNav(
  organizationId: string,
  projectRef: string,
  options: { includeArchived?: boolean; actor?: KnowledgeActor } = {}
): Promise<ServiceResult<DocsNavPage[]>> {
  const scope = await resolveScope(organizationId, projectRef, options.actor)
  if (!scope.data) return scope
  const includeArchived = Boolean(options.includeArchived)
  const rows = includeArchived
    ? await repository.listReaderPages(
        scope.data.tenant.id,
        scope.data.project.id,
        {},
        500,
        { includeArchived: true }
      )
    : await repository.listReaderPages(
        scope.data.tenant.id,
        scope.data.project.id
      )
  const visibleIds = new Set(rows.map((row) => row.id))
  return {
    data: rows.map((row) =>
      toNavPage(
        {
          ...row,
          parentPageId:
            row.parentPageId && visibleIds.has(row.parentPageId)
              ? row.parentPageId
              : null,
        },
        includeArchived
      )
    ),
    error: null,
  }
}

/** Products, their doc sets and counts, and the Project's own pages (D27). */
export async function readCatalog(
  organizationId: string,
  projectRef: string,
  options: { includeArchived?: boolean; actor?: KnowledgeActor } = {}
): Promise<ServiceResult<DocsCatalog>> {
  const scope = await resolveScope(organizationId, projectRef, options.actor)
  if (!scope.data) return scope
  const { tenant, project } = scope.data
  const [entities, pages] = await Promise.all([
    catalogRepository.listCatalogEntities(tenant.id, project.id),
    options.includeArchived
      ? catalogRepository.listCatalogPages(tenant.id, project.id, {
          includeArchived: true,
        })
      : catalogRepository.listCatalogPages(tenant.id, project.id),
  ])
  return {
    data: buildCatalog({
      project: {
        id: project.id,
        key: project.key,
        name: project.name,
        description: project.description ?? null,
      },
      entities,
      pages,
      includeArchived: options.includeArchived,
    }),
    error: null,
  }
}

/** The menu of one doc set of a product, or of the Project's own pages. */
export async function readSetMenu(
  organizationId: string,
  projectRef: string,
  setRef: string,
  productKey: string | null,
  options: { includeArchived?: boolean; actor?: KnowledgeActor } = {}
): Promise<ServiceResult<DocsSetMenu>> {
  const scope = await resolveScope(organizationId, projectRef, options.actor)
  if (!scope.data) return scope
  const { tenant, project } = scope.data
  const setKey = docsSetKeySchema.safeParse(setRef)
  if (!setKey.success)
    return { data: null, error: getError('projects/not-found') }
  const [entities, pages] = await Promise.all([
    catalogRepository.listCatalogEntities(tenant.id, project.id),
    options.includeArchived
      ? catalogRepository.listCatalogPages(tenant.id, project.id, {
          includeArchived: true,
        })
      : catalogRepository.listCatalogPages(tenant.id, project.id),
  ])
  const placer = createPlacer(entities)
  const product = productKey
    ? (placer.products.find((candidate) => candidate.entity.key === productKey)
        ?.entity ?? null)
    : null
  if (productKey && !product)
    return { data: null, error: getError('projects/not-found') }
  const selected = selectPlacedPages(
    placer,
    pages,
    product?.id ?? null,
    setKey.data,
    { includeArchived: options.includeArchived }
  )
  const config =
    !product && setKey.data === 'guides'
      ? await getProjectConfig(organizationId, projectRef)
      : null
  return {
    data: buildSetMenu({
      entities,
      product,
      setKey: setKey.data,
      pages: await catalogRepository.loadMenuPages(
        tenant.id,
        project.id,
        selected
      ),
      categoryGroups: config?.data?.categoryGroups ?? [],
      includeArchived: options.includeArchived,
    }),
    error: null,
  }
}

export async function retrieveDetail(
  organizationId: string,
  projectRef: string,
  pageRef: string,
  options: DocsPageReadOptions & {
    verifiedUserId?: string | null
    actor?: KnowledgeActor
    /**
     * Who the read is for, or how to find out once the page is known to be
     * readable. Omitted by in-process callers, which receive every tier; the
     * HTTP controller always passes one (D04, D05).
     */
    scope?: DocsReadScope | (() => Promise<DocsReadScope>)
  } = {}
): Promise<ServiceResult<DocsPageDetail>> {
  const scope = await resolveScope(organizationId, projectRef, options.actor)
  if (!scope.data) return scope
  if (options.includePending) {
    const actor = await resolveApprovalActor(
      organizationId,
      options.verifiedUserId ?? null
    )
    if (!actor.data) return actor
  }
  const { tenant, project } = scope.data
  // Archived pages are excluded by resolvePageRef (LIVE_PAGE) and
  // getPageWithSections/getPendingPageWithSections (READER_PAGE/LIVE_PAGE).
  // retrieveDetail has no includeArchived preview path in this phase.
  const resolved = await pages.resolvePageRef(tenant.id, project.id, pageRef)
  if (!resolved)
    return { data: null, error: getError('projects/docs-page-not-found') }
  const pendingPage = options.includePending
    ? await repository.getPendingPageWithSections(
        tenant.id,
        project.id,
        resolved.page.id
      )
    : null
  const full =
    pendingPage ??
    (await repository.getPageWithSections(
      tenant.id,
      project.id,
      resolved.page.id
    ))
  if (!full)
    return { data: null, error: getError('projects/docs-page-not-found') }
  // Breadcrumb chain, root-first, guarded against parent cycles.
  const parents: DocsNavPage[] = []
  const seen = new Set<string>([full.id])
  let parentId = full.parentPageId
  while (parentId !== null && !seen.has(parentId)) {
    seen.add(parentId)
    const parent = await repository.getPageWithSections(
      tenant.id,
      project.id,
      parentId
    )
    if (!parent) break
    parents.unshift(
      toNavPage({
        id: parent.id,
        key: parent.key,
        title: parent.title,
        summary: parent.summary,
        mode: parent.mode,
        lifecycle: parent.lifecycle,
        entityId: parent.entityId,
        unitKind: parent.unitKind,
        unitKey: parent.unitKey,
        unitStatus: parent.unitStatus,
        parentPageId: parent.parentPageId,
        navigationOrder: parent.navigationOrder,
        entity: parent.entity,
      })
    )
    parentId = parent.parentPageId
  }
  const published = full.publishedRevisionId
    ? await repository.publishedRevision(
        tenant.id,
        project.id,
        full.publishedRevisionId
      )
    : null
  const readScope =
    typeof options.scope === 'function'
      ? await options.scope()
      : (options.scope ?? 'maintainer')
  // A reader's approval block is blank (D04), so nothing is looked up for them.
  let approval: DocsPageDetail['approval'] = {
    awaiting: false,
    since: null,
    approvedBy: null,
    approvedAt: null,
  }
  try {
    if (readScope !== 'reader')
      approval = await approvalDetail(
        organizationId,
        tenant.id,
        project.id,
        full.id,
        published
      )
  } catch (error) {
    if (error instanceof SessionIdentityUnavailable)
      return { data: null, error: getError('projects/identity-unavailable') }
    throw error
  }
  const pending = pendingPage?.revisions[0]
  const sections = pending
    ? pending.sections
        .filter((section) => !section.removed)
        .flatMap((section) => {
          const live = full.sections.find((row) => row.id === section.sectionId)
          if (live && live.visibility !== 'internal') return []
          const unchanged = live && section.version === section.baseVersion
          return [
            toSection({
              ...section,
              id: section.sectionId ?? section.id,
              tenantId: tenant.id,
              projectId: project.id,
              pageId: full.id,
              visibility: 'internal',
              possiblyStale: unchanged ? live.possiblyStale : false,
              sourceFingerprint: unchanged ? live.sourceFingerprint : null,
              verifiedRevision: unchanged ? live.verifiedRevision : null,
              verifiedAt: unchanged ? live.verifiedAt : null,
              createdAt: live?.createdAt ?? pending.createdAt,
              updatedAt: pending.createdAt,
              generatedSource: unchanged ? live.generatedSource : null,
            }),
          ]
        })
    : full.sections.map(toSection)
  const renderedSections =
    full.unitKind === 'business-rule' && full.entityId
      ? await (async () => {
          const statements = await listEntityStatements(
            tenant.id,
            project.id,
            [full.entityId!],
            50
          )
          if (statements.length === 0) return sections
          return sections.map((section) => {
            if (section.key !== 'fields') return section
            const rendered = renderBusinessRuleFieldsFromStatements(
              parseFieldsMarkdown(section.bodyMarkdown),
              statements,
              full.unitKey
            )
            return {
              ...section,
              bodyMarkdown: `\`\`\`json\n${JSON.stringify(rendered, null, 2)}\n\`\`\``,
            }
          })
        })()
      : sections
  const placer = createPlacer(
    await catalogRepository.listCatalogEntities(tenant.id, project.id)
  )
  // The same audience the menu computes, so the page's doc set agrees (D07).
  const endpoint =
    full.unitKind === 'endpoint' && !generatorForSections(full.sections)
      ? ((
          await catalogRepository.endpointPlacements(
            tenant.id,
            project.id,
            [{ id: full.id, sourceAnchors: full.sourceAnchors }],
            await catalogRepository.openApiPageIds(tenant.id, project.id)
          )
        ).get(full.id) ?? null)
      : null
  const placement = toPlacement(
    placer.place({
      endpoint,
      id: full.id,
      key: full.key,
      title: full.title,
      summary: full.summary,
      entityId: full.entityId,
      unitKind: full.unitKind,
      generator: generatorForSections(full.sections),
      parentPageId: full.parentPageId,
      navigationOrder: full.navigationOrder,
    })
  )
  const detail: DocsPageDetail = {
    object: 'projects.docs-page-detail',
    placement,
    approval: pending
      ? { ...approval, awaiting: true, since: Number(pending.createdAt) }
      : approval,
    publication: {
      boundary: published?.publicationBoundary
        ? docsPublicationBoundarySchema.parse(published.publicationBoundary)
        : null,
      revision:
        published?.publicationRevision ?? published?.mergeRevision ?? null,
      evidence: published?.publicationEvidence
        ? docsPublicationEvidenceSchema.parse(published.publicationEvidence)
        : null,
    },
    incomplete: full.entity?.docDepth === 'outline',
    page: toPage(full),
    sections: renderedSections,
    parents,
    ...(full.unitKind === 'endpoint' && full.unitKey
      ? {
          contract: await endpointContract(tenant.id, project.id, full.unitKey),
        }
      : {}),
    ...(full.unitKind === 'sdk-method' && full.unitKey
      ? { sdk: await sdkMethodContract(tenant.id, project.id, full.unitKey) }
      : full.unitKind === 'type' && full.unitKey
        ? { sdk: await typeContract(tenant.id, project.id, full.unitKey) }
        : {}),
  }
  return {
    data: scopedPageDetail(detail, readScope),
    error: null,
  }
}

export async function listRevisions(
  organizationId: string,
  projectRef: string,
  pageRef: string,
  limit: number,
  actor?: KnowledgeActor
): Promise<ServiceResult<DocsRevision[]>> {
  const scope = await resolveScope(organizationId, projectRef, actor)
  if (!scope.data) return scope
  const { tenant, project } = scope.data
  const resolved = await pages.resolvePageRef(tenant.id, project.id, pageRef)
  if (!resolved)
    return { data: null, error: getError('projects/docs-page-not-found') }
  const rows = await repository.listPageRevisions(
    tenant.id,
    project.id,
    resolved.page.id,
    limit
  )
  return { data: rows.map(toRevision), error: null }
}

export async function search(
  organizationId: string,
  projectRef: string,
  query: string,
  actor?: KnowledgeActor
): Promise<
  ServiceResult<{
    object: 'projects.docs-search-results'
    items: DocsSearchResult[]
  }>
> {
  const scope = await resolveScope(organizationId, projectRef, actor)
  if (!scope.data) return scope
  const { tenant, project } = scope.data
  const needle = query.trim().toLowerCase()
  const {
    pages: matchedPages,
    aliasPages,
    entityPages,
    sourcePages,
    sections,
  } = await repository.searchDocs(tenant.id, project.id, query.trim())
  // Alias, entity-name and source-label hits are page-level matches. The
  // contract has no dedicated variant for them, so they share the broad
  // page-level 'summary' match rather than claiming a title hit.
  const metadataMatches = [...aliasPages, ...entityPages, ...sourcePages]
  const items: DocsSearchResult[] = [
    ...matchedPages.map((page) => ({
      pageId: page.id,
      pageKey: page.key,
      pageTitle: page.title,
      pageSummary: page.summary,
      sectionId: null,
      sectionKey: null,
      sectionTitle: null,
      match: (page.title.toLowerCase().includes(needle)
        ? 'title'
        : 'summary') as DocsSearchResult['match'],
    })),
    ...metadataMatches.map((page) => ({
      pageId: page.id,
      pageKey: page.key,
      pageTitle: page.title,
      pageSummary: page.summary,
      sectionId: null,
      sectionKey: null,
      sectionTitle: null,
      match: 'summary' as DocsSearchResult['match'],
    })),
    ...sections.map((section) => ({
      pageId: section.page.id,
      pageKey: section.page.key,
      pageTitle: section.page.title,
      pageSummary: section.page.summary,
      sectionId: section.id,
      sectionKey: section.key,
      sectionTitle: section.title,
      match: (section.title.toLowerCase().includes(needle)
        ? 'section-title'
        : 'section-body') as DocsSearchResult['match'],
    })),
  ]
  return {
    data: { object: 'projects.docs-search-results', items: items.slice(0, 25) },
    error: null,
  }
}
