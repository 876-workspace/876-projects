import {
  sanitizeActivityText,
  sanitizeHarnessRefusal,
} from './agent-activity.js'

/**
 * Why a worker ended. A category plus a short sanitized sentence is stored in
 * the Execution's `terminationReason` as `category` or `category: sentence`;
 * raw harness output is never stored.
 */
export const AGENT_END_REASONS = [
  'usage-limit',
  'auth',
  // A launch whose tool was signed out on its machine when it started.
  'account-signed-out',
  'permission-denied',
  'startup-timeout',
  'command-not-accepted',
  'startup-failed',
  'crashed',
  'timed-out',
  'max-runtime',
  'lost',
  'oom',
  'canceled',
  'exited-without-report',
  'no-work',
  'completed',
] as const
export type AgentEndReason = (typeof AGENT_END_REASONS)[number]

/** How the daemon classifies the end of a process it supervised. */
export const END_CLASSES = [
  'ok',
  'crash',
  'auth',
  'killed',
  'quota',
  'oom',
] as const
export type EndClass = (typeof END_CLASSES)[number]

/**
 * Why a worker never started, recorded by the daemon beside a "never
 * started" end face and shown in the live view's launch failure row.
 */
export const LAUNCH_CAUSES = [
  'model',
  'auth',
  'startup-timeout',
  'no-work',
  'startup-failed',
] as const
export type LaunchCause = (typeof LAUNCH_CAUSES)[number]

/**
 * Reasons only the server writes (stale-session and closed-Issue reconcile).
 * Workers cannot send these, so a worker-written summary cannot pose as one.
 */
export const SERVER_END_REASONS = ['auto-ended'] as const
export const STORED_END_REASONS = [
  ...AGENT_END_REASONS,
  ...SERVER_END_REASONS,
] as const
export type StoredEndReason = (typeof STORED_END_REASONS)[number]

export type AgentEndReasonRecord = {
  reason: StoredEndReason
  detail: string | null
}

const DETAIL_MAX = 140

export function formatEndReason(
  reason: StoredEndReason,
  detail?: string | null
): string {
  const text =
    reason === 'usage-limit' ||
    reason === 'auth' ||
    reason === 'account-signed-out'
      ? sanitizeHarnessRefusal(detail ?? '')
      : sanitizeActivityText(detail ?? '', DETAIL_MAX)
  return text ? `${reason}: ${text}` : reason
}

export function parseEndReason(
  text: string | null | undefined
): AgentEndReasonRecord | null {
  if (!text) return null
  const match = /^([a-z-]+)(?::\s*(.*))?$/s.exec(text.trim())
  const reason = STORED_END_REASONS.find((item) => item === match?.[1])
  if (!reason) return null
  // Rows written before the server sanitized this field may hold anything.
  return {
    reason,
    detail:
      reason === 'usage-limit' ||
    reason === 'auth' ||
    reason === 'account-signed-out'
        ? sanitizeHarnessRefusal(match?.[2] ?? '') || null
        : sanitizeActivityText(match?.[2], DETAIL_MAX),
  }
}

/**
 * Canonical, bounded form of a stored termination reason. A recognised
 * category keeps its category and a sanitized short sentence; any other text
 * is sanitized and capped.
 */
export function sanitizeTerminationReason(
  text: string | null | undefined,
  max = 300
): string | null {
  if (!text) return null
  const parsed = parseEndReason(text)
  if (parsed)
    return formatEndReason(
      // A caller-supplied reason can never claim to be a server one.
      parsed.reason === 'auto-ended' ? 'canceled' : parsed.reason,
      parsed.detail
    )
  return sanitizeActivityText(text, max)
}

/** Plain-language label and the next step, for the live view. */
export const END_REASON_COPY: Record<
  AgentEndReason,
  { label: string; hint: string }
> = {
  'usage-limit': {
    label: 'Stopped: usage limit reached',
    hint: 'The harness hit its usage limit. Resume or retry once the limit resets.',
  },
  auth: {
    label: 'Stopped: sign-in required',
    hint: 'The harness could not authenticate. Sign in again, then retry.',
  },
  'account-signed-out': {
    label: 'Did not start: account signed out',
    hint: 'The tool was signed out on its machine. Sign in there, then launch again.',
  },
  'permission-denied': {
    label: 'Stopped: permission denied',
    hint: 'The worker was refused access it needed. Grant access or adjust the brief, then retry.',
  },
  'startup-timeout': {
    label: 'Stopped: never connected',
    hint: 'The worker did not connect in time. Check the harness is installed and retry.',
  },
  'command-not-accepted': {
    label: 'Never started: launch not accepted',
    hint: "The machine's daemon did not accept the launch command in time. Check that its daemon is running and can reach Projects, then retry.",
  },
  'startup-failed': {
    label: 'Never started',
    hint: 'The worker failed before it started. The detail says what refused it; fix that, then retry.',
  },
  crashed: {
    label: 'Crashed',
    hint: 'The worker process exited with an error. Retry the work.',
  },
  'timed-out': {
    label: 'Stopped: timed out',
    hint: 'The worker ran past its time limit. Retry with a narrower brief.',
  },
  'max-runtime': {
    label: 'Stopped: max runtime reached',
    hint: 'The worker hit its configured runtime cap. Retry with a narrower brief or a longer cap.',
  },
  lost: {
    label: 'Stopped: process lost',
    hint: 'No process heartbeat was received for 10 minutes. Inspect the working tree, then re-delegate if needed.',
  },
  oom: {
    label: 'Stopped: out of memory',
    hint: 'The kernel killed the worker because the machine ran out of memory. Retry when the machine has capacity.',
  },
  canceled: {
    label: 'Canceled',
    hint: 'The worker was canceled before it finished.',
  },
  'exited-without-report': {
    label: 'Exited without a report',
    hint: 'The worker exited without filing a report. Check the changes, then retry if needed.',
  },
  'no-work': {
    label: 'Stopped: did no work',
    hint: 'The worker exited without connecting to 876, changing files or filing a report. Check the harness output, then retry.',
  },
  completed: { label: 'Completed', hint: '' },
}
