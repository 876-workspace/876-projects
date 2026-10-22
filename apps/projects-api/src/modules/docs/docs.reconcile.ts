import type {
  DocsHealth,
  RunDocumentationEvidence,
} from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as contextRepository from './docs.context.repository.js'
import * as repository from './docs.reconcile.repository.js'
import * as resolverRepository from './docs.resolver.repository.js'

/**
 * M14 Docs evaluation for authoritative reconciliation. Inspects persisted
 * Docs state — run revisions, binding fingerprints, section freshness —
 * and marks open obligations satisfied only on evidence:
 *
 * - §24A revision evidence: the Run produced a Docs revision on the
 *   obligated page (or a page bound to the obligated entity) covering an
 *   obligated section.
 * - §24B generated refresh: a Tier 1 obligation whose generated section
 *   fingerprint already equals the current contract fingerprint.
 *
 * Attested, blocked, and waived obligations are terminal and untouched.
 * Health: any open obligation is failing; otherwise any blocked
 * obligation (Docs debt exists) is needs-attention; otherwise clean.
 */
export type RunDocsEvaluation = {
  counts: {
    open: number
    satisfied: number
    attested: number
    blocked: number
    waived: number
  }
  health: DocsHealth
  evidence: RunDocumentationEvidence[]
  staleGeneratedSections: string[]
  possiblyStaleSections: string[]
  entityState: Map<string, 'open' | 'blocked' | 'resolved' | 'no-impact'>
}

const GENERATED_OWNER_PREFIX = 'generated-'
const STALE_LIST_CAP = 100

