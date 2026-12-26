import type {
  ModelQuality,
  ModelQualityGroup,
  QualityRole,
  UnreviewedExecutions,
} from '@876/projects/reviews'
import { addCounts } from '@876/projects'
import { Prisma } from '../../db/generated/prisma/client.js'
import { getError } from '../../http/errors.js'
import { resolveCatalogModel } from '../ai-catalog/index.js'
import {
  listQualityExecutions,
  resolveEnabledTenant,
  type QualityExecutionRow,
  type ServiceResult,
} from '../delivery/index.js'
import { sortBriefAttempts } from '../delivery/brief-attempts.js'
import * as repository from './reviews.repository.js'

export type ModelQualityFilter = {
  since?: bigint
  until?: bigint
  project?: string
  projectIds?: string[]
  briefSize?: string
  briefKind?: string
  harness?: string
  model?: string
  effort?: string
  guidance?: string
  role: QualityRole
}

type Work = 'implementation' | 'corrective' | 'review'
type Review = repository.ExecutionReviewRow & {
  findings: repository.ReviewFindingRow[]
}
type Usage = NonNullable<QualityExecutionRow['usage']>

const SMALL_SAMPLE = 5
type ExcludedCause =
  'brief_ambiguity' | 'environment' | 'preexisting' | 'review_error' | 'unknown'

const NOTE_UNREVIEWED = 'Unreviewed work is unknown, not successful.'
const NOTE_COSTS = 'The API-price value is what the tokens would cost at public prices, not a bill.'
const NOTE_SMALL = 'Small samples: do not rank models on them.'
const NOTE_ESCAPED =
  'Escaped defects are bugs reported after acceptance; a low count can also mean few bugs were reported.'
const NOTE_GUIDANCE =
  'Comparing guidance revisions shows a change in results, not proof that the guidance caused it.'
const NO_GUIDANCE_REVISION = 'none'

type RevisionTally = {
  executions: number
  reviewed: number
  firstPassAccepted: number
  firstPassReviewed: number
  findings: number
}

/**
 * Work kind of an Execution. An Execution on a `correction` task is corrective
 * (D20, same rule as classifyReport) and never a first attempt; reviewer
 * Executions are counted under their own role.
 */
function workOf(row: QualityExecutionRow): Work {
  if (row.taskClass === 'correction') return 'corrective'
  return row.role === 'reviewer' ? 'review' : 'implementation'
}

/**
 * Effective verdict: the latest decisive review by a human reviewer when one
 * exists, otherwise the latest decisive review by an agent reviewer.
 * `inconclusive` reviews never override a decisive one. Null when the
 * Execution has no decisive review (unreviewed is unknown).
 */
function effectiveReview(
  reviews: Review[]
): { review: Review; by: 'human' | 'agent' } | null {
  // An escaped-defect record is a later bug report, and a machine scan only
  // lists possible defects; neither is a verdict on the work.
  const decisive = reviews.filter(
    (r) =>
      r.verdict !== 'inconclusive' && r.provenance !== 'machine' && !r.escaped
  )
  const latest = (list: Review[]) =>
    [...list]
      .sort((a, b) =>
        a.createdAt !== b.createdAt
          ? a.createdAt < b.createdAt
            ? -1
            : 1
          : a.id.localeCompare(b.id)
      )
      .at(-1)
  const human = latest(decisive.filter((r) => r.reviewerExecutionId === null))
  if (human) return { review: human, by: 'human' }
  const agent = latest(decisive.filter((r) => r.reviewerExecutionId !== null))
  return agent ? { review: agent, by: 'agent' } : null
}

/**
 * First attempt of a Brief: the implementation Execution with the lowest
 * attempt number (sortBriefAttempts) that is not corrective and not a review.
 */
function firstAttemptIds(rows: QualityExecutionRow[]): Set<string> {
  const byBrief = new Map<string, QualityExecutionRow[]>()
  for (const row of rows) {
    if (!row.briefId) continue
    byBrief.set(row.briefId, [...(byBrief.get(row.briefId) ?? []), row])
  }
  const ids = new Set<string>()
  for (const attempts of byBrief.values()) {
    const first = sortBriefAttempts(attempts).find(
      (a) => workOf(a) === 'implementation'
    )
    if (first) ids.add(first.id)
  }
  return ids
}

