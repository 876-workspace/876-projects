import type { UsageObservationInput } from '../types.js'
import {
  nanoToSeconds,
  stringAttribute,
  type OtlpAttributes,
  type OtlpLogRecord,
} from './otlp-records.js'

/** The largest count of one request that the usage ledger holds. */
const MAX_COUNT = 2_147_483_647

/** The name of a log record; the exporter writes it as an attribute. */
export function claudeEventName(log: OtlpLogRecord): string | null {
  const name = log.eventName ?? stringAttribute(log.attributes, 'event.name')
  return name?.replace(/^claude_code\./, '') ?? null
}

class InvalidValue extends Error {}

/** Numbers can arrive as text. */
function numberOf(attributes: OtlpAttributes, key: string): number | null {
  const value = attributes[key]
  if (value === undefined || value === '') return null
  const number = typeof value === 'string' ? Number(value) : value
  if (typeof number !== 'number' || !Number.isFinite(number) || number < 0)
    throw new InvalidValue()
  return number
}

function countOf(attributes: OtlpAttributes, key: string): number | null {
  const count = numberOf(attributes, key)
  if (count !== null && (!Number.isInteger(count) || count > MAX_COUNT))
    throw new InvalidValue()
  return count
}

function querySourceOf(
  attributes: OtlpAttributes
): UsageObservationInput['querySource'] {
  const source = stringAttribute(attributes, 'query_source')
  if (
    source?.startsWith('agent.') ||
    stringAttribute(attributes, 'agent_id') !== null ||
    stringAttribute(attributes, 'agent.name') !== null
  )
    return 'subagent'
  if (source === null) return undefined
  return source === 'sdk' || /^repl_main_thread(?::|$)/.test(source)
    ? 'main'
    : 'background'
}

function estimateOf(attributes: OtlpAttributes): number | null {
  const micros = numberOf(attributes, 'cost_usd_micros')
  return micros === null ? numberOf(attributes, 'cost_usd') : micros / 1_000_000
}

const text = (attributes: OtlpAttributes, key: string) =>
  stringAttribute(attributes, key)?.slice(0, 200) || undefined

export type ClaudeUsageEvent =
  | { usage: UsageObservationInput }
  | { skipped: 'no-request-id' | 'invalid-value' }

/**
 * One request of Claude Code from its `api_request` event. Only the attributes
 * named here are read: others can hold the person's address or content.
 * code.claude.com/docs/en/monitoring-usage, verified 2026-12-26.
 */
export function claudeUsageEvent(log: OtlpLogRecord): ClaudeUsageEvent {
  const { attributes } = log
  const requestId = text(attributes, 'request_id')
  if (!requestId) return { skipped: 'no-request-id' }
  const observedAt = nanoToSeconds(
    log.timeUnixNano || (log.observedTimeUnixNano ?? 0n)
  )
  try {
    if (observedAt === 0) throw new InvalidValue()
    const uncached = countOf(attributes, 'input_tokens')
    const cached = countOf(attributes, 'cache_read_tokens')
    const written = countOf(attributes, 'cache_creation_tokens')
    let written5m = countOf(attributes, 'cache_creation_5m_tokens')
    let written1h = countOf(attributes, 'cache_creation_1h_tokens')
    // Both are 0 when the provider did not split the total.
    if (written && !written5m && !written1h) {
      written5m = written
      written1h = null
    }
    const input =
      uncached === null
        ? null
        : uncached +
          (cached ?? 0) +
          Math.max(written ?? 0, (written5m ?? 0) + (written1h ?? 0))
    if (input !== null && input > MAX_COUNT) throw new InvalidValue()
    const status = stringAttribute(attributes, 'request_status')
    const speed = stringAttribute(attributes, 'speed')
    const estimate = estimateOf(attributes)
    const querySource = querySourceOf(attributes)
    // The suffix is the tool's own mark for a long context.
    const rawModel = text(attributes, 'model')?.replace(/\[1m\]$/, '')
    const agentId = text(attributes, 'agent_id')
    const sessionId = text(attributes, 'session.id')
    return {
      usage: {
        requestKey: `claude:${requestId}`,
        source: 'telemetry',
        grain: 'request',
        harnessKey: 'claude-code',
        inputTokens: input,
        cachedInputTokens: cached,
        cacheWrite5mTokens: written5m,
        cacheWrite1hTokens: written1h,
        // The count of a request that did not finish can be an estimate.
        outputTokens:
          status === 'cancelled' || status === 'failed'
            ? null
            : countOf(attributes, 'output_tokens'),
        observedAt,
        ...(rawModel ? { rawModel } : {}),
        ...(sessionId ? { nativeSessionId: sessionId } : {}),
        ...(agentId ? { nativeAgentId: agentId } : {}),
        ...(querySource ? { querySource } : {}),
        ...(speed === 'fast'
          ? { speed: 'fast' as const }
          : speed === 'normal'
            ? { speed: 'standard' as const }
            : {}),
        ...(estimate !== null ? { harnessEstimate: estimate } : {}),
      },
    }
  } catch (error) {
    if (error instanceof InvalidValue) return { skipped: 'invalid-value' }
    throw error
  }
}
