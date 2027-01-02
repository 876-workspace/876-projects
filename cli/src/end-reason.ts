import { failureMessageMatcher } from '@876/projects/ai-catalog/seed'
import type { AgentEndReason } from '@876/projects/agent-end-reason'
import {
  sanitizeActivityText,
  sanitizeHarnessRefusal,
} from '@876/projects/agent-activity'
import type { AgentSessionOutcome } from '@876/projects/contracts'

export type WorkerEnd = {
  outcome: AgentSessionOutcome
  reason: AgentEndReason | null
  detail: string | null
  modelError?: boolean
}

export const STRUCTURED_MODEL_ERROR_CODE = new RegExp(
  [
    '\\b(?:model_not_found|invalid_model|model_not_supported|unknown_model|unsupported_model)\\b',
    '"type"\\s*:\\s*"not_found_error"[^\\n}]{0,200}"message"\\s*:\\s*"model:\\s*[^"\\s]+',
    '"message"\\s*:\\s*"model:\\s*[^"\\s]+[^\\n}]{0,200}"type"\\s*:\\s*"not_found_error"',
  ].join('|'),
  'i'
)

const CAPACITY_OR_TRANSIENT =
  /\b(?:capacity|overloaded|high demand|temporarily unavailable|currently unavailable|temporarily not available|currently not available|service unavailable|try again later)\b|\b(?:503|529)\b/i

export const MODEL_REJECTION = new RegExp(
  [
    STRUCTURED_MODEL_ERROR_CODE.source,
    '\\b(?:unknown|invalid|unsupported|unrecognized|no such|nonexistent)\\s+model\\b',
    '\\bissue with the selected model\\b',
    '\\bhas no model\\b',
    "(?:^|[:\"'({\\s])the\\s+(?:['\"`][\\w.:/@-]+['\"`]\\s+)?model(?:\\s+['\"`]?[\\w.:/@-]+['\"`]?)?\\s+(?:is not supported|does not exist|doesn't exist|was not found|could not be found|is not valid|is invalid|is unknown|is not recognized|may not exist)\\b",
    "^(?:(?:(?:api\\s+)?error|err|fatal|not_found|invalid_argument)(?:\\s*\\([^)\\n]{1,30}\\))?\\s*:\\s*)?(?:requested\\s+|selected\\s+|specified\\s+)?model\\s+(?:['\"`][\\w.:/@-]+['\"`]|[a-z0-9][\\w.:/@-]*[0-9._/-][\\w.:/@-]*)(?:\\s+(?:is|was))?\\s+(?:not found|does not exist|doesn't exist|is not supported|not supported|is invalid|is unknown|not recognized|unrecognized)\\b",
    "\\b(?:do not|don't) have access to (?:the )?(?:requested |selected |specified )?(?:model\\b|['\"`][\\w.:/@-]+['\"`]\\s+model\\b)",
  ].join('|'),
  'i'
)

const STRUCTURED_CODE_NAMES = new Set([
  'model_not_found',
  'invalid_model',
  'model_not_supported',
  'unknown_model',
  'unsupported_model',
])

export function isStructuredModelError(
  rawText: string,
  meta?: {
    errorCode?: string | null
    errorType?: string | null
    message?: string | null
  }
): boolean {
  const code = meta?.errorCode?.trim().toLowerCase()
  if (code && STRUCTURED_CODE_NAMES.has(code)) return true
  const type = meta?.errorType?.trim().toLowerCase()
  const message = meta?.message ?? rawText
  if (type === 'not_found_error' && /^\s*model:\s*\S+/i.test(message)) {
    return true
  }
  return STRUCTURED_MODEL_ERROR_CODE.test(rawText)
}

export function isModelRejection(text: string): boolean {
  if (isStructuredModelError(text)) return true
  if (
    CAPACITY_OR_TRANSIENT.test(text) ||
    USAGE_LIMIT.test(text) ||
    AUTH.test(text)
  ) {
    return false
  }
  if (MODEL_REJECTION.test(text)) return true
  const cleaned = cleanModelErrorMessage(text)
  if (cleaned !== text) {
    if (
      CAPACITY_OR_TRANSIENT.test(cleaned) ||
      USAGE_LIMIT.test(cleaned) ||
      AUTH.test(cleaned)
    ) {
      return false
    }
    return MODEL_REJECTION.test(cleaned)
  }
  return false
}

