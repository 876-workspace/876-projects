import { randomUUID } from 'node:crypto'

import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as projects from '../projects/index.js'
import * as software from '../software/index.js'
import * as tenants from '../tenants/index.js'
import * as mergeRepository from './docs.merge.repository.js'
import { samplePublishedSections } from './docs.context.repository.js'
import {
  HARD_PATTERN_CODES,
  SOFT_PATTERN_CODES,
  lintPatchSections,
} from './docs.content-contracts.js'
import { resolveDocsImpact } from './docs.resolver.js'
import {
  SHADOW_CORPUS,
  SHADOW_SEED_GRAPH,
  validateShadowCorpus,
  type ShadowCase,
  type ShadowExpectation,
} from './docs.shadow-corpus.js'
import {
  REAL_PR_CORPUS,
  validateRealPRCorpus,
} from './docs.shadow-corpus.real.js'

/**
 * M19 shadow-corpus evaluation. Seeds a namespaced entity/binding graph,
 * replays every corpus case through the resolver in dry-run mode (a fresh
 * run id per case, so stored obligations never dedupe the measurement),
 * and scores known-impact recall against no-impact silence. Reviewed-
 * no-change and debt-age rates need production shadow logs; the harness
 * reports what dry-run replay can prove and names the rest as unmeasured.
 */
export type ShadowCaseResult = {
  id: string
  label: string
  category: ShadowCase['category']
  obligations: number
  tiers: number[]
  unmapped: number
  flags: string[]
  pass: boolean
  detail: string
}

export type ShadowReport = {
  generatedAt: string
  organizationId: string
  projectId: string
  cases: number
  passed: number
  failed: number
  recall: number
  falsePositiveRate: number
  unmappedRate: number
  obligationsByTier: Record<string, number>
  workNarrative: {
    sampledSections: number
    flaggedSections: number
    rate: number | null
    judgeRate: null
  }
  unmeasured: string[]
  results: ShadowCaseResult[]
}

export function scoreShadowCase(
  expectation: ShadowExpectation,
  actual: {
    obligations: number
    tiers: number[]
    unmapped: number
    flags: string[]
  }
): { pass: boolean; detail: string } {
  const problems: string[] = []
  if (expectation.impact === 'obligations' && actual.obligations === 0)
    problems.push('expected obligations, got none')
  if (expectation.impact === 'flags' && actual.flags.length === 0)
    problems.push('expected unresolved flags, got none')
  if (
    expectation.impact === 'none' &&
    (actual.obligations > 0 || actual.flags.length > 0)
  )
    problems.push(
      `expected silence, got ${actual.obligations} obligations and ${actual.flags.length} flags`
    )
  for (const tier of expectation.tiers ?? []) {
    if (!actual.tiers.includes(tier)) problems.push(`missing tier ${tier}`)
  }
  if (
    expectation.minObligations !== undefined &&
    actual.obligations < expectation.minObligations
  )
    problems.push(
      `expected ≥${expectation.minObligations} obligations, got ${actual.obligations}`
    )
  if (
    expectation.maxObligations !== undefined &&
    actual.obligations > expectation.maxObligations
  )
    problems.push(
      `expected ≤${expectation.maxObligations} obligations, got ${actual.obligations}`
    )
  if (
    expectation.minUnmapped !== undefined &&
    actual.unmapped < expectation.minUnmapped
  )
    problems.push(
      `expected ≥${expectation.minUnmapped} unmapped paths, got ${actual.unmapped}`
    )
  return {
    pass: problems.length === 0,
    detail: problems.length === 0 ? 'matched expectation' : problems.join('; '),
  }
}

export async function seedShadowGraph(
  tenantId: string,
  projectId: string
): Promise<{ entities: number; bindings: number }> {
  const now = BigInt(nowUnixSeconds())
  let entities = 0
  let bindings = 0
  for (const seed of SHADOW_SEED_GRAPH) {
    const existing = await software.findEntityByKey(
      tenantId,
      projectId,
      seed.entityKey
    )
    const entity =
      existing ??
      (await software.createEntity({
        id: generateId('softwareEntity'),
        tenantId,
        projectId,
        key: seed.entityKey,
        name: seed.entityName,
        kind: seed.kind,
        profile: seed.profile,
        createdAt: now,
        updatedAt: now,
      }))
    if (!existing) entities += 1
    const binding = await software.upsertPathBinding({
      id: generateId('softwareBinding'),
      tenantId,
      repositoryId: null,
      kind: 'path',
      locator: seed.locator,
      identityKey: `shadow-eval:${seed.locator}`,
      contractFingerprint: seed.fingerprint,
      fingerprintType: seed.fingerprintType,
      createdAt: now,
    })
    // Reset fingerprints to seed values: upsert leaves existing rows
    // untouched, and the no-impact cases compare against these exact
    // stored fingerprints.
    await mergeRepository.updateBindingFingerprint(binding.id, {
      contractFingerprint: seed.fingerprint,
      fingerprintType: seed.fingerprintType,
      fingerprintSource: binding.fingerprintSource,
    })
    bindings += 1
    await software.linkBindingToEntity({
      id: generateId('softwareBindingLink'),
      tenantId,
      projectId,
      bindingId: binding.id,
      ownerType: 'software-entity',
      ownerId: entity.id,
      role: 'implementation',
      createdAt: now,
      updatedAt: now,
    })
  }
  return { entities, bindings }
}

