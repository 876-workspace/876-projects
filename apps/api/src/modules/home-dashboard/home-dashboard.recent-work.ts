import type {
  AiHarness,
  AiModel,
  HomeRecentWork,
} from '@876/projects/contracts'
import {
  cleanRawModelIdentifier,
  resolveAiIdentity,
  resolveHarnessKey,
} from '@876/projects/shared/ai-branding/index'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import { UNPLANNED_ACTOR_ID } from '../delivery/delivery.lifecycle.js'
import { splitEffortSuffix } from '../ai-catalog/ai-catalog.effort.js'

const CHANGED_PATHS_SHOWN = 5
const UNTITLED = 'Untitled work'

type DbTime = bigint | number

type RecentWorkIssue = {
  identifier: string
  summary?: string | null
  assigneeUserId?: string | null
  creatorActorId?: string | null
}

function isRealIssue(issue: RecentWorkIssue | null): issue is RecentWorkIssue {
  return issue !== null && issue.creatorActorId !== UNPLANNED_ACTOR_ID
}

/** One finished Execution as the delivery module reads it for Home. */
export type FinishedWork = {
  id: string
  briefId: string | null
  status: string
  terminationReason: string | null
  sessionTitle: string | null
  harnessKey: string | null
  modelKey: string | null
  canonicalModelKey?: string | null
  rawModelIdentifier?: string | null
  startedAt: DbTime | null
  finishedAt: DbTime | null
  updatedAt: DbTime
  acceptedByUserId?: string | null
  brief: { title: string } | null
  parent?: {
    run: { createdByUserId?: string | null }
  } | null
  issueClaims?: Array<{ ownerUserId: string | null }>
  assignedIssue: RecentWorkIssue | null
  run: {
    createdByUserId?: string | null
    issue: RecentWorkIssue
    project: { key: string }
  }
  reports: Array<{
    id: string
    kind: string
    status: string
    result: string | null
    title: string
    summary: string
    submittedAt: DbTime
  }>
  changedPaths: string[]
}

export type RecentWorkCatalog = {
  models?: readonly Pick<AiModel, 'key' | 'name' | 'aliases'>[]
  harnesses?: readonly Pick<AiHarness, 'key' | 'name'>[]
}

export type RecentWorkPerson = {
  userId: string
  name: string
  avatar: string | null
}

export type RecentWorkContext = {
  catalog?: RecentWorkCatalog
  people?: ReadonlyMap<string, RecentWorkPerson>
}

export type RecentWork = {
  items: HomeRecentWork[]
}

type SelectedRecentWork = {
  work: FinishedWork
  own: FinishedWork['reports'][number] | undefined
  report: FinishedWork['reports'][number] | undefined
}

function endedForMemory(work: FinishedWork): boolean {
  return (
    work.status === 'killed' ||
    /\boom\b|out of memory|memory/i.test(work.terminationReason ?? '')
  )
}

function isCompletedOutcome(
  work: FinishedWork,
  report: FinishedWork['reports'][number] | undefined
): boolean {
  // A cancel or memory kill is never a completed outcome, even if a report exists.
  if (work.status === 'canceled') return false
  if (endedForMemory(work)) return false
  if (report?.status === 'partial' && !report.result) return false
  if (
    report?.result === 'completed' ||
    report?.result === 'partial' ||
    report?.result === 'failed'
  )
    return report.result === 'completed'
  return work.status === 'completed'
}

function stripEffort(value: string): string {
  return splitEffortSuffix(value)?.base ?? value
}

export function resolveHarness(
  harnessKey: string | null,
  harnesses: readonly Pick<AiHarness, 'key' | 'name'>[] = []
): HomeRecentWork['harness'] {
  const raw = harnessKey?.trim()
  if (!raw) return null
  const canonical = resolveHarnessKey(raw)
  const catalogMatch = harnesses.find(
    (entry) => entry.key === raw || entry.key === canonical
  )
  if (catalogMatch) {
    const name = catalogMatch.name.trim()
    return name ? { key: catalogMatch.key, name } : null
  }
  const identity = resolveAiIdentity({ harness: raw })
  if (identity.harness.iconKey !== null) {
    return { key: identity.harness.key, name: identity.harness.name }
  }
  return null
}

