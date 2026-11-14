import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export type HistoryUsageObservation = {
  source: 'history-scan'
  sourceEventId: string
  sourceFingerprint: string
  harnessKey: string
  rawModel?: string
  inputTokens: number
  cachedInputTokens: number
  cacheWriteTokens: number
  outputTokens: number
  reasoningTokens: number
  quality: 'reported'
  observedAt: number
}

export type LimitInput = {
  machineId: string
  harnessKey: string
  accountRef: string
  windowKind: 'session' | 'weekly' | 'weekly-model' | 'monthly'
  scopeModel: string | null
  usedPercent: number
  resetsAt: number | null
  observedAt: number
}

function parseTimestamp(raw: unknown): number {
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw)
    if (!Number.isNaN(parsed)) {
      return Math.floor(parsed / 1000)
    }
  } else if (typeof raw === 'number' && !Number.isNaN(raw)) {
    return raw > 1e11 ? Math.floor(raw / 1000) : Math.floor(raw)
  }
  return Math.floor(Date.now() / 1000)
}

/**
 * The limit ref of one account on one host: a salted hash of the account's own
 * identifier, so two accounts never share a ref and the id is not recoverable.
 */
export function accountRef(machineId: string, accountId: string): string {
  return createHash('sha256').update(`${machineId}\0${accountId}`).digest('hex')
}

/** The Codex account id from its auth file, or null when it cannot be read. */
export async function readCodexAccountId(
  homeDir: string
): Promise<string | null> {
  try {
    const auth = JSON.parse(
      await readFile(join(homeDir, '.codex', 'auth.json'), 'utf8')
    ) as { tokens?: { account_id?: unknown } }
    const id = auth.tokens?.account_id
    return typeof id === 'string' && id ? id : null
  } catch {
    return null
  }
}

/** A token count: absent is zero; a present value must be a non-negative integer. */
function tokenCount(raw: unknown): number | null {
  if (raw === undefined || raw === null) return 0
  return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0
    ? raw
    : null
}

export function buildFingerprint(
  machineId: string,
  harness: string,
  historyDir: string
): string {
  const dirHash = createHash('sha256').update(historyDir).digest('hex')
  return `${machineId}:${harness}:${dirHash}`
}

type RateLimitsPayload = {
  limit_id?: string
  primary?: {
    used_percent?: number
    window_minutes?: number
    resets_at?: number | null
  }
  secondary?: {
    used_percent?: number
    window_minutes?: number
    resets_at?: number | null
  }
  plan_type?: string
}

