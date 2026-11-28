import {
  END_REASON_COPY,
  type AgentEndReason,
  type StoredEndReason,
} from '@876/projects/agent-end-reason'
import type { PresenceExecution } from './types'

export type RowStatusKind =
  | 'queued'
  | 'working'
  | 'attention'
  | 'done'
  | 'done-no-report'
  | 'quiet'
  | 'superseded'

/** The only five words a worker row shows as its badge. */
export type RowBadge =
  'Queued' | 'Working' | 'Completed' | 'Stopped' | 'Taken over'

export type RowStatus = {
  kind: RowStatusKind
  /** One of five badges; always shown as text, never colour alone. */
  label: RowBadge
  tone: 'live' | 'bad' | 'good' | 'muted'
  /** Why a stopped or taken-over row ended: one short line, shown on expand. */
  reason: string | null
  /** What to do next, for stopped rows. Never raw logs. */
  hint: string | null
  /** A live row whose data has gone quiet. */
  stale: boolean
  /** Ended with nothing recorded: no card, one line in the quiet disclosure. */
  launchFailed: boolean
  /** No usable name: never rendered as a card or titled "Untitled work". */
  untitled: boolean
}

/** Under this a stopped worker with nothing to show did no real work. */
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
/** Reasons that mean the worker never got going. */
const LAUNCH_REASONS: readonly AgentEndReason[] = [
  'usage-limit',
  'auth',
  'permission-denied',
  'startup-timeout',
]

export const isUntitledName = (title: string | null | undefined) =>
  !(title ?? '').trim() || /^(untitled work|untitled)$/i.test(title!.trim())

export function didRealWork(execution: PresenceExecution, now: number) {
  const end = execution.finishedAt ?? now
  const durationWork =
    !isUntitledName(execution.title) &&
    end - execution.startedAt >= QUIET_MAX_SECONDS
  return (
    Boolean(execution.report) ||
    durationWork ||
    execution.taskCounts.completed > 0 ||
    (execution.changedPathCount ?? 0) > 0
  )
}

/** Ended with no report, tasks or changed paths, and never got going. */
function isLaunchFailure(
  execution: PresenceExecution,
  reason: StoredEndReason | null,
  now: number
) {
  if (execution.outcome === 'completed' || execution.report) return false
  if (
    execution.taskCounts.total > 0 ||
    execution.todos.length > 0 ||
    (execution.changedPathCount ?? 0) > 0
  )
    return false
  const end = execution.finishedAt ?? now
  return (
    end - execution.startedAt < QUIET_MAX_SECONDS ||
    LAUNCH_REASONS.some((item) => item === reason)
  )
}