export async function evaluateRunDocs(
  tenantId: string,
  projectId: string,
  runId: string,
  options: { publishedOnly?: boolean } = {}
): Promise<RunDocsEvaluation> {
  // Completion can accept addressed drafts. After merge, only publication
  // satisfies the obligation; failed promotion must remain visible as debt.
  if (options.publishedOnly)
    await repository.reopenRevisionSatisfactions(tenantId, projectId, runId)
  const obligations = await repository.listRunObligations(
    tenantId,
    projectId,
    runId
  )
  const counts = {
    open: 0,
    satisfied: 0,
    attested: 0,
    blocked: 0,
    waived: 0,
  }
  for (const obligation of obligations) {
    if (obligation.state in counts)
      counts[obligation.state as keyof typeof counts] += 1
  }
  const open = obligations.filter((o) => o.state === 'open')
  const entityIds = [...new Set(obligations.map((o) => o.entityId))]
  const entityByObligation = new Map(obligations.map((o) => [o.id, o.entityId]))
  if (open.length === 0) {
    return {
      counts,
      health: counts.blocked > 0 ? 'needs-attention' : 'clean',
      evidence: [],
      staleGeneratedSections: [],
      possiblyStaleSections: [],
      entityState: entityStates(
        entityIds,
        new Map(obligations.map((o) => [o.id, o.state])),
        entityByObligation
      ),
    }
  }

  const revisions = await repository.listRunRevisions(
    tenantId,
    projectId,
    runId,
    options.publishedOnly ?? false
  )
  const [pages, bindings] = await Promise.all([
    contextRepository.listPagesByEntityIds(tenantId, projectId, entityIds),
    resolverRepository.listEntityBindings(tenantId, projectId, null),
  ])
  const fingerprintsByEntity = new Map<string, Set<string>>()
  for (const binding of bindings) {
    if (binding.contractFingerprint === null) continue
    const set = fingerprintsByEntity.get(binding.entityId) ?? new Set<string>()
    set.add(binding.contractFingerprint)
    fingerprintsByEntity.set(binding.entityId, set)
  }

  // Revision evidence index: page id → revisions with their section keys.
  const revisionsByPage = new Map<
    string,
    Array<{ id: string; keys: Set<string> }>
  >()
  for (const revision of revisions) {
    if (
      options.publishedOnly &&
      revision.state !== 'published' &&
      revision.state !== 'superseded'
    )
      continue
    const list = revisionsByPage.get(revision.pageId) ?? []
    list.push({
      id: revision.id,
      keys: new Set(
        revision.sections
          .filter((s) => s.baseVersion == null || s.version > s.baseVersion)
          .map((s) => s.key)
      ),
    })
    revisionsByPage.set(revision.pageId, list)
  }
  const pagesByEntity = new Map<string, string[]>()
  for (const page of pages) {
    if (page.entityId === null) continue
    const list = pagesByEntity.get(page.entityId) ?? []
    list.push(page.id)
    pagesByEntity.set(page.entityId, list)
  }

  const satisfiedIds: string[] = []
  const evidence: RunDocumentationEvidence[] = []
  // Generated fingerprints are indexed per entity page: a Tier 1
  // obligation is satisfied only by a refreshed generated section on one
  // of the obligated entity's own pages, never by another entity's match.
  const generatedByEntity = new Map<
    string,
    Array<{ key: string; fingerprint: string | null }>
  >()
  for (const page of pages) {
    if (page.entityId === null) continue
    for (const section of page.sections) {
      if (!section.owner.startsWith(GENERATED_OWNER_PREFIX)) continue
      const list = generatedByEntity.get(page.entityId) ?? []
      list.push({ key: section.key, fingerprint: section.sourceFingerprint })
      generatedByEntity.set(page.entityId, list)
    }
  }

  for (const obligation of open) {
    const candidatePages =
      obligation.pageId !== null
        ? [obligation.pageId]
        : (pagesByEntity.get(obligation.entityId) ?? [])
    let satisfiedBy: string | null = null
    for (const pageId of candidatePages) {
      for (const revision of revisionsByPage.get(pageId) ?? []) {
        const covers =
          obligation.sectionKeys.length === 0 ||
          obligation.sectionKeys.some((key) => revision.keys.has(key))
        if (!covers) continue
        satisfiedBy = revision.id
        evidence.push({
          docsRevisionId: revision.id,
          pageId,
          entityId: obligation.entityId,
          obligationId: obligation.id,
        })
        break
      }
      if (satisfiedBy) break
    }
    if (satisfiedBy) {
      satisfiedIds.push(obligation.id)
      continue
    }
    // §24B: a Tier 1 obligation is satisfied when a generated section
    // on the obligated entity's own page already carries the current
    // contract fingerprint over an obligated section key.
    if (obligation.tier === 1) {
      const current = fingerprintsByEntity.get(obligation.entityId) ?? new Set()
      const candidates = generatedByEntity.get(obligation.entityId) ?? []
      const refreshed = candidates.some(
        (section) =>
          section.fingerprint !== null &&
          current.has(section.fingerprint) &&
          (obligation.sectionKeys.length === 0 ||
            obligation.sectionKeys.includes(section.key))
      )
      if (refreshed) satisfiedIds.push(obligation.id)
    }
  }

  if (satisfiedIds.length > 0) {
    await repository.markObligationsSatisfied(
      tenantId,
      projectId,
      runId,
      satisfiedIds,
      BigInt(nowUnixSeconds())
    )
    counts.open -= satisfiedIds.length
    counts.satisfied += satisfiedIds.length
  }

  const staleGeneratedSections: string[] = []
  const possiblyStaleSections: string[] = []
  const entitiesWithOpen = new Set(
    obligations
      .filter((o) => o.state === 'open' && !satisfiedIds.includes(o.id))
      .map((o) => o.entityId)
  )
  for (const page of pages) {
    const current =
      page.entityId === null
        ? new Set<string>()
        : (fingerprintsByEntity.get(page.entityId) ?? new Set<string>())
    for (const section of page.sections) {
      if (section.owner.startsWith(GENERATED_OWNER_PREFIX)) {
        if (
          section.sourceFingerprint !== null &&
          current.size > 0 &&
          !current.has(section.sourceFingerprint) &&
          staleGeneratedSections.length < STALE_LIST_CAP
        )
          staleGeneratedSections.push(section.id)
      } else if (
        page.entityId !== null &&
        entitiesWithOpen.has(page.entityId) &&
        possiblyStaleSections.length < STALE_LIST_CAP
      ) {
        possiblyStaleSections.push(section.id)
      }
    }
  }

  return {
    counts,
    health:
      counts.open > 0
        ? 'failing'
        : counts.blocked > 0
          ? 'needs-attention'
          : 'clean',
    evidence,
    staleGeneratedSections,
    possiblyStaleSections,
    entityState: entityStates(
      entityIds,
      new Map(
        obligations.map((o) => [
          o.id,
          satisfiedIds.includes(o.id) ? 'satisfied' : o.state,
        ])
      ),
      entityByObligation
    ),
  }
}

