import type { HomeRecentWork } from '@876/projects/contracts'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'

const CHANGED_PATHS_SHOWN = 5
const UNTITLED = 'Untitled work'

type DbTime = bigint | number

/** One finished Execution as the delivery module reads it for Home. */
export type FinishedWork = {
  id: string
  briefId: string | null
  status: string
  terminationReason: string | null
  sessionTitle: string | null
  harnessKey: string | null
  modelKey: string | null
  startedAt: DbTime | null
  finishedAt: DbTime | null
  updatedAt: DbTime
  brief: { title: string } | null
  assignedIssue: { identifier: string } | null
  run: { issue: { identifier: string }; project: { key: string } }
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

export type RecentWork = {
  items: HomeRecentWork[]
  cancelledBeforeStart: number
}

function endedForMemory(work: FinishedWork): boolean {
  return (
    work.status === 'killed' ||
    /\boom\b|out of memory|memory/i.test(work.terminationReason ?? '')
  )
}

function outcomeOf(
  work: FinishedWork,
  report: FinishedWork['reports'][number] | undefined
): Pick<HomeRecentWork, 'outcome' | 'outcomeDetail'> {
  // A cancel is never a failure, even when 876 filed a recovery report for it.
  if (work.status === 'canceled')
    return { outcome: 'cancelled', outcomeDetail: null }
  if (endedForMemory(work)) {
    const memory = /\boom\b|memory/i.test(work.terminationReason ?? '')
    return { outcome: 'killed', outcomeDetail: memory ? 'memory' : null }
  }
  if (report?.status === 'partial' && !report.result)
    return { outcome: 'partial', outcomeDetail: null }
  if (
    report?.result === 'completed' ||
    report?.result === 'partial' ||
    report?.result === 'failed'
  )
    return { outcome: report.result, outcomeDetail: null }
  return {
    outcome: work.status === 'completed' ? 'completed' : 'failed',
    outcomeDetail: null,
  }
}

function workerOf(work: FinishedWork): string | null {
  const parts = [work.harnessKey, work.modelKey].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}

/**
 * Turns finished Executions, newest first, into one row per piece of work.
 * Workers cancelled before they started are counted, not listed. A worker's
 * own report wins over the recovery report 876 wrote when it filed none. A
 * retry replaces its earlier attempt on the same Brief.
 */
export function buildRecentWork(
  finished: readonly FinishedWork[],
  limit: number
): RecentWork {
  const items: HomeRecentWork[] = []
  const seenBriefs = new Set<string>()
  let cancelledBeforeStart = 0

  for (const work of finished) {
    if (work.status === 'canceled' && work.startedAt === null) {
      cancelledBeforeStart += 1
      continue
    }
    if (work.briefId) {
      if (seenBriefs.has(work.briefId)) continue
      seenBriefs.add(work.briefId)
    }
    const own = work.reports.find((report) => report.kind !== 'recovery')
    const report = own ?? work.reports[0]
    const title =
      work.brief?.title ||
      work.sessionTitle ||
      (own ? own.title : null) ||
      UNTITLED
    items.push({
      executionId: work.id,
      reportId: report?.id ?? null,
      issueIdentifier:
        work.assignedIssue?.identifier ?? work.run.issue.identifier,
      projectKey: work.run.project.key,
      title,
      ...outcomeOf(work, report),
      worker: workerOf(work),
      ownReport: own !== undefined,
      summary: own?.summary ?? '',
      changedPaths: work.changedPaths.slice(0, CHANGED_PATHS_SHOWN),
      changedPathCount: work.changedPaths.length,
      finishedAt: fromDbUnixSeconds(work.finishedAt ?? work.updatedAt),
    })
  }
  return { items: items.slice(0, limit), cancelledBeforeStart }
}