async function replayCorpus(
  organizationId: string,
  projectRef: string,
  cases: ShadowCase[]
): Promise<ShadowReport> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) throw new Error(`Tenant not found: ${organizationId}`)
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project) throw new Error(`Project not found: ${projectRef}`)
  await seedShadowGraph(tenant.id, project.id)

  const results: ShadowCaseResult[] = []
  for (const entry of cases) {
    const resolved = await resolveDocsImpact(organizationId, projectRef, {
      runId: `shadow-${randomUUID()}`,
      changedPaths: entry.changedPaths,
      contracts: entry.contracts,
      behavioralHints: entry.behavioralHints,
      ...(entry.newFeature === undefined
        ? {}
        : { newFeature: entry.newFeature }),
      ...(entry.behaviorChange === undefined
        ? {}
        : { behaviorChange: entry.behaviorChange }),
      dryRun: true,
    })
    if (!resolved.data)
      throw new Error(`Case ${entry.id} errored: ${resolved.error.code}`)
    const actual = {
      obligations: resolved.data.obligations.length,
      tiers: [...new Set(resolved.data.obligations.map((o) => o.tier))].sort(),
      unmapped: resolved.data.unmapped.length,
      flags: resolved.data.unresolvedFlags,
    }
    const scored = scoreShadowCase(entry.expect, actual)
    results.push({
      id: entry.id,
      label: entry.label,
      category: entry.category,
      ...actual,
      pass: scored.pass,
      detail: scored.detail,
    })
  }

  const impactCases = results.filter(
    (r) => cases.find((c) => c.id === r.id)?.expect.impact === 'obligations'
  )
  const flagCases = results.filter(
    (r) => cases.find((c) => c.id === r.id)?.expect.impact === 'flags'
  )
  const silentCases = results.filter(
    (r) => cases.find((c) => c.id === r.id)?.expect.impact === 'none'
  )
  const recalled =
    impactCases.filter((r) => r.obligations > 0).length +
    flagCases.filter((r) => r.flags.length > 0).length
  const noisy = silentCases.filter(
    (r) => r.obligations > 0 || r.flags.length > 0
  ).length
  const obligationsByTier: Record<string, number> = {}
  for (const result of results) {
    for (const tier of result.tiers) {
      const key = `tier${tier}`
      obligationsByTier[key] = (obligationsByTier[key] ?? 0) + 1
    }
  }
  const sampled = await samplePublishedSections(tenant.id, project.id, 200)
  const narrativeCodes: ReadonlySet<string> = new Set([
    ...HARD_PATTERN_CODES,
    ...SOFT_PATTERN_CODES,
  ])
  const flaggedSections = sampled.filter((section) => {
    const lint = lintPatchSections([section])
    return [...lint.errors, ...lint.warnings].some((finding) =>
      narrativeCodes.has(finding.code)
    )
  }).length
  return {
    generatedAt: new Date().toISOString(),
    organizationId,
    projectId: project.id,
    cases: results.length,
    passed: results.filter((r) => r.pass).length,
    failed: results.filter((r) => !r.pass).length,
    recall:
      impactCases.length + flagCases.length === 0
        ? 1
        : recalled / (impactCases.length + flagCases.length),
    falsePositiveRate:
      silentCases.length === 0 ? 0 : noisy / silentCases.length,
    unmappedRate:
      results.length === 0
        ? 0
        : results.filter((r) => r.unmapped > 0).length / results.length,
    obligationsByTier,
    workNarrative: {
      sampledSections: sampled.length,
      flaggedSections,
      rate: sampled.length ? flaggedSections / sampled.length : null,
      judgeRate: null,
    },
    unmeasured: [
      'reviewed-no-change rate (needs production attestations)',
      'missed-impact audit rate (needs later human audits)',
      'debt age (needs production blocked obligations)',
      'judge-model work-narrative rate (no judge sample)',
      ...(sampled.length === 0
        ? ['deterministic work-narrative rate (no published sections sampled)']
        : []),
    ],
    results,
  }
}

export async function runShadowCorpus(
  organizationId: string,
  projectRef: string
): Promise<ShadowReport> {
  const corpus = validateShadowCorpus()
  if (corpus.errors.length > 0)
    throw new Error(`Shadow corpus invalid: ${corpus.errors.join(' | ')}`)
  return replayCorpus(organizationId, projectRef, SHADOW_CORPUS)
}

/**
 * Real-PR replay over the same seed graph and dry-run evaluator.
 * Bounded to the recorded corpus: path-only, no production data, and
 * the same explicit unmeasured list as the synthetic run. Never point
 * this at a shared database; use a disposable loopback database.
 */
export async function runRealPRCorpus(
  organizationId: string,
  projectRef: string
): Promise<ShadowReport> {
  const corpus = validateRealPRCorpus()
  if (corpus.errors.length > 0)
    throw new Error(`Real-PR corpus invalid: ${corpus.errors.join(' | ')}`)
  return replayCorpus(organizationId, projectRef, REAL_PR_CORPUS)
}