export function cleanModelErrorMessage(raw: string): string {
  let current = raw.trim()
  for (let depth = 0; depth < 2; depth++) {
    const braceStart = current.indexOf('{')
    const braceEnd = current.lastIndexOf('}')
    if (braceStart < 0 || braceEnd <= braceStart) break
    try {
      const parsed = JSON.parse(
        current.slice(braceStart, braceEnd + 1)
      ) as Record<string, unknown>
      const inner =
        parsed.msg && typeof parsed.msg === 'object'
          ? (parsed.msg as Record<string, unknown>)
          : parsed
      const extracted =
        errorText(inner.error) ??
        text(inner.detail) ??
        text(inner.message) ??
        text(inner.short_error) ??
        text(inner.result)
      if (!extracted) break
      current = extracted.trim()
    } catch {
      break
    }
  }
  return current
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

/** Quota, rate-limit and sign-in wording comes from the AI catalog. */
function failureMatchers(harness?: string) {
  const catalog = failureMessageMatcher(harness)
  return {
    usageLimit: catalog.matching(['quota', 'rate-limit']),
    auth: catalog.matching(['auth']),
  }
}
const ALL_FAILURES = failureMatchers()
const USAGE_LIMIT = ALL_FAILURES.usageLimit
const AUTH = ALL_FAILURES.auth
/** Numeric codes only count next to HTTP or error wording, never bare. */
const httpCode = (code: number, phrase: string) =>
  `(?:\\b(?:http(?:/[\\d.]+)?|status(?: code)?|error(?: code)?)\\W{0,3}${code}\\b|\\b${code}\\s+${phrase})`
const PERMISSION = new RegExp(
  `permission denied|not permitted|access denied|forbidden|${httpCode(403, 'forbidden')}`,
  'i'
)
// A bare name inside a path (~/projects/876-projects/..., ~/.local/bin/eight76) is
// the harness talking about files, not 876 refusing a call.
const NOT_IN_PATH = String.raw`(?<![\w/.-])`
const EIGHT76_REFUSAL = new RegExp(
  String.raw`${NOT_IN_PATH}876-projects(?![\w/-])|\bprojects/(?:unauthorized|forbidden|invalid-request|service-unavailable|rate-limited|permission-denied|access-denied)\b|\bservice-auth/|\bdelegat(?:ed|ion)\s+(?:credential|token)\b|\bobserver registration\b|${NOT_IN_PATH}eight76\b.*(?:401|403|429|unauthori[sz]ed|unauthenticated|forbidden|refus)`,
  'i'
)
const STOP_SIGNALS = new Set(['SIGTERM', 'SIGINT', 'SIGHUP'])

/** True when a log line reports an 876 Projects / MCP refusal rather than a harness failure. */
export function isEight76RefusalLine(line: string): boolean {
  return EIGHT76_REFUSAL.test(line)
}

export function isQuotaOrAuthMessage(text: string, harness?: string): boolean {
  if (isEight76RefusalLine(text)) return false
  const { usageLimit, auth } = harness ? failureMatchers(harness) : ALL_FAILURES
  return usageLimit.test(text) || auth.test(text)
}

const TERMINAL_EVENT =
  /^(?:AGY_ERROR|error|result|task_complete|turn\.failed|turn\.completed|response\.failed)$/

function isRejectedRateLimitEvent(
  inner: Record<string, unknown>,
  outer: Record<string, unknown>
): boolean {
  const info =
    inner.rate_limit_info && typeof inner.rate_limit_info === 'object'
      ? (inner.rate_limit_info as Record<string, unknown>)
      : outer.rate_limit_info && typeof outer.rate_limit_info === 'object'
        ? (outer.rate_limit_info as Record<string, unknown>)
        : inner
  const status = String(info.status ?? inner.status ?? outer.status ?? '').toLowerCase()
  return (
    status === 'rejected' ||
    status === 'limit_reached' ||
    info.limit_reached === true ||
    inner.limit_reached === true ||
    outer.limit_reached === true
  )
}
const PREFIXED_JSON_ERROR =
  /^(?:ERROR|API Error(?:\s+\d+)?):\s*(?:\d{3}\s+)?(\{.*\})\s*$/i
const AGY_ERROR_PREFIX = /^AGY_ERROR:\s*(.+)$/i

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null
const errorText = (value: unknown): string | null =>
  value && typeof value === 'object'
    ? text((value as Record<string, unknown>).message)
    : text(value)
const errorMeta = (
  record: Record<string, unknown>
): { errorCode: string | null; errorType: string | null } => {
  const errObj =
    record.error && typeof record.error === 'object'
      ? (record.error as Record<string, unknown>)
      : null
  return {
    errorCode: text(errObj?.code) ?? text(record.code),
    errorType: text(errObj?.type) ?? text(record.error_type),
  }
}

function extractEmbeddedErrorMeta(raw: string): {
  errorCode: string | null
  errorType: string | null
} {
  const braceStart = raw.indexOf('{')
  const braceEnd = raw.lastIndexOf('}')
  if (braceStart < 0 || braceEnd <= braceStart) {
    return { errorCode: null, errorType: null }
  }
  try {
    const parsed = JSON.parse(raw.slice(braceStart, braceEnd + 1)) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { errorCode: null, errorType: null }
    }
    const record = parsed as Record<string, unknown>
    const inner =
      record.msg && typeof record.msg === 'object'
        ? (record.msg as Record<string, unknown>)
        : record
    return errorMeta(inner)
  } catch {
    return { errorCode: null, errorType: null }
  }
}