function emptyGroup(
  modelKey: string | null,
  modelFamily: string | null,
  harnessKey: string | null,
  effort: string | null
): ModelQualityGroup {
  return {
    modelKey,
    modelFamily,
    harnessKey,
    effort,
    sampleSize: 0,
    executions: 0,
    reviewed: 0,
    unreviewed: 0,
    reviewCoverage: null,
    reviewers: { human: 0, agent: 0 },
    firstPassAccepted: 0,
    firstPassReviewed: 0,
    firstPassRate: null,
    findings: 0,
    findingsPerReviewed: null,
    escapedFindings: 0,
    acceptedExecutions: 0,
    escapeRate: null,
    findingsBySeverity: {},
    findingsByCategory: {},
    excludedFindings: {
      brief_ambiguity: 0,
      environment: 0,
      preexisting: 0,
      review_error: 0,
      unknown: 0,
    },
    reworkExecutions: 0,
    repairAttempts: 0,
    repairVerified: 0,
    repairRate: null,
    byWork: { implementation: 0, corrective: 0, review: 0 },
    usage: { firstAttempt: null, corrections: null },
  }
}

/** What some executions used, in exact decimals. Two currencies are not added. */
function usageOf(
  usages: readonly Usage[]
): ModelQualityGroup['usage']['firstAttempt'] {
  if (usages.length === 0) return null
  const sum = (counts: (number | null)[]) =>
    counts.reduce((total, count) => addCounts(total, count), null)
  const priced = usages.filter((usage) => usage.apiValue !== null)
  const currencies = new Set(priced.map((usage) => usage.currency))
  const oneCurrency = currencies.size === 1
  return {
    measured: true,
    inputTokens: sum(usages.map((usage) => usage.inputTokens)),
    outputTokens: sum(usages.map((usage) => usage.outputTokens)),
    apiValue: oneCurrency
      ? priced
          .reduce(
            (total, usage) => total.add(usage.apiValue!),
            new Prisma.Decimal(0)
          )
          .toFixed()
      : null,
    currency: oneCurrency ? priced[0]!.currency : null,
  }
}

/**
 * Model family of an Execution: the stored family, otherwise the catalog's
 * answer for its model, cached per (model, raw identifier, harness).
 */
export function modelFamilyResolver(tenantId: string) {
  const cache = new Map<string, string | null>()
  return async (row: QualityExecutionRow) => {
    if (row.modelFamily) return row.modelFamily
    const key = `${row.modelKey ?? ''}|${row.rawModelIdentifier ?? ''}|${row.harnessKey ?? ''}`
    if (!cache.has(key)) {
      const resolved = await resolveCatalogModel({
        tenantId,
        modelKey: row.modelKey,
        rawModelIdentifier: row.rawModelIdentifier,
        harnessKey: row.harnessKey,
        recordObservation: false,
      })
      cache.set(key, resolved.modelFamily)
    }
    return cache.get(key) ?? null
  }
}

/**
 * Per (model, family, harness, effort) quality facts over reviewed Executions.
 * Reviewed Executions are the denominator; unreviewed work is unknown. The
 * originating role groups by the model of the reviewed Execution; the
 * correcting role groups by the model of Executions named in remediations.
 * Findings whose cause is not `implementation`, or whose attribution is
 * `unknown`, are excluded from `findings` and counted in `excludedFindings`.
 * Repair success is verified remediations over addressed, verified or
 * unsuccessful remediations by the correcting Execution. The first-pass
 * outcome comes from the first attempt's own review and never changes after a
 * repair. No model is called and no account identifier is returned.
 */
