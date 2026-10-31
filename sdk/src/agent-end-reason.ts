import { sanitizeActivityText } from './agent-activity.js'

/**
 * Why a worker ended. A category plus a short sanitized sentence is stored in
 * the Execution's `terminationReason` as `category` or `category: sentence`;
 * raw harness output is never stored.
 */
export const AGENT_END_REASONS = [
  'usage-limit',
  'auth',
  'permission-denied',
  'startup-timeout',
  'crashed',
  'timed-out',
  'canceled',
  'exited-without-report',
  'completed',
] as const
export type AgentEndReason = (typeof AGENT_END_REASONS)[number]

export type AgentEndReasonRecord = {
  reason: AgentEndReason
  detail: string | null
}

const DETAIL_MAX = 140

export function formatEndReason(
  reason: AgentEndReason,
  detail?: string | null
): string {
  const text = sanitizeActivityText(detail ?? '', DETAIL_MAX)
  return text ? `${reason}: ${text}` : reason
}

export function parseEndReason(
  text: string | null | undefined
): AgentEndReasonRecord | null {
  if (!text) return null
  const match = /^([a-z-]+)(?::\s*(.*))?$/s.exec(text.trim())
  const reason = AGENT_END_REASONS.find((item) => item === match?.[1])
  if (!reason) return null
  return { reason, detail: match?.[2]?.trim() || null }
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
  'permission-denied': {
    label: 'Stopped: permission denied',
    hint: 'The worker was refused access it needed. Grant access or adjust the brief, then retry.',
  },
  'startup-timeout': {
    label: 'Stopped: never connected',
    hint: 'The worker did not connect in time. Check the harness is installed and retry.',
  },
  crashed: {
    label: 'Crashed',
    hint: 'The worker process exited with an error. Retry the work.',
  },
  'timed-out': {
    label: 'Stopped: timed out',
    hint: 'The worker ran past its time limit. Retry with a narrower brief.',
  },
  canceled: {
    label: 'Canceled',
    hint: 'The worker was canceled before it finished.',
  },
  'exited-without-report': {
    label: 'Exited without a report',
    hint: 'The worker exited without filing a report. Check the changes, then retry if needed.',
  },
  completed: { label: 'Completed', hint: '' },
}