export function readCodexRollout(
  text: string,
  ctx: {
    sessionId: string
    fallbackModel?: string
    machineId: string
    accountRef: string
    fingerprint: string
    harnessKey?: string
  }
): { observations: HistoryUsageObservation[]; limits: LimitInput[] } {
  const observations: HistoryUsageObservation[] = []
  const limits: LimitInput[] = []
  const harnessKey = ctx.harnessKey ?? 'codex'
  let detectedModel: string | undefined = undefined
  let n = 0
  let lastRateLimits: RateLimitsPayload | null = null
  let lastRateLimitsObservedAt: number = Math.floor(Date.now() / 1000)

  const lines = text.split('\n')
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(trimmed) as Record<string, unknown>
    } catch {
      continue
    }
    if (!parsed || typeof parsed !== 'object') continue

    const payload =
      parsed.payload && typeof parsed.payload === 'object'
        ? (parsed.payload as Record<string, unknown>)
        : null

    if (!detectedModel) {
      if (typeof payload?.model === 'string' && payload.model) {
        detectedModel = payload.model
      } else if (typeof parsed.model === 'string' && parsed.model) {
        detectedModel = parsed.model
      }
    }

    const rawRateLimits = payload?.rate_limits ?? parsed.rate_limits
    if (rawRateLimits && typeof rawRateLimits === 'object') {
      lastRateLimits = rawRateLimits as RateLimitsPayload
      lastRateLimitsObservedAt = parseTimestamp(parsed.timestamp)
    }

    if (payload && payload.type === 'token_count') {
      const info =
        payload.info && typeof payload.info === 'object'
          ? (payload.info as Record<string, unknown>)
          : null
      const lastUsage = (info?.last_token_usage ?? payload.last_token_usage) as
        Record<string, unknown> | null | undefined
      if (!lastUsage || typeof lastUsage !== 'object') {
        continue
      }
      n++
      const observedAt = parseTimestamp(parsed.timestamp)
      const rawModel = detectedModel ?? ctx.fallbackModel
      const input = tokenCount(lastUsage.input_tokens)
      const cached = tokenCount(lastUsage.cached_input_tokens)
      const cacheWrite = tokenCount(lastUsage.cache_write_input_tokens)
      const output = tokenCount(lastUsage.output_tokens)
      const reasoning = tokenCount(lastUsage.reasoning_output_tokens)
      // One malformed reading is skipped; it must not poison the chunk it travels in.
      if (
        input === null ||
        cached === null ||
        cacheWrite === null ||
        output === null ||
        reasoning === null
      )
        continue

      observations.push({
        source: 'history-scan',
        sourceEventId: `codex:${ctx.sessionId}:${n}`,
        sourceFingerprint: ctx.fingerprint,
        harnessKey,
        ...(rawModel !== undefined ? { rawModel } : {}),
        inputTokens: input,
        cachedInputTokens: cached,
        cacheWriteTokens: cacheWrite,
        outputTokens: output,
        reasoningTokens: reasoning,
        quality: 'reported',
        observedAt,
      })
    }
  }

  if (lastRateLimits) {
    const taken = new Set<LimitInput['windowKind']>()
    const windows = [
      { window: lastRateLimits.primary, fallback: 'session' as const },
      { window: lastRateLimits.secondary, fallback: 'weekly' as const },
    ]
    for (const { window, fallback } of windows) {
      if (!window || typeof window !== 'object') continue
      const usedPercent = window.used_percent
      if (
        typeof usedPercent !== 'number' ||
        !Number.isFinite(usedPercent) ||
        usedPercent < 0 ||
        usedPercent > 100
      )
        continue
      const minutes = window.window_minutes
      const windowKind: LimitInput['windowKind'] =
        typeof minutes === 'number' && minutes > 0
          ? minutes <= 360
            ? 'session'
            : 'weekly'
          : fallback
      // Two windows of the same kind would share one key and overwrite each other.
      if (taken.has(windowKind)) continue
      taken.add(windowKind)
      limits.push({
        machineId: ctx.machineId,
        harnessKey,
        accountRef: ctx.accountRef,
        windowKind,
        scopeModel: null,
        usedPercent,
        resetsAt:
          typeof window.resets_at === 'number' &&
          Number.isInteger(window.resets_at)
            ? window.resets_at
            : null,
        observedAt: lastRateLimitsObservedAt,
      })
    }
  }

  return { observations, limits }
}

export function readClaudeSession(
  text: string,
  ctx: {
    sessionId: string
    fingerprint: string
    harnessKey?: string
  }
): { observations: HistoryUsageObservation[] } {
  const observations: HistoryUsageObservation[] = []
  const seen = new Set<string>()
  const harnessKey = ctx.harnessKey ?? 'claude-code'

  const lines = text.split('\n')
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue
    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(trimmed) as Record<string, unknown>
    } catch {
      continue
    }
    if (!parsed || typeof parsed !== 'object') continue

    const message =
      parsed.message && typeof parsed.message === 'object'
        ? (parsed.message as Record<string, unknown>)
        : null
    if (!message) continue
    const usage =
      message.usage && typeof message.usage === 'object'
        ? (message.usage as Record<string, unknown>)
        : null
    if (!usage) continue

    if (message.model === '<synthetic>') continue

    const messageId = String(message.id ?? '')
    const requestId = String(parsed.requestId ?? '')
    // Without either id the line has no stable identity: counting it would collapse
    // every such line into one observation.
    if (!messageId && !requestId) continue
    const dedupeKey = `${messageId}:${requestId}`
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)

    const observedAt = parseTimestamp(parsed.timestamp)
    const input = tokenCount(usage.input_tokens)
    const cacheRead = tokenCount(usage.cache_read_input_tokens)
    const cacheCreation = tokenCount(usage.cache_creation_input_tokens)
    const output = tokenCount(usage.output_tokens)
    if (
      input === null ||
      cacheRead === null ||
      cacheCreation === null ||
      output === null
    )
      continue

    observations.push({
      source: 'history-scan',
      sourceEventId: `claude:${ctx.sessionId}:${messageId}:${requestId}`,
      sourceFingerprint: ctx.fingerprint,
      harnessKey,
      ...(message.model ? { rawModel: String(message.model) } : {}),
      inputTokens: input + cacheRead + cacheCreation,
      cachedInputTokens: cacheRead,
      cacheWriteTokens: cacheCreation,
      outputTokens: output,
      reasoningTokens: 0,
      quality: 'reported',
      observedAt,
    })
  }

  return { observations }
}