export type RunDocsDebt = {
  blocked: number
  oldestBlockedAt: number | null
  // Completion requires an addressed obligation. An explicit block records
  // debt and clears this gate; post-merge health still requires publication.
  tier1Unresolved: string[]
}

/**
 * M20 Docs debt readout for health display. Read-only: counts blocked
 * obligations on the Run and reports the oldest block age so debt cannot
 * silently disappear after Run completion. M21 adds the unresolved Tier 1
 * obligation ids that feed the opt-in completion gate.
 */
export async function getRunDocsDebt(
  tenantId: string,
  projectId: string,
  runId: string,
  nowSeconds: number = nowUnixSeconds()
): Promise<RunDocsDebt> {
  const obligations = await repository.listRunObligations(
    tenantId,
    projectId,
    runId
  )
  const blocked = obligations.filter((o) => o.state === 'blocked')
  const tier1Unresolved = obligations
    .filter((o) => o.tier === 1 && o.state === 'open')
    .map((o) => o.id)
  if (blocked.length === 0)
    return { blocked: 0, oldestBlockedAt: null, tier1Unresolved }
  const oldest = blocked.reduce(
    (min, o) =>
      Number(o.resolvedAt ?? o.createdAt) < min
        ? Number(o.resolvedAt ?? o.createdAt)
        : min,
    nowSeconds
  )
  return { blocked: blocked.length, oldestBlockedAt: oldest, tier1Unresolved }
}

function entityStates(
  entityIds: string[],
  stateByObligation: Map<string, string>,
  entityByObligation?: Map<string, string>
): RunDocsEvaluation['entityState'] {
  const states = new Map<
    string,
    'open' | 'blocked' | 'resolved' | 'no-impact'
  >()
  for (const entityId of entityIds) states.set(entityId, 'no-impact')
  if (!entityByObligation) return states
  const rank = { open: 0, blocked: 1, resolved: 2, 'no-impact': 3 } as const
  const byEntity = new Map<string, Array<'open' | 'blocked' | 'resolved'>>()
  for (const [obligationId, state] of stateByObligation) {
    const entityId = entityByObligation.get(obligationId)
    if (!entityId) continue
    const mapped =
      state === 'open'
        ? 'open'
        : state === 'blocked'
          ? 'blocked'
          : ('resolved' as const)
    const list = byEntity.get(entityId) ?? []
    list.push(mapped)
    byEntity.set(entityId, list)
  }
  for (const [entityId, list] of byEntity) {
    list.sort((a, b) => rank[a] - rank[b])
    states.set(entityId, list[0] ?? 'no-impact')
  }
  return states
}

/**
 * Transaction-aware Docs debt read for the Delivery plane. Delivery owns its
 * transaction and resolves its Run's unaddressed Tier 1 obligations through
 * this public entrypoint; the query itself stays in the owning repository.
 */
export function listUnaddressedTier1(
  tx: Prisma.TransactionClient,
  tenantId: string,
  projectId: string,
  runId: string
) {
  return repository.listUnaddressedTier1(tx, tenantId, projectId, runId)
}

export function listUnaddressedTier1ForRuns(
  tenantId: string,
  runIds: string[]
) {
  return repository.listUnaddressedTier1ForRuns(tenantId, runIds)
}