export type TerminalFailureInfo = {
  message: string
  raw: string
  /** Candidate lines (single message for harness events, individual tail lines for plain output). */
  lines: string[]
  errorCode: string | null
  errorType: string | null
  fromHarnessEvent: boolean
}

/**
 * The failure text carried by a `result` event (Antigravity `event: "result"`
 * or `type: "result"` with `status: "error"` / `"failed"` or `is_error: true`),
 * or null when the result reports success.
 */
export function resultFailureText(
  event: Record<string, unknown>
): string | null {
  const isAgyEvent = event.event === 'result'
  const inner =
    isAgyEvent && event.result && typeof event.result === 'object'
      ? (event.result as Record<string, unknown>)
      : event.msg && typeof event.msg === 'object'
        ? (event.msg as Record<string, unknown>)
        : event
  const type = isAgyEvent ? 'result' : String(inner.type ?? event.type ?? '')
  if (type !== 'result') return null
  const status = String(inner.status ?? event.status ?? '').toLowerCase()
  return status === 'error' || status === 'failed' || inner.is_error === true
    ? errorText(inner.error) ?? text(inner.result) ?? text(inner.message)
    : null
}

/**
 * The failure carried by one terminal event, or null when the event reports
 * success. Shapes: Codex `task_complete.error` (confirmed from the spec) and
 * `turn.failed`/`error` (from `codex exec --json`), Antigravity `AGY_ERROR`
 * and `result` with `status: "error"`, Claude stream-json `result` with
 * `is_error`. Anything else is not terminal.
 */
function terminalFailure(
  event: Record<string, unknown>,
  rawLine: string,
  processFailed: boolean
): TerminalFailureInfo | null {
  const isAgyEvent = event.event === 'result'
  const inner =
    isAgyEvent && event.result && typeof event.result === 'object'
      ? (event.result as Record<string, unknown>)
      : event.msg && typeof event.msg === 'object'
        ? (event.msg as Record<string, unknown>)
        : event
  const type = isAgyEvent ? 'result' : String(inner.type ?? event.type ?? '')
  const meta = errorMeta(inner)
  const build = (message: string | null): TerminalFailureInfo | null => {
    if (!message) return null
    const nestedMeta = extractEmbeddedErrorMeta(message)
    const unwrapped = cleanModelErrorMessage(message)
    return {
      message: unwrapped || message,
      raw: rawLine,
      lines: [unwrapped || message],
      errorCode: meta.errorCode ?? nestedMeta.errorCode,
      errorType: meta.errorType ?? nestedMeta.errorType,
      fromHarnessEvent: true,
    }
  }
  if (type === 'AGY_ERROR') {
    if (!processFailed) return null
    return build(
      text(inner.short_error) ?? text(inner.message) ?? errorText(inner.error)
    )
  }
  if (type === 'task_complete') return build(errorText(inner.error))
  if (type === 'turn.failed' || type === 'response.failed')
    return build(errorText(inner.error) ?? text(inner.message))
  if (type === 'error')
    return build(
      text(inner.message) ?? errorText(inner.error) ?? text(inner.detail)
    )
  if (type === 'rate_limit_event') {
    if (!isRejectedRateLimitEvent(inner, event)) return null
    const info =
      inner.rate_limit_info && typeof inner.rate_limit_info === 'object'
        ? (inner.rate_limit_info as Record<string, unknown>)
        : event.rate_limit_info && typeof event.rate_limit_info === 'object'
          ? (event.rate_limit_info as Record<string, unknown>)
          : inner
    const resetsRaw =
      info.resetsAt ?? info.resets_at ?? inner.resetsAt ?? inner.resets_at
    const resetsIso =
      typeof resetsRaw === 'number' && Number.isFinite(resetsRaw)
        ? new Date(
            resetsRaw >= 1e11 ? resetsRaw : resetsRaw * 1000
          ).toISOString()
        : null
    const baseMsg =
      text(info.message) ??
      errorText(info.error) ??
      text(inner.message) ??
      'usage limit reached'
    const msg =
      resetsIso && !/resets?\s+at/i.test(baseMsg)
        ? `${baseMsg} (resets at ${resetsIso})`
        : baseMsg
    return build(msg)
  }
  if (type === 'result') return build(resultFailureText(event))
  return null
}

