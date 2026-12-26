import {
  asRecord,
  readCount,
  readObservedAt,
  type SessionUsageReader,
  type UsageCount,
  type UsageRecord,
} from './usage-session.js'

/** Copied history is written at once; an answer of a model takes longer. */
const REPLAY_GAP_MS = 1_000

type CodexCounts = {
  input: UsageCount
  cached: UsageCount
  cacheWrite: UsageCount
  output: UsageCount
  reasoning: UsageCount
  total: number | null
}

/** Null when a count is broken or there is none. */
function codexCounts(raw: unknown): CodexCounts | null {
  const usage = asRecord(raw)
  if (!usage) return null
  const input = readCount(usage.input_tokens)
  const cached = readCount(usage.cached_input_tokens)
  const cacheWrite = readCount(usage.cache_write_input_tokens)
  const output = readCount(usage.output_tokens)
  const reasoning = readCount(usage.reasoning_output_tokens)
  const total = readCount(usage.total_tokens)
  if (
    input === undefined ||
    cached === undefined ||
    cacheWrite === undefined ||
    output === undefined ||
    reasoning === undefined ||
    total === undefined ||
    (input === null && output === null)
  )
    return null
  // Parts that do not fit are unknown. The server refuses a batch with such a record.
  const cacheFits = input !== null && (cached ?? 0) + (cacheWrite ?? 0) <= input
  const reasoningFits = output !== null && (reasoning ?? 0) <= output
  return {
    input,
    cached: cacheFits ? cached : null,
    cacheWrite: cacheFits ? cacheWrite : null,
    output,
    reasoning: reasoningFits ? reasoning : null,
    total: total ?? (input ?? 0) + (output ?? 0),
  }
}

const text = (value: unknown) =>
  typeof value === 'string' && value ? value : null

type FileState = {
  /** Requests by key, in the order of the file. */
  records: Map<string, UsageRecord>
  /** The last event, while a record can still turn out to be the same request. */
  lastEvent: string | null
  /** The tool's running total, less what the parent spent. */
  total: number | null
}

/**
 * Reads the requests of a Codex session and of the sub-agents it started.
 * Newer versions write one record per response; older ones only events with a
 * running total. The rules for copied history follow the documentation of
 * codeburn and ccusage.
 */
