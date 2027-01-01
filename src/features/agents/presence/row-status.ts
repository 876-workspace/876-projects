import {
  END_REASON_COPY,
  type AgentEndReason,
  type EndClass,
  type StoredEndReason,
} from '@876/projects/agent-end-reason'
import {
  storedEndFace,
  stuckToolLabel,
  type FaceReason,
  type FaceStatus,
  type LaunchCause,
} from './row-face'
import type { PresenceExecution } from './types'

export type RowStatusKind =
  | 'queued'
  | 'working'
  | 'attention'
  | 'done'
  | 'done-no-report'
  | 'quiet'
  | 'superseded'

export type RowBadge = FaceStatus

export type RowStatus = {
  kind: RowStatusKind
  /** Always shown as text, never colour alone. */
  label: RowBadge
  tone: 'live' | 'bad' | 'good' | 'muted'
  /** The one face reason, from the fixed vocabulary; only Stopped or Waiting. */
  face: FaceReason | null
  stuckTool?: string
  /** Why a stopped row ended: one plain sentence, shown in Details. */
  reason: string | null
  /** What to do next, for stopped rows. Never raw logs. */
  hint: string | null
  /** A live row whose data has gone quiet. */
  stale: boolean
  /** Never got going: no card, one line in the launch failure row. */
  launchFailed: boolean
  /** Why a launch failed, in plain words ("model not available"); null otherwise. */
  launchCause?: string | null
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

/**
 * Ended with no report, tasks or changed paths, and never got going. The
 * daemon's "never started" face settles it whatever the elapsed time or
 * seeded todos: it read the exit itself. The daemon also records a model
 * error or an empty run that came partway through, so a worker that moved a
 * todo on is not a launch failure.
 */
function isLaunchFailure(
  execution: PresenceExecution,
  reason: StoredEndReason | null,
  now: number
) {
  if (execution.outcome === 'completed' || execution.report) return false
  const end = execution.finishedAt ?? now
  const early = end - execution.startedAt < QUIET_MAX_SECONDS
  const untouched =
    execution.taskCounts.completed === 0 &&
    execution.taskCounts.inProgress === 0 &&
    execution.todos.every((todo) => todo.status === 'pending')
  if (
    storedEndFace(execution)?.reason === 'never started' &&
    (execution.changedPathCount ?? 0) === 0 &&
    (early || untouched)
  )
    return true
  if (
    execution.taskCounts.total > 0 ||
    execution.todos.length > 0 ||
    (execution.changedPathCount ?? 0) > 0
  )
    return false
  return early || LAUNCH_REASONS.some((item) => item === reason)
}

const CAUSE_WORDS: Record<LaunchCause, string> = {
  model: 'model not available',
  auth: 'sign-in required',
  'startup-timeout': 'never connected',
  'no-work': 'did no work',
  'startup-failed': 'could not start',
}

/**
 * Why a launch failed, in the few plain words the launch failure row groups
 * by. The daemon's recorded cause wins; older rows fall back to the stored
 * end reason, then to "never started".
 */
export function launchFailureCause(
  execution: PresenceExecution,
  reason: StoredEndReason | null
): string {
  const cause = storedEndFace(execution)?.cause
  if (cause) return CAUSE_WORDS[cause]
  switch (reason) {
    case 'usage-limit':
      return 'out of quota'
    case 'auth':
      return CAUSE_WORDS.auth
    case 'permission-denied':
      return 'permission denied'
    case 'startup-timeout':
      return CAUSE_WORDS['startup-timeout']
    default:
      return 'never started'
  }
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
  face: null,
  reason: null,
  hint: null,
  stale: false,
  launchFailed: false,
  launchCause: null,
  untitled: false,
  ...extra,
})

/**
 * One status per row, from existing fields so old rows with no recorded
 * reason still read sensibly.
 */
export function rowStatus(
  execution: PresenceExecution,
  now: number
): RowStatus {
  const result = withStoredFace(execution, endedStatus(execution, now))
  const untitled = isUntitledName(execution.title)
  // A live or queued worker always keeps its card, named by the adapter's
  // fallback. Only an ended row with no usable name drops into the quiet
  // disclosure.
  if (!untitled || result.kind === 'working' || result.kind === 'queued')
    return result
  return { ...result, kind: 'quiet', untitled }
}

