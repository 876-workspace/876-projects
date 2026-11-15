import { createHash } from 'node:crypto'

import { createBucketMap, windowKindFromMinutes, type BucketMap } from './buckets.js'
import { parseQuotaReset } from './quota.js'
import type { LedgerRow } from './usage-ledger.js'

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

/** A reading as sent to the shared ledger. */
export type LimitInput = LedgerRow & { observedOnMachineId: string }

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
    /** The account's instance label; limits belong to an account. */
    accountRef: string
    fingerprint: string
    harnessKey?: string
    buckets?: BucketMap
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
    const buckets = ctx.buckets ?? createBucketMap()
    const taken = new Set<string>()
    const windows = [
      { window: lastRateLimits.primary, fallback: 'five_hour' },
      { window: lastRateLimits.secondary, fallback: 'weekly' },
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
      const minutes =
        typeof window.window_minutes === 'number' && window.window_minutes > 0
          ? Math.round(window.window_minutes)
          : null
      const windowKind =
        minutes !== null ? windowKindFromMinutes(minutes) : fallback
      // Two windows of the same kind would share one key and overwrite each other.
      if (taken.has(windowKind)) continue
      taken.add(windowKind)
      const resetsAt =
        typeof window.resets_at === 'number' && Number.isInteger(window.resets_at)
          ? window.resets_at
          : null
      limits.push({
        observedOnMachineId: ctx.machineId,
        harnessKey,
        accountRef: ctx.accountRef,
        bucket: buckets.bucketOf(harnessKey, null),
        windowKind,
        windowMinutes: minutes,
        scopeModel: null,
        state:
          usedPercent >= 100 && (resetsAt === null || resetsAt > lastRateLimitsObservedAt)
            ? 'exhausted'
            : 'available',
        provenance: 'reported',
        usedPercent,
        resetsAt,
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

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

/** `5h` or `weekly` to minutes; an unrecognised window has none. */
function agyWindowMinutes(window: string): number | null {
  if (window === 'weekly') return 10080
  const hours = /^(\d+)h$/.exec(window)
  return hours ? Number(hours[1]) * 60 : null
}

/**
 * The quota table `agy -p "/usage" --output-format json` prints: groups of
 * models that share a weekly and a five-hour window, with the fraction left
 * and the reset time. It costs no tokens. A window marked `disabled` does not
 * apply while the weekly one is spent, so it is not recorded. Verified against
 * the installed CLI on 2026-11-15: `/usage` returned zero token counts.
 */
export function readAgyUsage(
  output: string,
  ctx: { account: string; buckets?: BucketMap; observedAt: number }
): LedgerRow[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(output)
  } catch {
    return []
  }
  const groups = (
    parsed as { command?: { data?: { groups?: unknown } } } | null
  )?.command?.data?.groups
  if (!Array.isArray(groups)) return []
  const buckets = ctx.buckets ?? createBucketMap()
  const rows: LedgerRow[] = []
  for (const group of groups as Array<Record<string, unknown>>) {
    const name = typeof group.name === 'string' ? group.name : ''
    // A group names the models it shares; a model's bucket comes from the map.
    const bucket = /claude|gpt/i.test(name)
      ? buckets.bucketOf('agy', 'claude-model')
      : /argon/i.test(name)
        ? buckets.bucketOf('agy', 'gemini-4-argon-model')
        : /gemini/i.test(name)
          ? buckets.bucketOf('agy', 'gemini-model')
          : slug(name)
    if (!bucket || !Array.isArray(group.buckets)) continue
    for (const entry of group.buckets as Array<Record<string, unknown>>) {
      const fraction = entry.remaining_fraction
      if (
        entry.disabled === true ||
        typeof entry.window !== 'string' ||
        typeof fraction !== 'number' ||
        !Number.isFinite(fraction)
      )
        continue
      const minutes = agyWindowMinutes(entry.window)
      const resetsAt =
        typeof entry.reset_time === 'string'
          ? Math.floor(Date.parse(entry.reset_time) / 1000)
          : null
      const description =
        typeof entry.description === 'string' ? entry.description : ''
      rows.push({
        harnessKey: 'agy',
        accountRef: ctx.account,
        bucket,
        windowKind:
          minutes !== null ? windowKindFromMinutes(minutes) : entry.window,
        windowMinutes: minutes,
        scopeModel: null,
        state: fraction <= 0 || /hit your/i.test(description) ? 'exhausted' : 'available',
        provenance: 'reported',
        usedPercent: Math.round(Math.min(1, Math.max(0, 1 - fraction)) * 1000) / 10,
        resetsAt: resetsAt !== null && Number.isFinite(resetsAt) ? resetsAt : null,
        observedAt: ctx.observedAt,
      })
    }
  }
  return rows
}

/**
 * Claude Code's `/usage` text: "Current session: 75% used · resets Nov 15,
 * 1:59am (UTC)" and one line per weekly window ("Current week (all models)",
 * "Current week (Fable)"). Verified on 2026-11-15: `claude -p /usage`
 * returned `local_command: usage`, `num_turns: 0` and zero tokens.
 */
export function readClaudeUsage(
  text: string,
  ctx: { account: string; buckets?: BucketMap; observedAt: number }
): LedgerRow[] {
  const bucket = (ctx.buckets ?? createBucketMap()).bucketOf('claude', null)
  const rows: LedgerRow[] = []
  for (const line of text.split(/\r?\n/)) {
    const match =
      /^\s*Current (session|week(?: \(([^)]+)\))?):\s*(\d+(?:\.\d+)?)%\s+used(.*)$/i.exec(
        line
      )
    if (!match) continue
    const used = Number(match[3])
    const resetsAt = parseQuotaReset(match[4] ?? '', ctx.observedAt)
    const session = match[1]!.toLowerCase() === 'session'
    const scope = match[2]?.trim()
    rows.push({
      harnessKey: 'claude',
      accountRef: ctx.account,
      bucket,
      windowKind: session ? 'five_hour' : 'weekly',
      windowMinutes: session ? 300 : 10080,
      scopeModel: !session && scope && !/^all models$/i.test(scope) ? scope.toLowerCase() : null,
      state: used >= 100 ? 'exhausted' : 'available',
      provenance: 'reported',
      usedPercent: used,
      resetsAt,
      observedAt: ctx.observedAt,
    })
  }
  return rows
}
