import {
  asRecord,
  largerCount,
  readCount,
  readObservedAt,
  type SessionUsageReader,
  type UsageCount,
  type UsageRecord,
} from './usage-session.js'

type ClaudeRecord = {
  record: UsageRecord
  /** The line said how long each cache write lives. */
  splitWrites: boolean
}

/** Cache writes by lifetime. A line that does not say is five minutes. */
function cacheWrites(usage: Record<string, unknown>): {
  total: UsageCount
  fiveMinutes: UsageCount
  oneHour: UsageCount
  split: boolean
} | null {
  const total = readCount(usage.cache_creation_input_tokens)
  const creation = asRecord(usage.cache_creation)
  const five = readCount(creation?.ephemeral_5m_input_tokens)
  const hour = readCount(creation?.ephemeral_1h_input_tokens)
  if (total === undefined || five === undefined || hour === undefined)
    return null
  if (five === null && hour === null)
    return {
      total,
      fiveMinutes: total,
      oneHour: total === null ? null : 0,
      split: false,
    }
  const named = (five ?? 0) + (hour ?? 0)
  return {
    total: Math.max(total ?? 0, named),
    fiveMinutes: (five ?? 0) + Math.max(0, (total ?? 0) - named),
    oneHour: hour ?? 0,
    split: true,
  }
}

function parseLine(
  line: string,
  file: { agentId: string | null },
  ctx: { sessionId: string; harnessKey: string }
): ClaudeRecord | 'skip' | 'broken' {
  let parsed: Record<string, unknown> | null
  try {
    parsed = asRecord(JSON.parse(line))
  } catch {
    return 'broken'
  }
  const message = asRecord(parsed?.message)
  const usage = asRecord(message?.usage)
  if (!parsed || !message || !usage || message.model === '<synthetic>')
    return 'skip'
  const requestId = typeof parsed.requestId === 'string' && parsed.requestId
  const messageId = typeof message.id === 'string' && message.id
  // Without either id the request cannot be told from another one.
  if (!requestId && !messageId) return 'skip'

  const input = readCount(usage.input_tokens)
  const cacheRead = readCount(usage.cache_read_input_tokens)
  const writes = cacheWrites(usage)
  const output = readCount(usage.output_tokens)
  const reasoning = readCount(
    asRecord(usage.output_tokens_details)?.thinking_tokens
  )
  const searches = readCount(
    asRecord(usage.server_tool_use)?.web_search_requests
  )
  if (
    input === undefined ||
    cacheRead === undefined ||
    writes === null ||
    output === undefined ||
    reasoning === undefined ||
    searches === undefined
  )
    return 'broken'

  const lineAgent =
    typeof parsed.agentId === 'string' && parsed.agentId ? parsed.agentId : null
  const isSubagent = file.agentId !== null || parsed.isSidechain === true
  const agentId = isSubagent ? (lineAgent ?? file.agentId) : null
  const speed = usage.speed
  return {
    splitWrites: writes.split,
    record: {
      requestKey: requestId
        ? `claude:${requestId}`
        : `claude:msg:${String(messageId)}`,
      source: 'transcript',
      grain: 'request',
      harnessKey: ctx.harnessKey,
      nativeSessionId: ctx.sessionId,
      ...(agentId ? { nativeAgentId: agentId } : {}),
      querySource: isSubagent ? 'subagent' : 'main',
      ...(typeof message.model === 'string' && message.model
        ? { rawModel: message.model }
        : {}),
      // The tool counts the cache beside its input; a record includes it.
      inputTokens:
        input === null ? null : input + (cacheRead ?? 0) + (writes.total ?? 0),
      cachedInputTokens: cacheRead,
      cacheWrite5mTokens: writes.fiveMinutes,
      cacheWrite1hTokens: writes.oneHour,
      outputTokens: output,
      reasoningTokens: reasoning,
      webSearchRequests: searches,
      ...(speed === 'fast' || speed === 'standard' ? { speed } : {}),
      observedAt: readObservedAt(
        parsed.timestamp,
        Math.floor(Date.now() / 1000)
      ),
    },
  }
}

/**
 * A later line of a request has the same or larger counts. The parts of the
 * input come from one line, so that they always fit the input they belong to.
 */
function mergeRecords(a: ClaudeRecord, b: ClaudeRecord): ClaudeRecord {
  const inputOf = (entry: ClaudeRecord) => entry.record.inputTokens ?? -1
  const input =
    inputOf(b) > inputOf(a) ||
    (inputOf(b) === inputOf(a) && b.splitWrites && !a.splitWrites)
      ? b
      : a
  const agentId = a.record.nativeAgentId ?? b.record.nativeAgentId
  return {
    splitWrites: input.splitWrites,
    record: {
      ...b.record,
      ...a.record,
      ...(agentId ? { nativeAgentId: agentId } : {}),
      querySource:
        b.record.querySource === 'subagent' ? 'subagent' : a.record.querySource,
      inputTokens: input.record.inputTokens,
      cachedInputTokens: input.record.cachedInputTokens,
      cacheWrite5mTokens: input.record.cacheWrite5mTokens,
      cacheWrite1hTokens: input.record.cacheWrite1hTokens,
      outputTokens: largerCount(a.record.outputTokens, b.record.outputTokens),
      reasoningTokens: largerCount(
        a.record.reasoningTokens,
        b.record.reasoningTokens
      ),
      webSearchRequests: largerCount(
        a.record.webSearchRequests,
        b.record.webSearchRequests
      ),
      observedAt: Math.min(a.record.observedAt, b.record.observedAt),
    },
  }
}

/**
 * Reads the requests of a Claude Code session. A request stands on one line
 * per content block, and can stand in several copies of a file or in the main
 * and a sub-agent file; it is one record.
 */
export function createClaudeUsageReader(ctx: {
  sessionId: string
  harnessKey?: string
}): SessionUsageReader {
  const requests = new Map<string, ClaudeRecord>()
  const context = {
    sessionId: ctx.sessionId,
    harnessKey: ctx.harnessKey ?? 'claude-code',
  }
  return {
    markers: ['"usage"'],
    openFile: (file) => (line) => {
      const parsed = parseLine(line, file, context)
      if (parsed === 'broken') return false
      if (parsed === 'skip') return true
      const key = parsed.record.requestKey
      const earlier = requests.get(key)
      requests.set(key, earlier ? mergeRecords(earlier, parsed) : parsed)
      return true
    },
    records: () =>
      [...requests.values()].map(({ record }) => ({
        ...record,
        // A line written before the answer ended can hold less output.
        reasoningTokens:
          record.outputTokens == null || record.reasoningTokens == null
            ? (record.reasoningTokens ?? null)
            : Math.min(record.reasoningTokens, record.outputTokens),
      })),
    // Only the output of a headless run holds a total.
    toolTotal: () => null,
  }
}

/** The tool's own total of a run: every model, sub-agents and cache included. */
export function claudeModelUsageTotal(modelUsage: unknown): number | null {
  const models = asRecord(modelUsage)
  if (!models) return null
  let total = 0
  for (const value of Object.values(models)) {
    const usage = asRecord(value)
    for (const key of [
      'inputTokens',
      'outputTokens',
      'cacheReadInputTokens',
      'cacheCreationInputTokens',
    ]) {
      const count = readCount(usage?.[key])
      if (count === undefined) return null
      total += count ?? 0
    }
  }
  // A session that crashed can report zeros; that is no total.
  return total > 0 ? total : null
}