/**
 * The daemon's classified end reason wins on the face of a stopped row: it
 * read the exit itself, and it never carries raw provider text. A row taken
 * over keeps "taken over"; rows with no recorded face keep the derived one.
 */
function withStoredFace(
  execution: PresenceExecution,
  result: RowStatus
): RowStatus {
  if (
    execution.state !== 'ended' ||
    result.label !== 'Stopped' ||
    result.face === 'taken over'
  )
    return result
  const stored = storedEndFace(execution)
  return stored ? { ...result, face: stored.reason } : result
}

function endedStatus(execution: PresenceExecution, now: number): RowStatus {
  if (execution.queued && execution.state !== 'ended')
    return status('queued', 'Queued', 'muted')
  if (execution.state !== 'ended') {
    if (!execution.live) return status('attention', 'Inactive', 'muted')
    const stuckTool = stuckToolLabel(execution, now)
    if (stuckTool) return status('working', 'Stuck', 'bad', { stuckTool })
    const stale =
      now - (execution.activity?.at ?? execution.lastActivityAt) >
      STALE_AFTER_SECONDS
    const waiting = execution.runtimeSummary?.waiting?.reason
    if (
      waiting === 'quota' ||
      waiting === 'approval' ||
      waiting === 'input' ||
      execution.stage === 'waiting'
    )
      return status('working', 'Waiting on you', 'bad', {
        stale,
        face: waiting === 'quota' ? 'out of quota' : null,
      })
    return status('working', 'Working', 'live', { stale })
  }
  const { outcome, endReason } = execution
  const reason =
    endReason?.reason ??
    endReasonOfClass(execution.runtimeSummary?.endClass) ??
    null
  const attentionReason = (value: typeof reason): value is AgentEndReason =>
    ATTENTION_REASONS.some((item) => item === value)
  const work = didRealWork(execution, now)
  const report = execution.report
  if (execution.supersededBy && outcome !== 'completed')
    return status('superseded', 'Stopped', 'muted', {
      face: 'taken over',
      reason: 'A later attempt took this work over.',
    })
  if (outcome === 'completed') {
    if (report?.status === 'final') return status('done', 'Done', 'good')
    return work
      ? status('done-no-report', 'Done', 'good')
      : status('quiet', 'Done', 'muted')
  }
  if (outcome === 'handed_off')
    return status('done', 'Stopped', 'muted', {
      face: 'taken over',
      reason: 'Handed off to another worker.',
    })
  if (reason === 'taken-over')
    return status('superseded', 'Stopped', 'muted', {
      face: 'taken over',
      reason: 'Another session took this work over.',
    })
  const launchFailed = isLaunchFailure(execution, reason, now)
  const stopped = (
    kind: RowStatusKind,
    face: FaceReason | null,
    why: string,
    hint: string | null,
    tone: RowStatus['tone'] = 'muted'
  ) =>
    status(kind, 'Stopped', tone, {
      face,
      reason: why,
      hint,
      launchFailed,
      launchCause: launchFailed ? launchFailureCause(execution, reason) : null,
    })
  if (reason === 'auto-ended')
    return stopped(
      'quiet',
      'lost',
      'Discontinued after going quiet.',
      'Start it again if the work is still needed.'
    )
  // Work that failed and was killed needs a person; it is not a plain cancel.
  if (
    attentionReason(reason) ||
    (reason === 'canceled' && outcome === 'failed')
  ) {
    const copy = END_REASON_COPY[reason]
    const cause = launchFailed ? launchFailureCause(execution, reason) : null
    return stopped(
      launchFailed ? 'quiet' : 'attention',
      faceReasonOf(reason, launchFailed),
      cause && cause !== 'never started' && reason === 'crashed'
        ? reasonLine(`Never started: ${cause}`)
        : reasonLine(copy.label),
      copy.hint,
      launchFailed ? 'muted' : 'bad'
    )
  }
  if (outcome === 'canceled' || reason === 'canceled')
    return stopped(
      'quiet',
      'cancelled',
      'Canceled before it finished.',
      'Start it again if the work is still needed.'
    )
  if (!work || launchFailed) {
    const cause = launchFailed ? launchFailureCause(execution, reason) : null
    return stopped(
      'quiet',
      reason === 'lost' ? 'lost' : 'never started',
      reason === 'lost'
        ? reasonLine(END_REASON_COPY.lost.label)
        : cause && cause !== 'never started'
          ? reasonLine(`Never started: ${cause}`)
          : 'Ended before doing any work.',
      'Start it again if the work is still needed.'
    )
  }
  // A report on failed work says what happened, not that the work is done.
  if (report?.status === 'final' && outcome !== 'failed')
    return status('done', 'Done', 'good')
  if (reason === 'lost')
    return stopped(
      'attention',
      'lost',
      reasonLine(END_REASON_COPY.lost.label),
      END_REASON_COPY.lost.hint,
      'bad'
    )
  if (outcome === 'failed')
    return stopped(
      'attention',
      reason ? faceReasonOf(reason, false) : 'crashed',
      reason && reason !== 'completed' && reason !== 'auto-ended'
        ? reasonLine(
            (END_REASON_COPY as Record<string, { label: string }>)[reason]
              ?.label ?? 'Ended with an error.'
          )
        : 'Ended with an error.',
      'Retry the work or open the session.',
      'bad'
    )
  // Ended with real work, no outcome and no report.
  return stopped(
    'done-no-report',
    null,
    'Ended without a final report.',
    'Open the session to see what it did.'
  )
}