export type ExtractTerminalFailureOptions = {
  /** The process is still alive: prefixed stderr JSON never counts; plain lines count only before any JSON event. */
  alive?: boolean
  /** The harness is already known to have emitted a JSON event (the tail may have lost it). */
  sawEvent?: boolean
}

const TRACING_LINE =
  /^(?:\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})?\s+(?:TRACE|DEBUG|INFO|WARN|ERROR)|(?:WARN|ERROR))\s+[\w-]+::/

/** A Rust tracing log line (`<timestamp> LEVEL module::...`), never a harness verdict. */
export function isTracingLine(line: string): boolean {
  return TRACING_LINE.test(line.trim())
}

/** Drops the partial first line of a tail that did not start at offset 0. */
export function dropPartialFirstLine(tail: string): string {
  const newline = tail.indexOf('\n')
  return newline < 0 ? '' : tail.slice(newline + 1)
}

/**
 * Extracts structured terminal failure info from the harness's last terminal
 * event, or from the final plain lines when no structured events exist and
 * the process failed. While `options.alive` is true, prefixed stderr JSON
 * never counts, and the plain-text fallback counts only before the harness
 * has emitted any JSON event.
 */
export function extractTerminalFailure(
  outputTail: string,
  processFailed: boolean,
  options?: ExtractTerminalFailureOptions
): TerminalFailureInfo | null {
  const alive = options?.alive === true
  const considerFailure = processFailed || alive
  const lines = outputTail.split(/\r?\n/).filter((line) => line.trim())
  let sawEvent = options?.sawEvent === true
  let last:
    | { kind: 'json'; record: Record<string, unknown>; raw: string }
    | { kind: 'agy-prefix'; info: TerminalFailureInfo }
    | null = null
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!
    const trimmed = line.trim()
    const agyPrefix = AGY_ERROR_PREFIX.exec(trimmed)
    if (agyPrefix) {
      sawEvent = true
      const rest = agyPrefix[1]!.trim()
      let message = rest
      let meta: { errorCode: string | null; errorType: string | null } = {
        errorCode: null,
        errorType: null,
      }
      if (rest.startsWith('{')) {
        try {
          const parsed = JSON.parse(rest) as Record<string, unknown>
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            meta = errorMeta(parsed)
            message =
              text(parsed.short_error) ??
              text(parsed.message) ??
              errorText(parsed.error) ??
              rest
          }
        } catch {
          // Keep raw AGY_ERROR text
        }
      }
      const prevLine = index > 0 ? lines[index - 1]!.trim() : ''
      const contextLines =
        prevLine && !prevLine.startsWith('{') && /^error:/i.test(prevLine)
          ? [message, prevLine]
          : [message]
      last = {
        kind: 'agy-prefix',
        info: {
          message,
          raw: trimmed,
          lines: contextLines,
          errorCode: meta.errorCode,
          errorType: meta.errorType,
          fromHarnessEvent: true,
        },
      }
      continue
    }
    if (trimmed.startsWith('{')) {
      let event: unknown
      try {
        event = JSON.parse(trimmed)
      } catch {
        continue
      }
      if (!event || typeof event !== 'object' || Array.isArray(event)) continue
      sawEvent = true
      const record = event as Record<string, unknown>
      const inner =
        record.msg && typeof record.msg === 'object'
          ? (record.msg as Record<string, unknown>)
          : record
      const eventType = String(inner.type ?? record.type ?? '')
      if (
        record.event === 'result' ||
        TERMINAL_EVENT.test(eventType) ||
        (eventType === 'rate_limit_event' &&
          isRejectedRateLimitEvent(inner, record))
      ) {
        last = { kind: 'json', record, raw: trimmed }
      }
      continue
    }
    if (alive) continue
    const prefixed = PREFIXED_JSON_ERROR.exec(trimmed)
    if (prefixed && processFailed) {
      try {
        const parsed = JSON.parse(prefixed[1]!) as unknown
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const record = parsed as Record<string, unknown>
          if (record.type === 'error' || record.error !== undefined) {
            sawEvent = true
            last = {
              kind: 'json',
              record: { type: 'error', ...record },
              raw: trimmed,
            }
          }
        }
      } catch {
        // Treat as plain text
      }
    }
  }
  if (last) {
    if (last.kind === 'agy-prefix') {
      return considerFailure ? last.info : null
    }
    return terminalFailure(last.record, last.raw, considerFailure)
  }
  if (sawEvent || !(processFailed || alive)) return null
  const plain = lines
    .filter((line) => !(alive && isTracingLine(line)))
    .slice(-5)
    .filter((line) => !line.trim().startsWith('{'))
  return plain.length
    ? {
        message: plain.join(' '),
        raw: plain.join('\n'),
        lines: plain.map((line) => line.trim()),
        errorCode: null,
        errorType: null,
        fromHarnessEvent: false,
      }
    : null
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
  return extractTerminalFailure(outputTail, processFailed)?.message ?? null
}

