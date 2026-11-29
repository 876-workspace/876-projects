import { formatCompactRelativeTime } from '@/features/agents/polling/relative-time'
import type { PresenceExecution } from './types'

/**
 * The live view display standard (PROJ-214). A worker row's face carries at
 * most: a short name, model · harness · effort, one status word, one reason
 * from a fixed vocabulary (Stopped or Waiting only) and one time. Everything
 * else (provenance, telemetry, tokens, files, raw end text, Brief and runtime
 * lines, report wording) lives in Details.
 */
export const FACE_STATUSES = [
  'Queued',
  'Working',
  'Waiting on you',
  'Done',
  'Stopped',
] as const
export type FaceStatus = (typeof FACE_STATUSES)[number]

/** The only reasons a row may show. Never raw harness or provider text. */
export const FACE_REASONS = [
  'out of quota',
  'crashed',
  'oom-killed',
  'cancelled',
  'lost',
  'never started',
  'taken over',
] as const
export type FaceReason = (typeof FACE_REASONS)[number]

/**
 * What the daemon records beside the raw end text, in the runtime binding's
 * metadata as `endFace`. Older rows have none and fall back to the stored
 * end reason.
 */
export type StoredEndFace = { reason: FaceReason; resetsAt: number | null }

export function storedEndFace(
  execution: Pick<PresenceExecution, 'runtime'>
): StoredEndFace | null {
  const value = execution.runtime?.metadata?.endFace
  if (!value || typeof value !== 'object') return null
  const { reason, resetsAt } = value as Record<string, unknown>
  const known = FACE_REASONS.find((item) => item === reason)
  if (!known) return null
  return {
    reason: known,
    resetsAt:
      typeof resetsAt === 'number' && Number.isFinite(resetsAt)
        ? resetsAt
        : null,
  }
}

const CLOCK = /\b(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?(?![a-z])/i

/**
 * "9:15 PM" from a provider's limit text ("try again at 9:15 PM"). Only a
 * clock time is ever lifted out of raw text; nothing else reaches the face.
 */
export function clockFromText(text: string | null | undefined): string | null {
  const match = CLOCK.exec(text ?? '')
  if (!match) return null
  const hour = Number(match[1])
  if (hour < 1 || hour > 12) return null
  return `${hour}:${match[2] ?? '00'} ${match[3]!.toUpperCase()}M`
}

/** "9:15 PM" in the viewer's time zone (or the one given, for tests). */
export function formatClock(unixSeconds: number, timeZone?: string): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(unixSeconds * 1000))
}

/**
 * When an out-of-quota worker's limit resets, as a clock time, or null.
 * Order: the daemon's recorded reset, a known route reset, a clock time in
 * the stored end text. A reset already in the past is not shown.
 */
export function quotaResetLabel(
  execution: Pick<PresenceExecution, 'runtime' | 'endReason'>,
  now: number,
  options: { routeResetAt?: number | null; timeZone?: string } = {}
): string | null {
  const at = storedEndFace(execution)?.resetsAt ?? options.routeResetAt ?? null
  if (at != null) return at > now ? formatClock(at, options.timeZone) : null
  return clockFromText(execution.endReason?.detail)
}

/** "12s", "21m", "3h 5m", "2d 4h": never "0 min". */
export function shortDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  if (total < 60) return `${total}s`
  const minutes = Math.floor(total / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`
  return hours % 24
    ? `${Math.floor(hours / 24)}d ${hours % 24}h`
    : `${Math.floor(hours / 24)}d`
}

/** The single time on a row: "running for 4m", "queued for 30s" or "ended 21m ago". */
export function faceTime(
  execution: Pick<PresenceExecution, 'startedAt' | 'finishedAt' | 'lastActivityAt'>,
  status: FaceStatus,
  now: number
): string {
  if (status === 'Done' || status === 'Stopped')
    return `ended ${formatCompactRelativeTime(
      execution.finishedAt ?? execution.lastActivityAt,
      now
    )}`
  const verb = status === 'Queued' ? 'queued for' : 'running for'
  return `${verb} ${shortDuration(now - execution.startedAt)}`
}

/** "Stopped: out of quota (resets 9:15 PM)". */
export function faceStatusText(
  status: FaceStatus,
  reason: FaceReason | null,
  resetsAt: string | null = null
): string {
  if (!reason || (status !== 'Stopped' && status !== 'Waiting on you'))
    return status
  const reset = reason === 'out of quota' && resetsAt ? ` (resets ${resetsAt})` : ''
  return `${status}: ${reason}${reset}`
}

const PHASE_PREFIX =
  /^(?:(?:phase|step|part|stage|chunk)\s+[\w.-]+|p\d+[a-z]?|\d+[a-z]?)\s*[:.)\-–—]\s*/i
const VERB_KEY_PREFIX = /^[A-Z][a-z]+\s+[A-Z][A-Z0-9]+-\d+\s*[:\-–—]\s*/
const KEY_PREFIX = /^[A-Z][A-Z0-9]+-\d+\s*[:\-–—]\s*/
const NAME_MAX = 60

/**
 * A row's name, short: the Brief or Issue title without a phase number or
 * "Implement KEY-1:" prefix, cut to its first sentence and about 60 characters.
 */
export function shortName(title: string): string {
  const original = title.replace(/\s+/g, ' ').trim()
  let name = original
  for (let previous = ''; previous !== name; ) {
    previous = name
    name = name
      .replace(PHASE_PREFIX, '')
      .replace(VERB_KEY_PREFIX, '')
      .replace(KEY_PREFIX, '')
      .trim()
  }
  if (!name) return original
  const stripped = !original.startsWith(name)
  name = name.split(/(?<=[a-z0-9)])[.!?]\s+(?=[A-Z])/)[0]!.replace(/[.\s]+$/, '')
  if (name.length > NAME_MAX) {
    const cut = name.slice(0, NAME_MAX + 1)
    const space = cut.lastIndexOf(' ')
    name = `${(space > NAME_MAX * 0.6 ? cut.slice(0, space) : cut.slice(0, NAME_MAX)).replace(/[\s,;:.\-–—]+$/, '')}…`
  }
  // Sentence-case only a name whose prefix was stripped.
  return stripped
    ? name.charAt(0).toUpperCase() + name.slice(1)
    : name
}

/** Model · harness · effort, on one line. */
export function identityLine(
  execution: Pick<
    PresenceExecution,
    'modelName' | 'harnessName' | 'reasoning' | 'queued'
  >,
  unknownHarness: string
): string {
  return [
    execution.modelName,
    execution.queued && execution.harnessName === unknownHarness
      ? null
      : execution.harnessName,
    execution.reasoning,
  ]
    .filter(Boolean)
    .join(' · ')
}