/** "Stopped: usage limit reached" becomes "Usage limit reached." */
function reasonLine(label: string): string {
  const text = label.replace(/^Stopped:\s*/i, '').replace(/\.$/, '')
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`
}

const status = (
  kind: RowStatusKind,
  label: RowBadge,
  tone: RowStatus['tone'],
  extra: Partial<RowStatus> = {}
): RowStatus => ({
  kind,
  label,
  tone,
  reason: null,
  hint: null,
  stale: false,
  launchFailed: false,
  untitled: false,
  ...extra,
})

/**
 * One status per row, from existing fields so old rows with no recorded
 * reason still read sensibly. The badge is one of four words; the specific
 * reason is a separate short line.
 */
export function rowStatus(
  execution: PresenceExecution,
  now: number
): RowStatus {
  const result = endedStatus(execution, now)
  const untitled = isUntitledName(execution.title)
  // A live or queued worker always keeps its card, named by the adapter's
  // fallback. Only an ended row with no usable name drops into the quiet
  // disclosure.
  if (!untitled || result.kind === 'working' || result.kind === 'queued')
    return result
  return { ...result, kind: 'quiet', untitled }
}

function endedStatus(execution: PresenceExecution, now: number): RowStatus {
  if (execution.queued && execution.state !== 'ended')
    return status('queued', 'Queued', 'muted')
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
    return status('superseded', 'Taken over', 'muted', {
      reason: 'A later attempt took this work over.',
    })
  if (outcome === 'completed') {
    if (report?.status === 'final') return status('done', 'Completed', 'good')
    return work
      ? status('done-no-report', 'Completed', 'good')
      : status('quiet', 'Completed', 'muted')
  }
  if (outcome === 'handed_off')
    return status('done', 'Taken over', 'muted', {
      reason: 'Handed off to another worker.',
    })
  const launchFailed = isLaunchFailure(execution, reason, now)
  const stopped = (
    kind: RowStatusKind,
    why: string,
    hint: string | null,
    tone: RowStatus['tone'] = 'muted'
  ) => status(kind, 'Stopped', tone, { reason: why, hint, launchFailed })
  if (reason === 'auto-ended')
    return stopped(
      'quiet',
      'Discontinued after going quiet.',
      'Start it again if the work is still needed.'
    )
  if (attentionReason(reason)) {
    const copy = END_REASON_COPY[reason]
    return stopped(
      launchFailed ? 'quiet' : 'attention',
      reasonLine(copy.label),
      copy.hint,
      launchFailed ? 'muted' : 'bad'
    )
  }
  if (outcome === 'cancelled' || reason === 'canceled')
    return stopped(
      'quiet',
      'Canceled before it finished.',
      'Start it again if the work is still needed.'
    )
  if (!work)
    return stopped(
      'quiet',
      'Ended before doing any work.',
      'Start it again if the work is still needed.'
    )
  if (report && report.status === 'final')
    return status('done', 'Completed', 'good')
  if (outcome === 'failed')
    return stopped(
      'attention',
      'Ended with an error.',
      'Retry the work or open the session.',
      'bad'
    )
  // Ended with real work, no outcome and no report.
  return stopped(
    'done-no-report',
    'Ended without a final report.',
    'Open the session to see what it did.'
  )
}

export type RowGroup = 'live' | 'queued' | 'attention' | 'done' | 'quiet'

const GROUP: Record<RowStatusKind, RowGroup> = {
  queued: 'queued',
  working: 'live',
  attention: 'attention',
  done: 'done',
  'done-no-report': 'done',
  quiet: 'quiet',
  superseded: 'quiet',
}

export type GroupedRows = {
  live: PresenceExecution[]
  queued: PresenceExecution[]
  attention: PresenceExecution[]
  done: PresenceExecution[]
  quiet: PresenceExecution[]
  statuses: Map<string, RowStatus>
  counts: {
    live: number
    queued: number
    attention: number
    done: number
    quiet: number
  }
}

/** Live, queued, needs attention, done, quiet. Stable within a group. */
export function groupRows(
  executions: PresenceExecution[],
  now: number
): GroupedRows {
  const grouped: GroupedRows = {
    live: [],
    queued: [],
    attention: [],
    done: [],
    quiet: [],
    statuses: new Map(),
    counts: { live: 0, queued: 0, attention: 0, done: 0, quiet: 0 },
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

/** Truthful header in plain words, e.g. "3 running · 1 done"; zero groups are left out. */
export function countsSummary(counts: GroupedRows['counts']): string {
  const parts = [
    counts.live ? `${counts.live} running` : null,
    counts.queued ? `${counts.queued} queued` : null,
    counts.attention ? `${counts.attention} need attention` : null,
    counts.done ? `${counts.done} done` : null,
  ].filter(Boolean)
  return parts.join(' · ')
}

/**
 * Label for the collapsed quiet disclosure, e.g. "2 launches failed".
 * Failed launches, replaced attempts and other quiet rows are counted apart.
 */
export function quietDisclosureLabel(
  rows: PresenceExecution[],
  statuses: Map<string, RowStatus>
): string {
  let failed = 0
  let replaced = 0
  let other = 0
  for (const row of rows) {
    const s = statuses.get(row.id)
    if (s?.launchFailed || s?.untitled) failed += 1
    else if (s?.kind === 'superseded') replaced += 1
    else other += 1
  }
  return [
    failed ? plural(failed, 'launch', 'launches') + ' failed' : null,
    replaced ? plural(replaced, 'earlier attempt') : null,
    other ? plural(other, 'earlier agent') : null,
  ]
    .filter(Boolean)
    .join(' · ')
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