export function resolveModel(
  work: Pick<
    FinishedWork,
    'modelKey' | 'canonicalModelKey' | 'rawModelIdentifier'
  >,
  models: readonly Pick<AiModel, 'key' | 'name' | 'aliases'>[] = []
): HomeRecentWork['model'] {
  const canonical = work.canonicalModelKey?.trim() || null
  const key = work.modelKey?.trim() || null
  const raw = work.rawModelIdentifier?.trim() || null
  if (!canonical && !key && !raw) return null

  const cleanedRaw = raw ? cleanRawModelIdentifier(raw) : null
  const strippedCanonical = canonical ? stripEffort(canonical) : null
  const strippedKey = key ? stripEffort(key) : null
  const strippedRaw = cleanedRaw ? stripEffort(cleanedRaw) : null

  const catalogMatch =
    models.find(
      (entry) =>
        (canonical !== null && entry.key === canonical) ||
        (strippedCanonical !== null && entry.key === strippedCanonical) ||
        (key !== null && entry.key === key) ||
        (strippedKey !== null && entry.key === strippedKey) ||
        (raw !== null && entry.key === raw) ||
        (strippedRaw !== null && entry.key === strippedRaw)
    ) ??
    models.find((entry) =>
      entry.aliases.some(
        (alias) =>
          (raw !== null && alias === raw) ||
          (strippedRaw !== null && alias === strippedRaw) ||
          (key !== null && alias === key) ||
          (strippedKey !== null && alias === strippedKey) ||
          (canonical !== null && alias === canonical) ||
          (strippedCanonical !== null && alias === strippedCanonical)
      )
    )

  const rawMatchesCatalogue =
    !raw ||
    !catalogMatch ||
    raw === catalogMatch.key ||
    strippedRaw === catalogMatch.key ||
    catalogMatch.aliases.some((alias) => alias === raw || alias === strippedRaw)

  if (catalogMatch && rawMatchesCatalogue) {
    const name = catalogMatch.name.trim()
    return name ? { key: catalogMatch.key, name } : null
  }

  const candidate = strippedRaw ?? strippedCanonical ?? strippedKey
  if (!candidate) return null
  const identity = resolveAiIdentity({ model: candidate })
  if (identity.model.iconKey !== null) {
    return {
      key: rawMatchesCatalogue
        ? (strippedCanonical ?? strippedKey ?? identity.model.key)
        : identity.model.key,
      name: identity.model.name,
    }
  }
  return null
}

/**
 * Accountable person for a finished execution: Run creator first, falling back
 * to the parent orchestrator's Run creator, the execution's Issue claim owner,
 * the accepting user, or the Issue assignee.
 */
export function personUserIdOf(work: FinishedWork): string | null {
  const candidate =
    work.run.createdByUserId ??
    work.parent?.run?.createdByUserId ??
    work.issueClaims?.[0]?.ownerUserId ??
    work.acceptedByUserId ??
    work.assignedIssue?.assigneeUserId ??
    work.run.issue.assigneeUserId ??
    null
  const trimmed = candidate?.trim()
  return trimmed ? trimmed : null
}

/**
 * Selects up to `limit` newest Executions whose derived outcome is `completed`,
 * keeping at most one (the newest) row per Brief.
 */
export function selectCompletedRecentWork(
  finished: readonly FinishedWork[],
  limit: number
): SelectedRecentWork[] {
  const selected: SelectedRecentWork[] = []
  const seenBriefs = new Set<string>()

  for (const work of finished) {
    if (selected.length >= limit) break
    const own = work.reports.find((report) => report.kind !== 'recovery')
    const report = own ?? work.reports[0]
    if (!isCompletedOutcome(work, report)) continue
    if (work.briefId) {
      if (seenBriefs.has(work.briefId)) continue
      seenBriefs.add(work.briefId)
    }
    selected.push({ work, own, report })
  }
  return selected
}

/**
 * Turns finished Executions, newest first, into one row per completed piece of
 * work. Partial, failed, cancelled and killed rows are omitted. A worker's own
 * report wins over any synthetic recovery report. A retry replaces its earlier
 * attempt on the same Brief.
 */
export function buildRecentWork(
  finished: readonly FinishedWork[],
  limit: number,
  context: RecentWorkContext = {}
): RecentWork {
  const selected = selectCompletedRecentWork(finished, limit)
  const items: HomeRecentWork[] = selected.map(({ work, own, report }) => {
    const title =
      work.brief?.title ||
      work.sessionTitle ||
      (own ? own.title : null) ||
      UNTITLED
    const personUserId = personUserIdOf(work)
    const resolvedPerson = personUserId
      ? (context.people?.get(personUserId) ?? null)
      : null
    const person =
      resolvedPerson && resolvedPerson.name.trim()
        ? {
            userId: resolvedPerson.userId,
            name: resolvedPerson.name.trim(),
            avatar: resolvedPerson.avatar,
          }
        : null

    // Standing runs use a synthetic Issue as a storage bucket. Reuse the
    // live-session marker so it never appears as the work's actual Issue.
    const issue = [work.assignedIssue, work.run.issue].find(isRealIssue)
    const issueSummary = issue?.summary?.trim() || null

    return {
      executionId: work.id,
      reportId: report?.id ?? null,
      issueIdentifier: issue?.identifier ?? null,
      issueSummary,
      projectKey: work.run.project.key,
      title,
      harness: resolveHarness(work.harnessKey, context.catalog?.harnesses),
      model: resolveModel(work, context.catalog?.models),
      person,
      ownReport: own !== undefined,
      changedPaths: work.changedPaths.slice(0, CHANGED_PATHS_SHOWN),
      changedPathCount: work.changedPaths.length,
      finishedAt: fromDbUnixSeconds(work.finishedAt ?? work.updatedAt),
    }
  })
  return { items }
}
