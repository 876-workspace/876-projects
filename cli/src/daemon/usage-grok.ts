import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

import {
  entriesOf,
  isPlainSessionId,
  toolFolders,
} from './session-artifacts.js'
import {
  asRecord,
  fitParts,
  readCount,
  readObservedAt,
  type UsageRecord,
} from './usage-session.js'
import type { SessionUsageReader } from './usage-sources.js'

const text = (value: unknown) =>
  typeof value === 'string' && value ? value : null

/** `usage.json` counts the cost in ticks, 10,000,000,000 to a dollar. */
const ticksToUsd = (ticks: number) => Number(`${ticks}e-10`)

/** Null when a count is broken. */
function readGrokUsage(usage: Record<string, unknown>) {
  const inputTokens = readCount(usage.inputTokens)
  const cachedInputTokens = readCount(usage.cachedReadTokens)
  const cacheWrite5mTokens = readCount(usage.cacheCreationTokens)
  const outputTokens = readCount(usage.outputTokens)
  const reasoningTokens = readCount(usage.reasoningTokens)
  const ticks = readCount(usage.costUsdTicks)
  if (
    inputTokens === undefined ||
    cachedInputTokens === undefined ||
    cacheWrite5mTokens === undefined ||
    outputTokens === undefined ||
    reasoningTokens === undefined ||
    ticks === undefined
  )
    return null
  return {
    ticks,
    counts: fitParts({
      inputTokens,
      cachedInputTokens,
      cacheWrite5mTokens,
      outputTokens,
      reasoningTokens,
    }),
  }
}

/** One record per model, when the models add up to the turn; else null. */
function splitByModel(turn: Record<string, unknown>) {
  const models = Object.entries(asRecord(turn.modelUsage) ?? {})
  if (models.length < 2) return null
  const parts: { model: string; usage: Record<string, unknown> }[] = []
  let input = 0
  let output = 0
  for (const [model, value] of models) {
    const usage = asRecord(value)
    if (!usage) return null
    input += Number(usage.inputTokens)
    output += Number(usage.outputTokens)
    parts.push({ model, usage })
  }
  return input === turn.inputTokens && output === turn.outputTokens
    ? parts
    : null
}

/** The requests in the text of a `usage.json`. Null when it is not one. */
export function readGrokSession(input: {
  nativeSessionId: string
  usage: unknown
  /** `summary.json` beside it. */
  summary: unknown
  fallbackModel?: string
}): {
  records: UsageRecord[]
  harnessTotalTokens: number | null
  skipped: number
} | null {
  const file = asRecord(input.usage)
  if (!file || !Array.isArray(file.turns)) return null
  const summary = asRecord(input.summary)
  const source = text(summary?.parent_session_id)
  // A fork repeats the turns it started from. They stay with their own session.
  const copiedUntil = source ? readObservedAt(summary?.forked_at, 0) : 0
  const records: UsageRecord[] = []
  let skipped = 0
  for (const value of file.turns) {
    const turn = asRecord(value)
    const number = turn ? readCount(turn.turnNumber) : null
    const observedAt = turn ? readObservedAt(turn.endedAt, 0) : 0
    if (!turn || number == null || observedAt === 0) {
      skipped += 1
      continue
    }
    if (observedAt <= copiedUntil) continue
    const byModel = splitByModel(turn)
    for (const { model, usage } of byModel ?? [
      { model: text(turn.primaryModelId), usage: turn },
    ]) {
      const read = readGrokUsage(usage)
      if (!read) {
        skipped += 1
        continue
      }
      const partial =
        turn.usageIsIncomplete === true ||
        turn.costIsPartial === true ||
        usage.costIsPartial === true
      const rawModel = model ?? input.fallbackModel
      records.push({
        requestKey: `grok:${input.nativeSessionId}:${number}${byModel ? `:${model}` : ''}`,
        source: 'transcript',
        grain: usage.modelCalls === 1 ? 'request' : 'turn',
        harnessKey: 'grok',
        nativeSessionId: input.nativeSessionId,
        querySource: 'main',
        ...(rawModel ? { rawModel } : {}),
        ...read.counts,
        cacheWrite1hTokens: null,
        ...(read.ticks !== null && !partial
          ? { harnessEstimate: ticksToUsd(read.ticks) }
          : {}),
        observedAt,
      })
    }
  }
  // The session total also holds what a fork took over from its source.
  const total = readCount(asRecord(file.session)?.totalTokens)
  return {
    records,
    harnessTotalTokens: summary && !source ? (total ?? null) : null,
    skipped,
  }
}

const readJson = async (path: string): Promise<unknown> =>
  JSON.parse(await readFile(path, 'utf8'))

/** Grok adds up every turn itself, in `usage.json` of the session's folder. */
export const grokUsageReader: SessionUsageReader = {
  harness: 'grok',
  async read(input) {
    const { nativeSessionId } = input
    if (!isPlainSessionId(nativeSessionId)) return { state: 'missing' }
    let newest: { folder: string; at: number } | null = null
    for (const home of await toolFolders(
      input.homeDir,
      'grok',
      input.configDir
    ))
      for (const project of await entriesOf(join(home, 'sessions'))) {
        const folder = join(home, 'sessions', project.name, nativeSessionId)
        const at = (await stat(join(folder, 'usage.json')).catch(() => null))
          ?.mtimeMs
        if (at !== undefined && (!newest || at > newest.at))
          newest = { folder, at }
      }
    if (!newest) return { state: 'missing' }
    const usage = await readJson(join(newest.folder, 'usage.json'))
    const session = readGrokSession({
      nativeSessionId,
      usage,
      summary: await readJson(join(newest.folder, 'summary.json')).catch(
        () => null
      ),
      fallbackModel: input.fallbackModel,
    })
    if (!session) return { state: 'failed', reason: 'unknown format' }
    if (input.final && session.skipped > 0) input.onSkipped(session.skipped)
    return { state: 'read', ...session }
  },
}