export function createCodexUsageReader(ctx: {
  sessionId: string
  fallbackModel?: string
}): SessionUsageReader {
  /** A copy of a file, or one that is read again, is a further entry with the same keys. */
  const files: { agentId: string | null; state: FileState }[] = []

  function openFile(file: { agentId: string | null }) {
    const state: FileState = {
      records: new Map(),
      lastEvent: null,
      total: null,
    }
    files.push({ agentId: file.agentId, state })

    let meta: {
      id: string
      forked: boolean
      historyStart: number | null
    } | null = null
    let root = file.agentId ?? ctx.sessionId
    let model: string | null = null
    const turnModels = new Map<string, string>()
    let hasRecords = false
    let running: number | null = null
    let startTotal = 0
    /** The time of the last line that belongs to copied history. */
    let replayUntil: number | null = null

    function add(
      requestKey: string,
      counts: CodexCounts,
      input: { model: string | null; at: unknown }
    ) {
      const rawModel = input.model ?? model ?? ctx.fallbackModel
      state.records.set(requestKey, {
        requestKey,
        source: 'transcript',
        grain: 'request',
        harnessKey: 'codex',
        nativeSessionId: ctx.sessionId,
        ...(file.agentId ? { nativeAgentId: file.agentId } : {}),
        querySource: file.agentId ? 'subagent' : 'main',
        ...(rawModel ? { rawModel } : {}),
        inputTokens: counts.input,
        cachedInputTokens: counts.cached,
        cacheWrite5mTokens: counts.cacheWrite,
        cacheWrite1hTokens: null,
        outputTokens: counts.output,
        reasoningTokens: counts.reasoning,
        observedAt: readObservedAt(input.at, Math.floor(Date.now() / 1000)),
      })
    }

    /** Whether a line of a fork was copied from its parent. */
    function isCopied(line: Record<string, unknown>): boolean {
      if (!meta) return false
      if (
        meta.historyStart !== null &&
        typeof line.ordinal === 'number' &&
        line.ordinal < meta.historyStart
      )
        return true
      if (!meta.forked || replayUntil === null) return false
      const at = Date.parse(String(line.timestamp))
      if (Number.isNaN(at) || at > replayUntil + REPLAY_GAP_MS) {
        replayUntil = null
        return false
      }
      replayUntil = Math.max(replayUntil, at)
      return true
    }

    return (line: string): boolean => {
      let parsed: Record<string, unknown> | null
      try {
        parsed = asRecord(JSON.parse(line))
      } catch {
        return false
      }
      const payload = asRecord(parsed?.payload)
      if (!parsed || !payload) return true

      if (parsed.type === 'session_meta') {
        const id = text(payload.id)
        const forkedFrom = text(payload.forked_from_id)
        if (!meta) {
          const at = Date.parse(String(parsed.timestamp))
          meta = {
            id: id ?? root,
            forked: forkedFrom !== null,
            historyStart:
              typeof payload.subagent_history_start_ordinal === 'number'
                ? payload.subagent_history_start_ordinal
                : null,
          }
          root = forkedFrom ?? meta.id
          replayUntil = Number.isNaN(at) ? null : at
        } else if (
          id !== null &&
          id !== meta.id &&
          !meta.forked &&
          !hasRecords
        ) {
          // Older sub-agent files copy the parent without naming it as a fork.
          meta.forked = true
          root = forkedFrom ?? id
        } else if (id === root && forkedFrom)
          // The parent is a fork too, and names its own events after its parent.
          root = forkedFrom
        return true
      }

      if (parsed.type === 'turn_context') {
        model = text(payload.model) ?? model
        const turn = text(payload.turn_id)
        if (turn && model) turnModels.set(turn, model)
        return true
      }

      if (parsed.type === 'token_usage_record') {
        const responseId = text(payload.response_id)
        const counts = codexCounts(payload.usage)
        if (!counts) return payload.usage == null
        if (!responseId) return true
        const thread = text(payload.thread_id)
        if (
          isCopied(parsed) ||
          (meta?.forked && thread !== null && thread !== meta.id)
        )
          return true
        hasRecords = true
        const event = state.lastEvent
          ? state.records.get(state.lastEvent)
          : undefined
        // The version that wrote the event was replaced, and wrote it again.
        if (
          event &&
          event.inputTokens === counts.input &&
          event.cachedInputTokens === counts.cached &&
          event.outputTokens === counts.output
        )
          state.records.delete(state.lastEvent!)
        state.lastEvent = null
        add(`codex:${responseId}`, counts, {
          model: turnModels.get(text(payload.turn_id) ?? '') ?? null,
          at: parsed.timestamp,
        })
        return true
      }

      if (payload.type !== 'token_count') return true
      const info = asRecord(payload.info)
      if (!info) return true
      const total = codexCounts(info.total_token_usage)
      const last = codexCounts(info.last_token_usage)
      if (!total || !last)
        return (
          (total !== null || info.total_token_usage == null) &&
          (last !== null || info.last_token_usage == null)
        )
      const totalTokens = total.total!
      if (isCopied(parsed)) {
        running = totalTokens
        startTotal = totalTokens
        return true
      }
      if (running === null && meta?.forked)
        startTotal = Math.max(0, totalTokens - last.total!)
      const repeated = totalTokens === running
      running = totalTokens
      state.total = Math.max(0, totalTokens - startTotal)
      if (hasRecords || repeated) return true
      const key = `codex:${root}:${totalTokens}:${total.input ?? 0}:${total.output ?? 0}`
      add(key, last, { model: null, at: parsed.timestamp })
      state.lastEvent = key
      return true
    }
  }

  return {
    markers: [
      '"session_meta"',
      '"turn_context"',
      '"token_usage_record"',
      '"token_count"',
    ],
    openFile,
    records: (final) => {
      const merged = new Map<string, UsageRecord>()
      const ordered = [...files].sort(
        (a, b) => Number(a.agentId !== null) - Number(b.agentId !== null)
      )
      for (const { state } of ordered)
        for (const [key, record] of state.records)
          // The parent comes first, so a copied request stays with it. The
          // last event waits: a record of the same request can follow it.
          if ((final || key !== state.lastEvent) && !merged.has(key))
            merged.set(key, record)
      return [...merged.values()]
    },
    toolTotal: () => {
      const totals = new Map<string | null, number>()
      for (const { agentId, state } of files)
        if (state.total !== null)
          totals.set(agentId, Math.max(totals.get(agentId) ?? 0, state.total))
      return totals.size === 0
        ? null
        : [...totals.values()].reduce((sum, value) => sum + value, 0)
    },
  }
}