/**
 * Finds a model-rejection line in a terminal failure without letting
 * capacity, quota, or auth lines be misclassified as model errors.
 */
export function findModelRejectionLine(
  terminal: TerminalFailureInfo
): string | null {
  if (isStructuredModelError(terminal.raw, terminal)) {
    return terminal.raw
  }
  if (
    CAPACITY_OR_TRANSIENT.test(terminal.message) ||
    isQuotaOrAuthMessage(terminal.message)
  ) {
    return null
  }
  for (const line of terminal.lines) {
    if (isModelRejection(line)) return line
  }
  return null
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
  const failedExit =
    (input.exitCode !== null && input.exitCode !== 0) || input.signal !== null
  const terminal = extractTerminalFailure(
    input.outputTail,
    input.exitCode !== 0 || input.signal !== null
  )
  if (terminal) {
    if (failedExit && isStructuredModelError(terminal.raw, terminal)) {
      const clean = cleanModelErrorMessage(terminal.raw) || terminal.message
      return {
        outcome: 'failed',
        reason: 'crashed',
        detail: sanitizeActivityText(clean, 140),
        modelError: true,
      }
    }
    const harnessLines = terminal.lines.filter(
      (line) => !isEight76RefusalLine(line)
    )
    const harnessMessage = harnessLines.join(' ')
    if (harnessMessage) {
      for (const [reason, pattern] of [
        ['usage-limit', USAGE_LIMIT],
        ['auth', AUTH],
      ] as const)
        if (pattern.test(harnessMessage))
          return {
            outcome: 'failed',
            reason,
            detail: sanitizeHarnessRefusal(
              harnessLines.find((line) => pattern.test(line)) ?? harnessMessage
            ),
          }
    }
    if (failedExit) {
      const modelLine = findModelRejectionLine(terminal)
      if (modelLine) {
        const clean = cleanModelErrorMessage(modelLine)
        return {
          outcome: 'failed',
          reason: 'crashed',
          detail: sanitizeActivityText(clean, 140),
          modelError: true,
        }
      }
    }
    if (harnessMessage && PERMISSION.test(harnessMessage))
      return {
        outcome: 'failed',
        reason: 'permission-denied',
        detail: sanitizeActivityText(harnessMessage, 140),
      }
  }
  if (input.signal)
    return STOP_SIGNALS.has(input.signal)
      ? { outcome: 'canceled', reason: 'canceled', detail: null }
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
          : terminal
            ? sanitizeActivityText(terminal.message, 140)
            : `Exited with code ${input.exitCode}.`,
    }
  // Exit 0, no report: it ended cleanly, so do not stamp it failed.
  return {
    outcome: 'completed',
    reason: 'exited-without-report',
    detail: 'The worker exited without filing a report.',
  }
}