export async function computeModelQuality(
  tenantId: string,
  filter: ModelQualityFilter
): Promise<ModelQuality> {
  // Project and time bounds are applied by the query. A Brief's first attempt
  // must be found among all its Executions, so when a time bound could cut
  // attempts off, the Briefs' Executions are read again without it.
  const inRange = await listQualityExecutions(tenantId, {
    projectId: filter.project,
    ...(filter.projectIds !== undefined ? { projectIds: filter.projectIds } : {}),
    since: filter.since,
    until: filter.until,
  })
  const timeBounded = filter.since !== undefined || filter.until !== undefined
  const briefIds = [
    ...new Set(inRange.flatMap((row) => (row.briefId ? [row.briefId] : []))),
  ]
  const all =
    timeBounded && briefIds.length > 0
      ? await listQualityExecutions(tenantId, {
          briefIds,
          ...(filter.projectIds !== undefined
            ? { projectIds: filter.projectIds }
            : {}),
        })
      : inRange
  const scopeIds = inRange.map((row) => row.id)
  const [reviews, remediations] = await Promise.all([
    repository.listReviewsWithFindingsForTenant(tenantId, scopeIds),
    repository.listRemediationsForTenant(tenantId, scopeIds),
  ])
  const firstIds = firstAttemptIds(all)
  const reviewsByExecution = new Map<string, Review[]>()
  for (const review of reviews) {
    reviewsByExecution.set(review.executionId, [
      ...(reviewsByExecution.get(review.executionId) ?? []),
      review,
    ])
  }
  const remediationsByExecution = new Map<
    string,
    repository.FindingRemediationRow[]
  >()
  for (const remediation of remediations) {
    if (!remediation.executionId) continue
    remediationsByExecution.set(remediation.executionId, [
      ...(remediationsByExecution.get(remediation.executionId) ?? []),
      remediation,
    ])
  }

  const familyOf = modelFamilyResolver(tenantId)

  const inScope = inRange.filter((row) => {
    if (filter.role === 'correcting' && !remediationsByExecution.has(row.id))
      return false
    if (filter.briefSize && row.briefSize !== filter.briefSize) return false
    if (filter.briefKind && row.briefKind !== filter.briefKind) return false
    const model = row.modelKey ?? row.rawModelIdentifier
    if (filter.model && model !== filter.model) return false
    if (filter.harness && row.harnessKey !== filter.harness) return false
    if (filter.effort && row.reasoningEffort !== filter.effort) return false
    return true
  })

  const groups = new Map<string, ModelQualityGroup>()
  const tallies = new Map<ModelQualityGroup, Map<string, RevisionTally>>()
  const usages = new Map<
    ModelQualityGroup,
    { firstAttempt: Usage[]; corrections: Usage[] }
  >()
  const usagesOf = (group: ModelQualityGroup) => {
    let sides = usages.get(group)
    if (!sides)
      usages.set(group, (sides = { firstAttempt: [], corrections: [] }))
    return sides
  }
  for (const row of inScope) {
    const modelKey = row.modelKey ?? row.rawModelIdentifier
    const key = JSON.stringify([modelKey, row.harnessKey, row.reasoningEffort])
    let group = groups.get(key)
    if (!group) {
      group = emptyGroup(
        modelKey,
        await familyOf(row),
        row.harnessKey,
        row.reasoningEffort
      )
      groups.set(key, group)
    }
    const work = workOf(row)
    group.byWork[work] += 1
    if (work === 'review') continue
    group.executions += 1
    if (work === 'corrective') {
      group.reworkExecutions += 1
      if (row.usage) usagesOf(group).corrections.push(row.usage)
    } else if (firstIds.has(row.id)) {
      if (row.usage) usagesOf(group).firstAttempt.push(row.usage)
    } else {
      group.reworkExecutions += 1
    }

    const revisionId = filter.guidance
      ? (row.snapshotGuidance.find((g) => g.slug === filter.guidance)
          ?.revisionId ?? NO_GUIDANCE_REVISION)
      : null
    let tally: RevisionTally | null = null
    if (revisionId !== null) {
      const byRevision = tallies.get(group) ?? new Map<string, RevisionTally>()
      tallies.set(group, byRevision)
      tally = byRevision.get(revisionId) ?? {
        executions: 0,
        reviewed: 0,
        firstPassAccepted: 0,
        firstPassReviewed: 0,
        findings: 0,
      }
      byRevision.set(revisionId, tally)
      tally.executions += 1
    }
    const effective = effectiveReview(reviewsByExecution.get(row.id) ?? [])
    if (effective?.review.verdict === 'accepted') group.acceptedExecutions += 1
    if (effective) {
      if (tally) tally.reviewed += 1
      group.reviewed += 1
      group.reviewers[effective.by] += 1
      if (work === 'implementation' && firstIds.has(row.id)) {
        group.firstPassReviewed += 1
        if (tally) tally.firstPassReviewed += 1
        const blocking = effective.review.findings.some(
          (f) =>
            f.cause === 'implementation' &&
            (f.severity === 'critical' || f.severity === 'major')
        )
        if (effective.review.verdict === 'accepted' && !blocking) {
          group.firstPassAccepted += 1
          if (tally) tally.firstPassAccepted += 1
        }
      }
    }
    for (const review of reviewsByExecution.get(row.id) ?? []) {
      for (const finding of review.findings) {
        if (finding.escaped) group.escapedFindings += 1
        if (
          finding.cause !== 'implementation' ||
          finding.attribution === 'unknown'
        ) {
          const excluded =
            finding.cause === 'implementation' ? 'unknown' : finding.cause
          if (excluded in group.excludedFindings)
            group.excludedFindings[excluded as ExcludedCause] += 1
          continue
        }
        group.findings += 1
        if (tally) tally.findings += 1
        group.findingsBySeverity[finding.severity] =
          (group.findingsBySeverity[finding.severity] ?? 0) + 1
        group.findingsByCategory[finding.category] =
          (group.findingsByCategory[finding.category] ?? 0) + 1
      }
    }
    if (filter.role === 'correcting') {
      for (const remediation of remediationsByExecution.get(row.id) ?? []) {
        if (
          ['addressed', 'verified', 'unsuccessful'].includes(
            remediation.outcome
          )
        ) {
          group.repairAttempts += 1
          if (remediation.outcome === 'verified') group.repairVerified += 1
        }
      }
    }
  }

  const result = [...groups.values()].map((group) => ({
    ...group,
    usage: {
      firstAttempt: usageOf(usagesOf(group).firstAttempt),
      corrections: usageOf(usagesOf(group).corrections),
    },
    sampleSize: group.reviewed,
    unreviewed: group.executions - group.reviewed,
    reviewCoverage:
      group.executions > 0 ? group.reviewed / group.executions : null,
    firstPassRate:
      group.firstPassReviewed > 0
        ? group.firstPassAccepted / group.firstPassReviewed
        : null,
    findingsPerReviewed:
      group.reviewed > 0 ? group.findings / group.reviewed : null,
    escapeRate:
      group.acceptedExecutions > 0
        ? group.escapedFindings / group.acceptedExecutions
        : null,
    ...(filter.guidance
      ? {
          byGuidanceRevision: Object.fromEntries(
            [...(tallies.get(group)?.entries() ?? [])].map(([id, t]) => [
              id,
              {
                executions: t.executions,
                reviewed: t.reviewed,
                firstPassRate:
                  t.firstPassReviewed > 0
                    ? t.firstPassAccepted / t.firstPassReviewed
                    : null,
                findings: t.findings,
              },
            ])
          ),
        }
      : {}),
    repairRate:
      group.repairAttempts > 0
        ? group.repairVerified / group.repairAttempts
        : null,
  }))
  const notes = [NOTE_UNREVIEWED, NOTE_COSTS, NOTE_ESCAPED]
  if (filter.guidance) notes.push(NOTE_GUIDANCE)
  if (result.some((group) => group.reviewed < SMALL_SAMPLE))
    notes.push(NOTE_SMALL)
  return { role: filter.role, groups: result, notes }
}

