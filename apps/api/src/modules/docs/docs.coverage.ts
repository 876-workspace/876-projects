import {
  type DocsContractCoverage,
  type DocsContractCoverageQuery,
  type DocsCoverage,
  type DocsCoverageEntry,
  type DocsCoverageState,
  type DocsDepth,
} from '@876/projects/contracts'
import { resolveDocsPolicy } from './docs.policy.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import * as projects from '../projects/index.js'
import * as software from '../software/index.js'
import * as tenants from '../tenants/index.js'
import * as contextRepository from './docs.context.repository.js'
import { computeDocsGaps, type DocsGapState } from './docs.gaps.js'
import * as resolverRepository from './docs.resolver.repository.js'
import {
  loadContractItems,
  summarizeContractCoverage,
} from './docs.contract-coverage.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export async function getCoverage(
  organizationId: string,
  projectRef: string
): Promise<ServiceResult<DocsCoverage>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return {
    data: await getProjectDocsCoverage(tenant.id, project.id),
    error: null,
  }
}

/** Coverage of discovered contracts by state, publication, kind and resource (D11). */
export async function getContractCoverage(
  organizationId: string,
  projectRef: string,
  query: DocsContractCoverageQuery
): Promise<ServiceResult<DocsContractCoverage>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return {
    data: summarizeContractCoverage(
      await loadContractItems(tenant.id, project.id),
      query
    ),
    error: null,
  }
}

export const DOCS_COVERAGE_ENTITY_LIMIT = 500
export const DOCS_BACKFILL_QUEUE_LIMIT = 50

const STATE_RANK: Record<DocsCoverageState, number> = {
  'needs-review': 0,
  'possibly-stale': 1,
  stub: 2,
  outline: 3,
  documented: 4,
}

function depthState(docDepth: string): DocsCoverageState {
  return docDepth === 'documented' || docDepth === 'outline' ? docDepth : 'stub'
}

function openObligationCount(totals?: Record<DocsGapState, number>): number {
  if (!totals) return 0
  return totals.missing + totals.stub + totals.stale + totals.incomplete
}

async function resolveProjectDocsDepth(
  tenantId: string,
  projectId: string
): Promise<DocsDepth> {
  return (await resolveDocsPolicy(tenantId, projectId)).depth
}

/**
 * Progressive backfill coverage. Every durable entity resolves to one
 * coverage state: binding freshness overrides doc depth, so stale Docs
 * sort ahead of missing Docs. The backfill queue orders work by state
 * severity, then open-obligation pressure, then entity key.
 */
export async function getProjectDocsCoverage(
  tenantId: string,
  projectId: string
): Promise<DocsCoverage> {
  const [rows, totalsByKind] = await Promise.all([
    software.listEntities(tenantId, projectId, DOCS_COVERAGE_ENTITY_LIMIT),
    software.countEntitiesByKind(tenantId, projectId),
  ])
  const truncated = rows.length > DOCS_COVERAGE_ENTITY_LIMIT
  // A contract that left the source stays on the map as removed and owes no Docs.
  const entities = (
    truncated ? rows.slice(0, DOCS_COVERAGE_ENTITY_LIMIT) : rows
  ).filter((entity) => entity.lifecycle !== 'removed')
  const entityIds = entities.map((entity) => entity.id)
  const [pages, freshness, unboundPages, depth] = await Promise.all([
    contextRepository.listPagesByEntityIds(tenantId, projectId, entityIds),
    resolverRepository.listEntityFreshness(tenantId, projectId),
    contextRepository.countUnboundPages(tenantId, projectId),
    resolveProjectDocsDepth(tenantId, projectId),
  ])
  const totalsByEntity = new Map<string, Record<DocsGapState, number>>()
  await Promise.all(
    entities.map(async (entity) => {
      const gapResult = await computeDocsGaps({
        tenantId,
        projectId,
        entityId: entity.id,
        depth,
        limit: 50,
      })
      totalsByEntity.set(entity.id, gapResult.totals)
    })
  )
  const pagesByEntity = new Map<string, typeof pages>()
  const conceptualAdvisories = await contextRepository.listCoveredPages(
    tenantId,
    projectId,
    [...freshness]
      .filter(
        ([, state]) => state === 'needs-review' || state === 'possibly-stale'
      )
      .map(([id]) => id)
  )
  for (const page of pages) {
    if (page.entityId === null) continue
    const list = pagesByEntity.get(page.entityId) ?? []
    list.push(page)
    pagesByEntity.set(page.entityId, list)
  }
  const entries: DocsCoverageEntry[] = entities.map((entity) => {
    const entityPages = pagesByEntity.get(entity.id) ?? []
    const worst = freshness.get(entity.id)
    const state: DocsCoverageState =
      worst === 'needs-review'
        ? 'needs-review'
        : worst === 'possibly-stale' ||
            entityPages.some((page) => page.unitStatus === 'stale')
          ? 'possibly-stale'
          : depthState(entity.docDepth)
    return {
      entityId: entity.id,
      entityKey: entity.key,
      entityName: entity.name,
      kind: entity.kind,
      state,
      pageId: entityPages[0]?.id ?? null,
      hasPublishedRevision: entityPages.some(
        (page) => page.publishedRevisionId !== null
      ),
      totals: totalsByEntity.get(entity.id) ?? {
        missing: 0,
        stub: 0,
        stale: 0,
        incomplete: 0,
        ok: 0,
      },
    }
  })
  const counts: DocsCoverage['counts'] = {
    total: entries.length,
    'needs-review': 0,
    'possibly-stale': 0,
    stub: 0,
    outline: 0,
    documented: 0,
  }
  for (const entry of entries) counts[entry.state] += 1
  const byKind: DocsCoverage['byKind'] = {}
  for (const [kind, total] of Object.entries(totalsByKind))
    byKind[kind] = { total, listed: 0 }
  for (const entry of entries) {
    const bucket = (byKind[entry.kind] ??= { total: 0, listed: 0 })
    bucket.listed += 1
    bucket.total = Math.max(bucket.total, bucket.listed)
  }
  const backfillQueue = entries
    .filter((entry) => entry.state !== 'documented')
    .sort((a, b) => {
      const state = STATE_RANK[a.state] - STATE_RANK[b.state]
      if (state !== 0) return state
      const pressure =
        openObligationCount(b.totals) - openObligationCount(a.totals)
      if (pressure !== 0) return pressure
      return a.entityKey.localeCompare(b.entityKey)
    })
    .slice(0, DOCS_BACKFILL_QUEUE_LIMIT)
  return {
    object: 'projects.docs-coverage',
    counts,
    entries,
    backfillQueue,
    truncated,
    byKind,
    unboundPages,
    conceptualAdvisories,
  }
}
