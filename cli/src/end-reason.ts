import {
  formatEndReason,
  type AgentEndReason,
} from '@876/projects/agent-end-reason'
import { sanitizeActivityText } from '@876/projects/agent-activity'
import type { AgentSessionOutcome } from '@876/projects/contracts'

export type WorkerEnd = {
  outcome: AgentSessionOutcome
  reason: AgentEndReason | null
  detail: string | null
}

export type WorkerEndInput = {
  exitCode: number | null
  signal: string | null
  timedOut: boolean
  startupTimedOut: boolean
  /** Result of the worker's filed final report, if any. */
  reportResult: string | null
  /** Bounded tail of the worker's own stdout and stderr. */
  outputTail: string
}

/** Numeric codes only count next to HTTP or error wording, never bare. */
const httpCode = (code: number, phrase: string) =>
  `(?:\\b(?:http(?:/[\\d.]+)?|status(?: code)?|error(?: code)?)\\W{0,3}${code}\\b|\\b${code}\\s+${phrase})`
const USAGE_LIMIT = new RegExp(
  `usage limit|quota (?:reached|exceeded|exhausted)|reached (?:today's|your|the) (?:daily )?limit|requires more credits|insufficient credits|rate[- ]limit(?:ed| exceeded| reached)|hit (?:the |a |your )?(?:rate )?limit|limit reached|out of (?:credits|tokens)|too many requests|${httpCode(429, 'too many requests')}`,
  'i'
)
const AUTH = new RegExp(
  `unauthori[sz]ed|not logged in|log ?in required|please (?:log|sign) ?in|invalid api key|authentication (?:failed|required|error)|token (?:expired|invalid)|${httpCode(401, 'unauthori[sz]ed')}`,
  'i'
)
const PERMISSION = new RegExp(
  `permission denied|not permitted|access denied|forbidden|${httpCode(403, 'forbidden')}`,
  'i'
)
const STOP_SIGNALS = new Set(['SIGTERM', 'SIGINT', 'SIGHUP'])

const TERMINAL_EVENT =
  /^(?:error|result|task_complete|turn\.failed|turn\.completed|response\.failed)$/

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null
const errorText = (value: unknown): string | null =>
  value && typeof value === 'object'
    ? text((value as Record<string, unknown>).message)
    : text(value)

/**
 * The failure carried by one terminal event, or null when the event reports
 * success. Shapes: Codex `task_complete.error` (confirmed from the spec) and
 * `turn.failed`/`error` (from `codex exec --json`; NOT confirmed against a
 * live run), Antigravity `result` with `status: "error"`, Claude stream-json
 * `result` with `is_error` (unconfirmed). Anything else is not terminal.
 */
function terminalFailure(event: Record<string, unknown>): string | null {
  const inner =
    event.msg && typeof event.msg === 'object'
      ? (event.msg as Record<string, unknown>)
      : event
  const type = String(inner.type ?? event.type ?? '')
  if (type === 'task_complete') return errorText(inner.error)
  if (type === 'turn.failed' || type === 'response.failed')
    return errorText(inner.error) ?? text(inner.message)
  if (type === 'error') return text(inner.message) ?? errorText(inner.error)
  if (type === 'result')
    return event.status === 'error' ||
      inner.status === 'error' ||
      inner.is_error === true
      ? (errorText(inner.error) ?? text(inner.result) ?? text(inner.message))
      : null
  return null
}

/**
 * The terminal failure message, or null. Only the last terminal event counts,
 * so a failing tool call or a retried transient error earlier in the tail
 * cannot classify the run. Output with no JSON events at all (Codex runs as
 * plain `codex exec`, as does `claude -p`) falls back to the last few lines,
 * and only when the process itself failed.
 */
export function terminalFailureMessage(
  outputTail: string,
  processFailed: boolean
): string | null {
  const lines = outputTail.split(/\r?\n/).filter((line) => line.trim())
  let sawEvent = false
  let last: Record<string, unknown> | null = null
  for (const line of lines) {
    if (!line.startsWith('{')) continue
    let event: unknown
    try {
      event = JSON.parse(line)
    } catch {
      continue
    }
    if (!event || typeof event !== 'object') continue
    sawEvent = true
    const record = event as Record<string, unknown>
    const inner =
      record.msg && typeof record.msg === 'object'
        ? (record.msg as Record<string, unknown>)
        : record
    if (TERMINAL_EVENT.test(String(inner.type ?? record.type ?? '')))
      last = record
  }
  if (last) return terminalFailure(last)
  if (sawEvent || !processFailed) return null
  const plain = lines.slice(-5).filter((line) => !line.startsWith('{'))
  return plain.length ? plain.join(' ') : null
}

export function classifyWorkerEnd(input: WorkerEndInput): WorkerEnd {
  // A filed final completed report is the worker's own word: exit code and
  // teardown signals do not overrule it.
  if (input.reportResult === 'completed')
    return { outcome: 'completed', reason: 'completed', detail: null }
  if (input.startupTimedOut)
    return {
      outcome: 'failed',
      reason: 'startup-timeout',
      detail: 'The worker did not connect before the startup timeout.',
    }
  if (input.timedOut)
    return {
      outcome: 'failed',
      reason: 'timed-out',
      detail: 'The worker ran past its time limit.',
    }
  // A clean exit with a partial or failed report is what the worker said it
  // was; output text must not reclassify it.
  if (input.exitCode === 0 && input.reportResult === 'partial')
    return { outcome: 'handed_off', reason: null, detail: null }
  if (input.exitCode === 0 && input.reportResult === 'failed')
    return { outcome: 'failed', reason: null, detail: null }
  const message = terminalFailureMessage(
    input.outputTail,
    input.exitCode !== 0 || input.signal !== null
  )
  if (message)
    for (const [reason, pattern] of [
      ['usage-limit', USAGE_LIMIT],
      ['auth', AUTH],
      ['permission-denied', PERMISSION],
    ] as const)
      if (pattern.test(message))
        return {
          outcome: 'failed',
          reason,
          detail: sanitizeActivityText(message, 140),
        }
  if (input.signal)
    return STOP_SIGNALS.has(input.signal)
      ? { outcome: 'cancelled', reason: 'canceled', detail: null }
      : {
          outcome: 'failed',
          reason: 'crashed',
          detail: `Ended by ${input.signal}.`,
        }
  if (input.exitCode !== 0)
    return {
      outcome: 'failed',
      reason: 'crashed',
      detail:
        input.exitCode === null
          ? 'The worker process failed to start.'
          : message
            ? sanitizeActivityText(message, 140)
            : `Exited with code ${input.exitCode}.`,
    }
  // Exit 0, no report: it ended cleanly, so do not stamp it failed.
  return {
    outcome: 'completed',
    reason: 'exited-without-report',
    detail: 'The worker exited without filing a report.',
  }
}

export const terminationText = (end: WorkerEnd): string | null =>
  end.reason ? formatEndReason(end.reason, end.detail) : null
