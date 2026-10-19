import type {
  DocsContextCoverage,
  DocsCoverage,
  DocsCoverageEntry,
  DocsCoverageState,
} from '@876/projects/contracts'
import { getError, type ProjectsError } from '../../http/errors.js'
import * as projects from '../projects/index.js'
import * as software from '../software/index.js'
import * as tenants from '../tenants/index.js'
import * as contextRepository from './docs.context.repository.js'
import * as reconcileRepository from './docs.reconcile.repository.js'
import * as resolverRepository from './docs.resolver.repository.js'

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

export const DOCS_COVERAGE_ENTITY_LIMIT = 500
export const DOCS_BACKFILL_QUEUE_LIMIT = 50
export const DOCS_CONTEXT_COVERAGE_NEXT = 5

const STATE_RANK: Record<DocsCoverageState, number> = {
  'needs-review': 0,
  'possibly-stale': 1,
  stub: 2,
  outline: 3,
  documented: 4,
}

// M22 backfill domain priority: Live first, then delivery/Run/Execution,
// Issues/Goals/Milestones, MCP/runtime tracking, Docs itself, everything
// else. Matched against the entity key and name.
const DOMAIN_PATTERNS: Array<{ rank: number; match: RegExp }> = [
  { rank: 0, match: /\blive\b/ },
  { rank: 1, match: /deliver|\brun\b|execut/ },
  { rank: 2, match: /issue|goal|milestone/ },
  { rank: 3, match: /\bmcp\b|runtime|harness|track/ },
  { rank: 4, match: /docs|guide/ },
]

function domainRank(key: string, name: string): number {
  const text = `${key} ${name}`.toLowerCase()
  for (const { rank, match } of DOMAIN_PATTERNS)
    if (match.test(text)) return rank
  return 5
}

function depthState(docDepth: string): DocsCoverageState {
  return docDepth === 'documented' || docDepth === 'outline' ? docDepth : 'stub'
}

/**
 * M22 progressive backfill coverage. Every durable entity resolves to one
 * coverage state: binding freshness overrides doc depth, so stale Docs
 * sort ahead of missing Docs. The backfill queue orders work by state
 * severity, then M22 domain priority, then open-obligation pressure.
 */
export async function getProjectDocsCoverage(
  tenantId: string,
  projectId: string
): Promise<DocsCoverage> {
  const rows = await software.listEntities(
    tenantId,
    projectId,
    DOCS_COVERAGE_ENTITY_LIMIT
  )
  const truncated = rows.length > DOCS_COVERAGE_ENTITY_LIMIT
  const entities = truncated ? rows.slice(0, DOCS_COVERAGE_ENTITY_LIMIT) : rows
  const entityIds = entities.map((entity) => entity.id)
  const [pages, freshness, openCounts, unboundPages, obligations] =
    await Promise.all([
      contextRepository.listPagesByEntityIds(tenantId, projectId, entityIds),
      resolverRepository.listEntityFreshness(tenantId, projectId),
      reconcileRepository.countOpenObligationsByEntity(tenantId, projectId),
      contextRepository.countUnboundPages(tenantId, projectId),
      reconcileRepository.listOpenProjectObligations(tenantId, projectId),
    ])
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
        : worst === 'possibly-stale'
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
      openObligations: openCounts.get(entity.id) ?? 0,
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
  const backfillQueue = entries
    .filter((entry) => entry.state !== 'documented')
    .sort((a, b) => {
      const state = STATE_RANK[a.state] - STATE_RANK[b.state]
      if (state !== 0) return state
      const domain =
        domainRank(a.entityKey, a.entityName) -
        domainRank(b.entityKey, b.entityName)
      if (domain !== 0) return domain
      const pressure = b.openObligations - a.openObligations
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
    unboundPages,
    conceptualAdvisories,
    obligations: obligations.map((obligation) => ({
      id: obligation.id,
      runId: obligation.runId,
      entityId: obligation.entityId,
      tier: obligation.tier as 1 | 2 | 3,
      impactKind: obligation.impactKind,
      reason: obligation.reason,
      state: obligation.state as 'open' | 'blocked',
      createdAt: Number(obligation.createdAt),
    })),
  }
}

export function summarizeCoverageForContext(
  coverage: DocsCoverage
): DocsContextCoverage {
  return {
    counts: coverage.counts,
    next: coverage.backfillQueue.slice(0, DOCS_CONTEXT_COVERAGE_NEXT),
  }
}