/**
 * Executions that have a Report and no review, newest first: the work
 * awaiting review, so nothing is accepted by default.
 */
export async function listUnreviewedExecutions(
  tenantId: string,
  filter: { project?: string; projectIds?: string[]; since?: bigint; role?: string }
): Promise<UnreviewedExecutions> {
  const all = await listQualityExecutions(tenantId, {
    projectId: filter.project,
    ...(filter.projectIds !== undefined ? { projectIds: filter.projectIds } : {}),
    role: filter.role,
    since: filter.since,
    hasReport: true,
  })
  const reviews = await repository.listReviewsWithFindingsForTenant(
    tenantId,
    all.map((row) => row.id)
  )
  const reviewed = new Set(reviews.map((r) => r.executionId))
  const items = all
    .filter((row) => !reviewed.has(row.id))
    .sort((a, b) =>
      a.createdAt === b.createdAt ? 0 : a.createdAt < b.createdAt ? 1 : -1
    )
    .map((row) => ({
      executionId: row.id,
      briefId: row.briefId,
      role: row.role,
      modelKey: row.modelKey ?? row.rawModelIdentifier,
      harnessKey: row.harnessKey,
      effort: row.reasoningEffort,
      createdAt: Number(row.createdAt),
    }))
  return { items }
}

/** Seconds for an ISO date or timestamp; an unreadable value is a 400, never ignored. */
export function parseTimeBound(
  value: string | undefined,
  field: string
): ServiceResult<bigint | undefined> {
  if (!value) return { data: undefined, error: null }
  const ms = Date.parse(value)
  if (Number.isNaN(ms))
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: `${field} is not a valid date.`,
      }),
    }
  return { data: BigInt(Math.floor(ms / 1000)), error: null }
}

export async function modelQuality(
  organizationId: string,
  query: {
    since?: string
    until?: string
    project?: string
    briefSize?: string
    briefKind?: string
    harness?: string
    model?: string
    effort?: string
    guidance?: string
    role: QualityRole
  },
  readableProjectIds?: string[]
): Promise<ServiceResult<ModelQuality>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  if (
    readableProjectIds !== undefined &&
    query.project &&
    !readableProjectIds.includes(query.project)
  ) {
    return { data: null, error: getError('projects/project-not-found') }
  }
  const since = parseTimeBound(query.since, 'since')
  if (since.error !== null) return since
  const until = parseTimeBound(query.until, 'until')
  if (until.error !== null) return until
  return {
    data: await computeModelQuality(tenant.data.id, {
      ...query,
      projectIds: readableProjectIds,
      since: since.data,
      until: until.data,
    }),
    error: null,
  }
}

export async function unreviewedExecutions(
  organizationId: string,
  query: { project?: string; since?: string; role?: string },
  readableProjectIds?: string[]
): Promise<ServiceResult<UnreviewedExecutions>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  if (
    readableProjectIds !== undefined &&
    query.project &&
    !readableProjectIds.includes(query.project)
  ) {
    return { data: null, error: getError('projects/project-not-found') }
  }
  const since = parseTimeBound(query.since, 'since')
  if (since.error !== null) return since
  return {
    data: await listUnreviewedExecutions(tenant.data.id, {
      ...query,
      projectIds: readableProjectIds,
      since: since.data,
    }),
    error: null,
  }
}