/**
 * The daemon's end class for a row that has no stored end reason, so an
 * out-of-quota or out-of-memory end still reads as one. A clean end adds none.
 */
function endReasonOfClass(
  endClass: EndClass | null | undefined
): AgentEndReason | null {
  switch (endClass) {
    case 'quota':
      return 'usage-limit'
    case 'auth':
      return 'auth'
    case 'oom':
      return 'oom'
    case 'killed':
      return 'canceled'
    case 'crash':
      return 'crashed'
    default:
      return null
  }
}

/**
 * Every stored end reason folded into the fixed face vocabulary. Refusals at
 * launch (sign-in, never connected) read as never started; a supervisor's
 * time limit reads as cancelled; an out-of-memory kill as oom-killed; any
 * other failure as crashed.
 */
export function faceReasonOf(
  reason: StoredEndReason,
  launchFailed: boolean
): FaceReason | null {
  switch (reason) {
    case 'usage-limit':
      return 'out of quota'
    case 'lost':
    case 'auto-ended':
      return 'lost'
    case 'canceled':
    case 'timed-out':
    case 'max-runtime':
      return 'cancelled'
    case 'auth':
    case 'startup-timeout':
    case 'no-work':
      return 'never started'
    case 'oom':
      return launchFailed ? 'never started' : 'oom-killed'
    case 'completed':
      return null
    default:
      return launchFailed ? 'never started' : 'crashed'
  }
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

/** Stopped without a report is not done, whatever its kind: a person looks. */
const groupOf = (s: RowStatus): RowGroup =>
  s.kind === 'done-no-report' && s.label === 'Stopped'
    ? 'attention'
    : GROUP[s.kind]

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

/** Live, queued, needs attention, done, quiet. Live, queued and attention rows are ordered by start time. */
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
    const group = groupOf(s)
    grouped[group].push(execution)
    grouped.counts[group] += 1
  }
  // The server returns rows by last activity, so a worker that just reported
  // would jump to the top. Order by start instead: oldest first, ties by id.
  for (const group of ['live', 'queued', 'attention'] as const)
    grouped[group].sort(byStart)
  return grouped
}

function byStart(a: PresenceExecution, b: PresenceExecution) {
  const left = Number.isFinite(a.startedAt) ? a.startedAt : null
  const right = Number.isFinite(b.startedAt) ? b.startedAt : null
  if (left !== right) {
    if (left === null) return 1
    if (right === null) return -1
    if (left !== right) return left - right
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`

/** Truthful header in plain words, e.g. "3 running · 1 done"; zero groups are left out. */
export function countsSummary(
  counts: GroupedRows['counts'] & { stopped?: number }
): string {
  const parts = [
    counts.live ? `${counts.live} running` : null,
    counts.queued ? `${counts.queued} queued` : null,
    counts.attention ? `${counts.attention} need attention` : null,
    counts.done ? `${counts.done} done` : null,
    counts.stopped ? `${counts.stopped} stopped` : null,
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

/** The one line for rows out of view: "18 finished · 2 earlier attempts". */
export function foldedLabel(
  finished: number,
  earlier: PresenceExecution[],
  statuses: Map<string, RowStatus>
): string {
  return [
    finished ? `${finished} finished` : null,
    quietDisclosureLabel(earlier, statuses),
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
