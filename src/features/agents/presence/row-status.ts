import {
  END_REASON_COPY,
  type AgentEndReason,
} from '@876/projects/agent-end-reason'
import type { PresenceExecution } from './types'

export type RowStatusKind =
  'working' | 'attention' | 'done' | 'done-no-report' | 'quiet' | 'superseded'

export type RowStatus = {
  kind: RowStatusKind
  /** Plain-language label; always shown as text, never colour alone. */
  label: string
  tone: 'live' | 'bad' | 'good' | 'muted'
  /** What to do next, for failed rows. Never raw logs. */
  hint: string | null
  /** A live row whose data has gone quiet. */
  stale: boolean
}

/** Under this a stopped worker with nothing to show is "stopped early". */
export const QUIET_MAX_SECONDS = 120
/** Live data older than this is shown as "No activity for N min". */
export const STALE_AFTER_SECONDS = 5 * 60

/** Reasons that need a person; the rest fall back to what the worker did. */
const ATTENTION_REASONS: readonly AgentEndReason[] = [
  'usage-limit',
  'auth',
  'permission-denied',
  'startup-timeout',
  'timed-out',
  'crashed',
]

export function didRealWork(execution: PresenceExecution, now: number) {
  const isUntitled = /^(untitled work|untitled)$/i.test(
    (execution.title ?? '').trim()
  )
  const end = execution.finishedAt ?? now
  const durationWork =
    !isUntitled && end - execution.startedAt >= QUIET_MAX_SECONDS
  return (
    Boolean(execution.report) ||
    durationWork ||
    execution.taskCounts.completed > 0 ||
    (execution.changedPathCount ?? 0) > 0
  )
}

const status = (
  kind: RowStatusKind,
  label: string,
  tone: RowStatus['tone'],
  extra: Partial<RowStatus> = {}
): RowStatus => ({ kind, label, tone, hint: null, stale: false, ...extra })

/**
 * One status per row, from existing fields so old rows with no recorded
 * reason still read sensibly. "Finished" never describes anything but a
 * completed outcome.
 */
export function rowStatus(
  execution: PresenceExecution,
  now: number
): RowStatus {
  if (execution.state !== 'ended') {
    const stale =
      !execution.live ||
      now - (execution.activity?.at ?? execution.lastActivityAt) >
        STALE_AFTER_SECONDS
    return status('working', 'Working', 'live', { stale })
  }
  const { outcome, endReason } = execution
  const reason = endReason?.reason ?? null
  const attentionReason = (value: typeof reason): value is AgentEndReason =>
    ATTENTION_REASONS.some((item) => item === value)
  const work = didRealWork(execution, now)
  const report = execution.report
  if (execution.supersededBy && outcome !== 'completed')
    return status('superseded', 'Replaced by a later attempt', 'muted')
  if (outcome === 'completed') {
    if (report?.status === 'final') return status('done', 'Done', 'good')
    return work
      ? status('done-no-report', 'Done, no final report', 'muted')
      : status('quiet', 'Stopped early', 'muted')
  }
  if (outcome === 'handed_off') return status('done', 'Handed off', 'good')
  if (reason === 'auto-ended') return status('quiet', 'Discontinued', 'muted')
  if (attentionReason(reason)) {
    const copy = END_REASON_COPY[reason]
    return status('attention', copy.label, 'bad', { hint: copy.hint })
  }
  if (outcome === 'cancelled' || reason === 'canceled')
    return status('quiet', work ? 'Canceled' : 'Discontinued', 'muted')
  if (!work) return status('quiet', 'Stopped early', 'muted')
  if (report && report.status === 'final') return status('done', 'Done', 'good')
  if (outcome === 'failed')
    return status('attention', 'Failed', 'bad', {
      hint: 'The worker ended with an error. Retry the work or open the session.',
    })
  // Ended with real work, no outcome and no report.
  return status('done-no-report', 'Ended, no final report', 'muted')
}

export type RowGroup = 'live' | 'attention' | 'done' | 'quiet'

const GROUP: Record<RowStatusKind, RowGroup> = {
  working: 'live',
  attention: 'attention',
  done: 'done',
  'done-no-report': 'done',
  quiet: 'quiet',
  superseded: 'quiet',
}

export type GroupedRows = {
  live: PresenceExecution[]
  attention: PresenceExecution[]
  done: PresenceExecution[]
  quiet: PresenceExecution[]
  statuses: Map<string, RowStatus>
  counts: { live: number; attention: number; done: number; quiet: number }
}

/** Live, needs attention, done, quiet. Stable within a group. */
export function groupRows(
  executions: PresenceExecution[],
  now: number
): GroupedRows {
  const grouped: GroupedRows = {
    live: [],
    attention: [],
    done: [],
    quiet: [],
    statuses: new Map(),
    counts: { live: 0, attention: 0, done: 0, quiet: 0 },
  }
  for (const execution of executions) {
    const s = rowStatus(execution, now)
    grouped.statuses.set(execution.id, s)
    const group = GROUP[s.kind]
    grouped[group].push(execution)
    grouped.counts[group] += 1
  }
  return grouped
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`

/** Truthful header in plain words; zero groups are left out. */
export function countsSummary(counts: GroupedRows['counts']): string {
  const parts = [
    counts.live ? `${plural(counts.live, 'agent')} running` : null,
    counts.attention ? `${counts.attention} need attention` : null,
    counts.done ? `${counts.done} done` : null,
  ].filter(Boolean)
  return parts.join(' · ')
}

/** Label for the collapsed quiet disclosure, e.g. "2 stopped early". */
export function quietDisclosureLabel(
  rows: PresenceExecution[],
  statuses: Map<string, RowStatus>
): string {
  const superseded = rows.filter(
    (row) => statuses.get(row.id)?.kind === 'superseded'
  ).length
  const stopped = rows.length - superseded
  if (superseded && !stopped) return plural(superseded, 'earlier attempt')
  if (stopped && !superseded) return `${stopped} stopped early`
  return `${rows.length} earlier or stopped`
}

/** Elapsed time that ticks honestly: "12s", "4m 05s", "1h 05m". */
export function formatElapsed(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  if (total < 60) return `${total}s`
  const minutes = Math.floor(total / 60)
  if (minutes < 60) return `${minutes}m ${String(total % 60).padStart(2, '0')}s`
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`
}

/** "No activity for 6 min" for a live row whose data has gone quiet. */
export function staleLabel(ageSeconds: number): string {
  return `No activity for ${Math.max(1, Math.floor(ageSeconds / 60))} min`
}
