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

const USAGE_LIMIT =
  /usage limit|quota (?:reached|exceeded|exhausted)|rate[- ]limit|hit your limit|limit reached|out of (?:credits|tokens)|too many requests|\b429\b/i
const AUTH =
  /unauthori[sz]ed|not logged in|log ?in required|please (?:log|sign) ?in|invalid api key|authentication (?:failed|required|error)|token (?:expired|invalid)|\b401\b/i
const PERMISSION =
  /permission denied|not permitted|forbidden|access denied|\bEACCES\b|\b403\b/i
const STOP_SIGNALS = new Set(['SIGTERM', 'SIGINT', 'SIGHUP'])

/**
 * Failure messages the harnesses really emit, read from the JSON lines they
 * print: Codex `error`/`task_complete.error.message`, Antigravity stream-json
 * `result` with `status: "error"`, and Claude result/error text. Plain lines are
 * used when nothing structured is present.
 */
export function failureMessages(outputTail: string): string[] {
  const messages: string[] = []
  const lines = outputTail.split(/\r?\n/).filter((line) => line.trim())
  const push = (value: unknown) => {
    if (typeof value === 'string' && value.trim()) messages.push(value)
  }
  for (const line of lines) {
    let event: unknown
    try {
      event = JSON.parse(line)
    } catch {
      continue
    }
    if (!event || typeof event !== 'object') continue
    const record = event as Record<string, unknown>
    const error = record.error
    const inner =
      record.msg && typeof record.msg === 'object'
        ? (record.msg as Record<string, unknown>)
        : record
    if (error && typeof error === 'object')
      push((error as Record<string, unknown>).message)
    else push(error)
    if (inner !== record) {
      const nested = inner.error
      if (nested && typeof nested === 'object')
        push((nested as Record<string, unknown>).message)
      else push(nested)
    }
    const type = String(record.type ?? inner.type ?? '')
    const failed =
      /error|fail/i.test(type) ||
      record.status === 'error' ||
      record.is_error === true
    if (failed) {
      push(record.message)
      push(record.result)
      push(inner.message)
      push(record.text)
    }
  }
  if (!messages.length)
    for (const line of lines.slice(-8)) if (!line.startsWith('{')) push(line)
  return messages
}

export function classifyWorkerEnd(input: WorkerEndInput): WorkerEnd {
  if (input.reportResult === 'completed' && input.exitCode === 0)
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
  const messages = failureMessages(input.outputTail)
  const matches = (pattern: RegExp) =>
    messages.find((message) => pattern.test(message))
  for (const [reason, pattern] of [
    ['usage-limit', USAGE_LIMIT],
    ['auth', AUTH],
    ['permission-denied', PERMISSION],
  ] as const) {
    const message = matches(pattern)
    if (message)
      return {
        outcome: 'failed',
        reason,
        detail: sanitizeActivityText(message, 140),
      }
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
          : `Exited with code ${input.exitCode}.`,
    }
  if (input.reportResult === 'partial')
    return { outcome: 'handed_off', reason: null, detail: null }
  if (input.reportResult === 'failed')
    return { outcome: 'failed', reason: null, detail: null }
  return {
    outcome: 'failed',
    reason: 'exited-without-report',
    detail: 'The worker exited without filing a report.',
  }
}

export const terminationText = (end: WorkerEnd): string | null =>
  end.reason ? formatEndReason(end.reason, end.detail) : null
