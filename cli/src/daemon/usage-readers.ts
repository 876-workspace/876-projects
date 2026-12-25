import { createHash } from 'node:crypto'
import { z } from 'zod'

import {
  createBucketMap,
  windowKindFromMinutes,
  type BucketMap,
} from './buckets.js'
import {
  normalizeAgyTier,
  normalizeCodexPlan,
  normalizeGrokPlan,
  type DetectedPlan,
} from './plan-label.js'
import { parseQuotaReset } from './quota.js'
import type { LimitConfidence } from '@876/projects/usage-ledger'
import type { LedgerRow } from './usage-ledger.js'
import {
  readT3UsageWindows,
  type T3UsageWindowSource,
} from './t3-usage-source.js'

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
    /** Canonical account ref; limits belong to an account. */
    accountRef: string
    fingerprint: string
    harnessKey?: string
    buckets?: BucketMap
    confidence?: LimitConfidence
  }
): {
  observations: HistoryUsageObservation[]
  limits: LimitInput[]
  planType: string | null
} {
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
        typeof window.resets_at === 'number' &&
        Number.isInteger(window.resets_at)
          ? window.resets_at
          : null
      const rawLimitId = (lastRateLimits as { limit_id?: unknown }).limit_id
      limits.push({
        observedOnMachineId: ctx.machineId,
        harnessKey,
        accountRef: ctx.accountRef,
        bucket: buckets.bucketOf(harnessKey, null),
        windowKind,
        windowMinutes: minutes,
        scope: 'account',
        rawId: typeof rawLimitId === 'string' && rawLimitId ? rawLimitId : null,
        scopeModel: null,
        unit: 'percent',
        used: usedPercent,
        limit: 100,
        state: usedPercent >= 100 ? 'exhausted' : 'available',
        provenance: 'reported',
        confidence: ctx.confidence ?? 'high',
        usedPercent,
        resetsAt,
        observedAt: lastRateLimitsObservedAt,
      })
    }
  }

  return {
    observations,
    limits,
    planType: normalizeCodexPlan(lastRateLimits?.plan_type),
  }
}

const GROK_PRINCIPAL_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/

/**
 * The principal a Grok auth answer names. A team principal is the team id.
 * Email, name and picture are ignored.
 */
export function grokPrincipalId(result: unknown): string | null {
  if (!result || typeof result !== 'object') return null
  const record = result as Record<string, unknown>
  const type =
    typeof record.principalType === 'string'
      ? record.principalType.trim().toLowerCase()
      : ''
  const chosen = type === 'team' ? record.teamId : record.principalId
  if (typeof chosen !== 'string') return null
  const id = chosen.trim()
  return GROK_PRINCIPAL_RE.test(id) ? id : null
}

export type GrokBillingRead =
  | { ok: true; row: LedgerRow; plan: DetectedPlan | null }
  | { ok: false; message: string }

/** One weekly (or other) credit window from `_x.ai/billing`. Prepaid balance is omitted. */
export function readGrokBilling(
  result: unknown,
  ctx: {
    accountRef: string
    observedAt: number
    confidence?: LimitConfidence
    buckets?: BucketMap
  }
): GrokBillingRead {
  if (!result || typeof result !== 'object')
    return {
      ok: false,
      message: 'The billing response had an unexpected shape',
    }
  const record = result as Record<string, unknown>
  const config =
    record.config && typeof record.config === 'object'
      ? (record.config as Record<string, unknown>)
      : null
  const usedPercent = config?.creditUsagePercent
  if (
    typeof usedPercent !== 'number' ||
    !Number.isFinite(usedPercent) ||
    usedPercent < 0
  )
    return { ok: false, message: 'The billing response had no usage percent' }
  const period =
    config?.currentPeriod && typeof config.currentPeriod === 'object'
      ? (config.currentPeriod as Record<string, unknown>)
      : null
  const start =
    typeof period?.start === 'string' ? Date.parse(period.start) : NaN
  const end = typeof period?.end === 'string' ? Date.parse(period.end) : NaN
  const resetsAt = Number.isFinite(end) ? Math.floor(end / 1000) : null
  const weekly = period?.type === 'USAGE_PERIOD_TYPE_WEEKLY'
  let windowKind = 'unknown'
  let windowMinutes: number | null = null
  if (weekly) {
    windowKind = 'weekly'
    windowMinutes = 10080
  } else if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
    windowMinutes = Math.max(1, Math.round((end - start) / 60_000))
    windowKind = windowKindFromMinutes(windowMinutes)
  }
  const buckets = ctx.buckets ?? createBucketMap()
  const planLabel = normalizeGrokPlan(record.subscription_tier)
  return {
    ok: true,
    plan: planLabel ? { label: planLabel, source: 'grok-billing' } : null,
    row: {
      harnessKey: 'grok',
      accountRef: ctx.accountRef,
      bucket: buckets.bucketOf('grok', null),
      windowKind,
      windowMinutes,
      scope: 'account',
      rawId: 'grok-weekly',
      scopeModel: null,
      unit: 'percent',
      used: usedPercent,
      limit: 100,
      state: usedPercent >= 100 ? 'exhausted' : 'available',
      provenance: 'reported',
      confidence: ctx.confidence ?? 'high',
      usedPercent,
      resetsAt,
      observedAt: ctx.observedAt,
    },
  }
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

function parseAgyUsageJson(output: string): Record<string, unknown> | null {
  for (const text of [output, ...output.split(/\r?\n/).reverse()]) {
    if (!text.trimStart().startsWith('{')) continue
    try {
      const parsed: unknown = JSON.parse(text)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        continue
      const record = parsed as Record<string, unknown>
      const command =
        record.command &&
        typeof record.command === 'object' &&
        !Array.isArray(record.command)
          ? (record.command as Record<string, unknown>)
          : null
      const data =
        command?.data &&
        typeof command.data === 'object' &&
        !Array.isArray(command.data)
          ? (command.data as Record<string, unknown>)
          : null
      if (Array.isArray(data?.groups)) return record
    } catch {
      // The harness may print non-protocol logs around its JSON response.
    }
  }
  return null
}

function extractAgyTierCandidate(value: unknown): string | null {
  const direct = normalizeAgyTier(value)
  if (direct) return direct
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>
    for (const key of ['tier', 'plan', 'name', 'id']) {
      const nested = normalizeAgyTier(record[key])
      if (nested) return nested
    }
  }
  return null
}

/** Normalized Antigravity plan tier (`free`, `pro`, `ultra`) from `/usage` JSON output, or null. */
export function readAgyTier(output: string): string | null {
  const parsed = parseAgyUsageJson(output)
  if (!parsed) return null
  const command = parsed.command as Record<string, unknown>
  const data = command.data as Record<string, unknown>
  const keys = [
    'tier',
    'user_tier',
    'userTier',
    'plan',
    'plan_tier',
    'planTier',
    'plan_type',
    'planType',
    'subscription_tier',
    'subscriptionTier',
  ]
  for (const container of [data, command, parsed]) {
    for (const key of keys) {
      const label = extractAgyTierCandidate(container[key])
      if (label) return label
    }
  }
  return null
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
  ctx: {
    accountRef: string
    buckets?: BucketMap
    observedAt: number
    confidence?: LimitConfidence
  }
): LedgerRow[] {
  const parsed = parseAgyUsageJson(output)
  const groups = (
    parsed?.command as
      { data?: { groups?: Array<Record<string, unknown>> } } | undefined
  )?.data?.groups
  if (!groups) return []
  const buckets = ctx.buckets ?? createBucketMap()
  const rows: LedgerRow[] = []
  for (const group of groups) {
    const name = typeof group.name === 'string' ? group.name : ''
    // A group names the models it shares; a model's bucket comes from the map.
    const namedBucket = /argon|gemini.pro.orchestrator/i.test(name)
      ? buckets.bucketOf('agy', 'gemini-4-argon-model')
      : /claude|gpt/i.test(name)
        ? buckets.bucketOf('agy', 'claude-model')
        : /gemini/i.test(name)
          ? buckets.bucketOf('agy', 'gemini-model')
          : null
    if (!Array.isArray(group.buckets)) continue
    for (const entry of group.buckets as Array<Record<string, unknown>>) {
      const rawId = typeof entry.id === 'string' && entry.id ? entry.id : null
      const bucket =
        namedBucket ??
        (rawId && /^(3p|claude|gpt)-/i.test(rawId)
          ? buckets.bucketOf('agy', 'claude-model')
          : rawId && /^gemini-/i.test(rawId)
            ? buckets.bucketOf('agy', 'gemini-model')
            : slug(name))
      if (!bucket) continue
      const fraction = entry.remaining_fraction
      if (
        entry.disabled === true ||
        typeof entry.window !== 'string' ||
        typeof fraction !== 'number' ||
        !Number.isFinite(fraction)
      )
        continue
      const minutes = agyWindowMinutes(entry.window)
      const parsedReset =
        typeof entry.reset_time === 'string' && entry.reset_time
          ? Math.floor(Date.parse(entry.reset_time) / 1000)
          : null
      const resetsAt =
        parsedReset !== null && Number.isFinite(parsedReset) && parsedReset > 0
          ? parsedReset
          : null
      const description =
        typeof entry.description === 'string' ? entry.description : ''
      const usedPercent =
        Math.round(Math.min(1, Math.max(0, 1 - fraction)) * 1000) / 10
      rows.push({
        harnessKey: 'agy',
        accountRef: ctx.accountRef,
        bucket,
        windowKind:
          minutes !== null ? windowKindFromMinutes(minutes) : entry.window,
        windowMinutes: minutes,
        scope: 'model_family',
        rawId,
        scopeModel: null,
        unit: 'percent',
        used: usedPercent,
        limit: 100,
        state:
          fraction <= 0 || /hit your/i.test(description)
            ? 'exhausted'
            : 'available',
        provenance: 'reported',
        confidence: ctx.confidence ?? 'high',
        usedPercent,
        resetsAt,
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
  ctx: {
    accountRef: string
    buckets?: BucketMap
    observedAt: number
    confidence?: LimitConfidence
  }
): LedgerRow[] {
  const clean = claudeUsageText(text)
  const bucket = (ctx.buckets ?? createBucketMap()).bucketOf('claude', null)
  const rows: LedgerRow[] = []
  for (const line of clean.split(/\r?\n/)) {
    const match =
      /^\s*Current (session|week(?: \(([^)]+)\))?):\s*(\d+(?:\.\d+)?)%\s+used(.*)$/i.exec(
        line
      )
    if (!match) continue
    const used = Number(match[3])
    if (!Number.isFinite(used) || used < 0 || used > 100) continue
    const resetsAt = parseQuotaReset(match[4] ?? '', ctx.observedAt)
    const session = match[1]!.toLowerCase() === 'session'
    const scopeLabel = match[2]?.trim()
    const scopeModel =
      !session && scopeLabel && !/^all models$/i.test(scopeLabel)
        ? scopeLabel.toLowerCase()
        : null
    rows.push({
      harnessKey: 'claude',
      accountRef: ctx.accountRef,
      bucket,
      windowKind: session ? 'five_hour' : 'weekly',
      windowMinutes: session ? 300 : 10080,
      scope: scopeModel ? 'model_family' : 'account',
      rawId: null,
      scopeModel,
      unit: 'percent',
      used,
      limit: 100,
      state: used >= 100 ? 'exhausted' : 'available',
      provenance: 'reported',
      confidence: ctx.confidence ?? 'high',
      usedPercent: used,
      resetsAt,
      observedAt: ctx.observedAt,
    })
  }
  return rows
}

/** Claude Code's JSON result body, ANSI removed. */
function claudeUsageText(text: string): string {
  let body = text
  if (body.trimStart().startsWith('{')) {
    try {
      const parsed = JSON.parse(body) as { result?: unknown }
      if (typeof parsed.result === 'string') body = parsed.result
    } catch {
      // plain text output
    }
  }
  return body.replace(/\u001b\[[0-9;]*[a-zA-Z]/g, '')
}

/**
 * A successful Claude Code usage answer with no limit lines is still a
 * report: either the subscription header or the notice that the plan ended.
 */
export function isClaudeUsageReport(text: string): boolean {
  const clean = claudeUsageText(text).replace(/\s+/g, ' ').trim().toLowerCase()
  return (
    clean.includes(
      'you are currently using your subscription to power your claude code usage'
    ) || /claude code (?:can't|can’t) use your claude subscription/.test(clean)
  )
}

export type OpenRouterKeyResponse = {
  data?: {
    id?: string
    name?: string
    label?: string
    limit?: number | null
    limit_remaining?: number | null
    limit_reset?: string | null
    usage?: number
    usage_daily?: number
    usage_weekly?: number
    usage_monthly?: number
    is_free_tier?: boolean
    free_model_daily_requests?: {
      limit?: number
      used?: number
      remaining?: number
    } | null
  }
}

export type OpenRouterCreditsResponse = {
  data?: {
    total_credits?: number
    total_usage?: number
  }
}

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1'
const VERCEL_GATEWAY_BASE_URL = 'https://ai-gateway.vercel.sh/v1'

/** "Token Pass" when the response carries a pass; "AI Gateway credits" when it does not. */
export type VercelGatewayPassLabel = 'Token Pass' | 'AI Gateway credits'

export type VercelGatewayUsageResult = {
  rows: LimitInput[]
  passLabel: VercelGatewayPassLabel
  /**
   * True only when the HTTP response was ok and its body parsed. Then `rows`
   * is everything the gateway reports, even when empty; otherwise nothing was
   * learned and no earlier reading may be cleared.
   */
  ok: boolean
}

/**
 * `GET /v1/credits`. Amounts are decimal strings in USD. `balance` is prepaid
 * credit, `token_pass.remaining` the monthly allowance, `token_pass.window` the
 * rolling window and `total_used` everything the key has spent. They are never
 * combined.
 */
const vercelGatewayCreditsSchema = z.object({
  balance: z.string().nullish(),
  total_used: z.string().nullish(),
  token_pass: z
    .looseObject({
      granted: z.string().nullish(),
      remaining: z.string().nullish(),
      resets_at: z.string().nullish(),
      window: z
        .looseObject({
          limit: z.string().nullish(),
          used: z.string().nullish(),
          resets_at: z.string().nullish(),
          started_at: z.string().nullish(),
        })
        .nullish(),
    })
    .nullish(),
})

function finiteAmount(raw: string | undefined | null): number | null {
  if (raw === undefined || raw === null || raw.trim() === '') return null
  const value = Number(raw)
  return Number.isFinite(value) ? value : null
}

const DECIMAL_AMOUNT = /^-?\d+(?:\.\d+)?$/

/**
 * `a - b` for two decimal strings, exact: float subtraction of 5 and 4.99996
 * would leave noise far below the response's own precision. Null when either
 * is missing or not a plain decimal.
 */
function decimalDifference(
  a: string | null | undefined,
  b: string | null | undefined
): number | null {
  const left = a?.trim()
  const right = b?.trim()
  if (
    !left ||
    !right ||
    !DECIMAL_AMOUNT.test(left) ||
    !DECIMAL_AMOUNT.test(right)
  )
    return null
  const places = Math.max(
    left.split('.')[1]?.length ?? 0,
    right.split('.')[1]?.length ?? 0
  )
  const scaled = (value: string) => {
    const [whole = '0', fraction = ''] = value.replace('-', '').split('.')
    const units = BigInt(whole + fraction.padEnd(places, '0'))
    return value.startsWith('-') ? -units : units
  }
  const result = Number(scaled(left) - scaled(right)) / 10 ** places
  return Number.isFinite(result) ? result : null
}

function resetTimeSeconds(raw: string | null | undefined): number | null {
  if (!raw) return null
  const parsed = Date.parse(raw)
  return Number.isNaN(parsed) ? null : Math.floor(parsed / 1000)
}

/**
 * The window's length. With no active window the gateway gives neither
 * `started_at` nor `resets_at`; a Token Pass window is a fixed 5 hours that
 * starts on the next featured-model request
 * (https://vercel.com/docs/ai-gateway/token-pass). Otherwise the length comes
 * from the response's own two times, and a span it gives only half of,
 * unreadably or backwards is `unknown`. 300, 1440 and 10080 minutes use the
 * ledger's well-known names.
 */
function vercelGatewayWindow(window: {
  started_at?: string | null
  resets_at?: string | null
}): { windowKind: string; windowMinutes: number | null } {
  if (window.started_at == null && window.resets_at == null)
    return { windowKind: 'five_hour', windowMinutes: 300 }
  const startedAt = resetTimeSeconds(window.started_at)
  const resetsAt = resetTimeSeconds(window.resets_at)
  if (startedAt === null || resetsAt === null || resetsAt <= startedAt)
    return { windowKind: 'unknown', windowMinutes: null }
  const windowMinutes = Math.round((resetsAt - startedAt) / 60)
  const windowKind =
    windowMinutes === 300
      ? 'five_hour'
      : windowMinutes === 1440
        ? 'daily'
        : windowMinutes === 10080
          ? 'weekly'
          : `window_${windowMinutes}m`
  return { windowKind, windowMinutes }
}

/** Used over limit as a percentage, unrounded; formatting rounds. */
function gatewayPercent(
  used: number | null,
  limit: number | null
): number | null {
  if (used === null || limit === null || limit <= 0) return null
  return Math.min(100, Math.max(0, (used / limit) * 100))
}

/**
 * Reads Vercel AI Gateway credits using the key in `env[input.apiKeyEnv]`.
 * Never persists or logs the API key.
 */
async function readVercelGatewayUsageResult(input: {
  machineId: string
  accountRef: string
  apiKeyEnv: string
  harnessKey?: string
  bucket?: string
  env?: Record<string, string | undefined>
  observedAt?: number
  confidence?: LimitConfidence
  fetch?: typeof fetch
  baseUrl?: string
  signal?: AbortSignal
}): Promise<VercelGatewayUsageResult> {
  const none: VercelGatewayUsageResult = {
    rows: [],
    passLabel: 'AI Gateway credits',
    ok: false,
  }
  const apiKey = (input.env ?? process.env)[input.apiKeyEnv]?.trim()
  if (!apiKey) return none
  const fetcher = input.fetch ?? globalThis.fetch
  const baseUrl = (input.baseUrl ?? VERCEL_GATEWAY_BASE_URL).replace(/\/+$/, '')
  const observedAt = input.observedAt ?? Math.floor(Date.now() / 1000)
  const harnessKey = input.harnessKey ?? 'vercel-ai-gateway'
  const bucket = input.bucket ?? 'vercel-gateway'
  const confidence = input.confidence ?? 'high'

  const response = await fetcher(`${baseUrl}/credits`, {
    headers: {
      authorization: `Bearer ${apiKey}`,
      accept: 'application/json',
    },
    signal: input.signal,
  }).catch(() => null)
  if (!response?.ok) return none
  const parsed = vercelGatewayCreditsSchema.safeParse(
    await response.json().catch(() => null)
  )
  if (!parsed.success) return none
  const payload = parsed.data
  const limits: LimitInput[] = []
  const add = (row: {
    rawId: string
    bucket: string
    windowKind: string
    windowMinutes: number | null
    used: number | null
    limit: number | null
    resetsAt: number | null
    state: 'exhausted' | 'available'
  }) => {
    limits.push({
      observedOnMachineId: input.machineId,
      harnessKey,
      accountRef: input.accountRef,
      bucket: row.bucket,
      windowKind: row.windowKind,
      windowMinutes: row.windowMinutes,
      scope: 'account',
      rawId: row.rawId,
      scopeModel: null,
      unit: 'usd',
      used: row.used,
      limit: row.limit,
      usedPercent: gatewayPercent(row.used, row.limit),
      state: row.state,
      provenance: 'reader',
      confidence,
      resetsAt: row.resetsAt,
      observedAt,
    })
  }

  const tokenPass = payload.token_pass
  if (tokenPass) {
    const window = tokenPass.window
    const windowUsed = finiteAmount(window?.used)
    const windowLimit = finiteAmount(window?.limit)
    if (window && (windowUsed !== null || windowLimit !== null)) {
      const named = vercelGatewayWindow(window)
      add({
        rawId: 'vercel-gateway:window',
        bucket,
        windowKind: named.windowKind,
        windowMinutes: named.windowMinutes,
        used: windowUsed,
        limit: windowLimit,
        resetsAt: resetTimeSeconds(window.resets_at),
        state:
          windowUsed !== null &&
          windowLimit !== null &&
          windowUsed >= windowLimit
            ? 'exhausted'
            : 'available',
      })
    }
    const granted = finiteAmount(tokenPass.granted)
    const remaining = finiteAmount(tokenPass.remaining)
    const used = decimalDifference(tokenPass.granted, tokenPass.remaining)
    if (granted !== null || remaining !== null) {
      add({
        rawId: 'vercel-gateway:pass',
        bucket: `${bucket}:pass`,
        windowKind: 'monthly',
        windowMinutes: null,
        used,
        limit: granted,
        resetsAt: resetTimeSeconds(tokenPass.resets_at),
        state: remaining !== null && remaining <= 0 ? 'exhausted' : 'available',
      })
    }
  }

  // Prepaid credit: the amount left sits in `limit`; nothing says what was bought.
  const balance = finiteAmount(payload.balance)
  if (balance !== null) {
    add({
      rawId: 'vercel-gateway:balance',
      bucket: `${bucket}:balance`,
      windowKind: 'balance',
      windowMinutes: null,
      used: null,
      limit: balance,
      resetsAt: null,
      state: 'available',
    })
  }
  const totalUsed = finiteAmount(payload.total_used)
  if (totalUsed !== null) {
    add({
      rawId: 'vercel-gateway:total',
      bucket: `${bucket}:total`,
      windowKind: 'total_used',
      windowMinutes: null,
      used: totalUsed,
      limit: null,
      resetsAt: null,
      state: 'available',
    })
  }
  return {
    rows: limits,
    passLabel: tokenPass ? 'Token Pass' : 'AI Gateway credits',
    ok: true,
  }
}

export async function readVercelGatewayUsage(input: {
  machineId: string
  accountRef: string
  apiKeyEnv: string
  harnessKey?: string
  bucket?: string
  env?: Record<string, string | undefined>
  observedAt?: number
  confidence?: LimitConfidence
  fetch?: typeof fetch
  baseUrl?: string
  signal?: AbortSignal
}): Promise<LimitInput[]> {
  return (await readVercelGatewayUsageResult(input)).rows
}

function openRouterResetSeconds(
  value: string | null | undefined,
  observedAt = Math.floor(Date.now() / 1000)
): number | null {
  if (!value) return null
  const normalized = value.trim().toLowerCase()
  if (
    normalized === 'daily' ||
    normalized === 'weekly' ||
    normalized === 'monthly'
  ) {
    const nowDate = new Date(observedAt * 1000)
    if (normalized === 'daily') {
      return Math.floor(
        Date.UTC(
          nowDate.getUTCFullYear(),
          nowDate.getUTCMonth(),
          nowDate.getUTCDate() + 1
        ) / 1000
      )
    }
    if (normalized === 'weekly') {
      const day = nowDate.getUTCDay()
      const daysUntilMonday = day === 0 ? 1 : 8 - day
      return Math.floor(
        Date.UTC(
          nowDate.getUTCFullYear(),
          nowDate.getUTCMonth(),
          nowDate.getUTCDate() + daysUntilMonday
        ) / 1000
      )
    }
    return Math.floor(
      Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth() + 1, 1) / 1000
    )
  }
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null
}

function openRouterWindowKind(limitReset: string | null | undefined): {
  windowKind: string
  windowMinutes: number | null
} {
  switch (limitReset?.toLowerCase()) {
    case 'daily':
      return { windowKind: 'daily', windowMinutes: 1440 }
    case 'weekly':
      return { windowKind: 'weekly', windowMinutes: 10080 }
    case 'monthly':
      return { windowKind: 'monthly', windowMinutes: 43200 }
    default:
      return { windowKind: 'balance', windowMinutes: null }
  }
}

function percentFromAmounts(
  used: number | null,
  limit: number | null
): number | null {
  if (used === null || limit === null || limit <= 0) return null
  return Math.round(Math.min(100, Math.max(0, (used / limit) * 100)) * 10) / 10
}

/**
 * Reads OpenRouter key budget, free-tier daily quota, and account credits from
 * the official OpenRouter API using the key in `env[input.apiKeyEnv]`. Never
 * persists or logs the API key.
 */
export async function readOpenRouterUsage(input: {
  machineId: string
  accountRef: string
  apiKeyEnv: string
  harnessKey?: string
  bucket?: string
  env?: Record<string, string | undefined>
  observedAt?: number
  confidence?: LimitConfidence
  fetch?: typeof fetch
  baseUrl?: string
}): Promise<LimitInput[]> {
  const apiKey = (input.env ?? process.env)[input.apiKeyEnv]?.trim()
  if (!apiKey) return []
  const fetcher = input.fetch ?? globalThis.fetch
  const baseUrl = (input.baseUrl ?? OPENROUTER_BASE_URL).replace(/\/+$/, '')
  const observedAt = input.observedAt ?? Math.floor(Date.now() / 1000)
  const harnessKey = input.harnessKey ?? 'openrouter'
  const bucket = input.bucket ?? 'openrouter'
  const confidence = input.confidence ?? 'high'
  const headers = {
    authorization: `Bearer ${apiKey}`,
    accept: 'application/json',
  }

  const limits: LimitInput[] = []

  const keyRes = await fetcher(`${baseUrl}/key`, { headers }).catch(() => null)
  if (keyRes?.ok) {
    const body = (await keyRes
      .json()
      .catch(() => null)) as OpenRouterKeyResponse | null
    const data = body?.data
    if (data && typeof data === 'object') {
      const limit =
        typeof data.limit === 'number' && Number.isFinite(data.limit)
          ? data.limit
          : null
      const remaining =
        typeof data.limit_remaining === 'number' &&
        Number.isFinite(data.limit_remaining)
          ? data.limit_remaining
          : null
      const usage =
        typeof data.usage === 'number' && Number.isFinite(data.usage)
          ? data.usage
          : limit !== null && remaining !== null
            ? Math.max(0, limit - remaining)
            : null
      if (limit !== null || remaining !== null) {
        const { windowKind, windowMinutes } = openRouterWindowKind(
          data.limit_reset
        )
        const resetsAt = openRouterResetSeconds(data.limit_reset, observedAt)
        const exhausted =
          (remaining !== null && remaining <= 0) ||
          (limit !== null && usage !== null && usage >= limit)
        limits.push({
          observedOnMachineId: input.machineId,
          harnessKey,
          accountRef: input.accountRef,
          bucket,
          windowKind,
          windowMinutes,
          scope: 'account',
          rawId: 'openrouter:key',
          scopeModel: null,
          unit: 'usd',
          used: usage,
          limit,
          usedPercent: percentFromAmounts(usage, limit),
          state: exhausted ? 'exhausted' : 'available',
          provenance: 'reader',
          confidence,
          resetsAt,
          observedAt,
        })
      }

      const freeDaily = data.free_model_daily_requests
      if (freeDaily && typeof freeDaily === 'object') {
        const freeLimit =
          typeof freeDaily.limit === 'number' &&
          Number.isFinite(freeDaily.limit)
            ? freeDaily.limit
            : null
        const freeRemaining =
          typeof freeDaily.remaining === 'number' &&
          Number.isFinite(freeDaily.remaining)
            ? freeDaily.remaining
            : null
        const freeUsed =
          typeof freeDaily.used === 'number' && Number.isFinite(freeDaily.used)
            ? freeDaily.used
            : freeLimit !== null && freeRemaining !== null
              ? Math.max(0, freeLimit - freeRemaining)
              : null
        if (freeLimit !== null || freeUsed !== null) {
          const exhausted =
            (freeRemaining !== null && freeRemaining <= 0) ||
            (freeLimit !== null && freeUsed !== null && freeUsed >= freeLimit)
          limits.push({
            observedOnMachineId: input.machineId,
            harnessKey,
            accountRef: input.accountRef,
            bucket: `${bucket}:free`,
            windowKind: 'daily',
            windowMinutes: 1440,
            scope: 'model_family',
            rawId: 'openrouter:free_daily',
            scopeModel: ':free',
            unit: 'requests',
            used: freeUsed,
            limit: freeLimit,
            usedPercent: percentFromAmounts(freeUsed, freeLimit),
            state: exhausted ? 'exhausted' : 'available',
            provenance: 'reader',
            confidence,
            resetsAt: null,
            observedAt,
          })
        }
      }
    }
  }

  const creditsRes = await fetcher(`${baseUrl}/credits`, { headers }).catch(
    () => null
  )
  if (creditsRes?.ok) {
    const body = (await creditsRes
      .json()
      .catch(() => null)) as OpenRouterCreditsResponse | null
    const totalCredits = body?.data?.total_credits
    const totalUsage = body?.data?.total_usage
    if (
      typeof totalCredits === 'number' &&
      Number.isFinite(totalCredits) &&
      typeof totalUsage === 'number' &&
      Number.isFinite(totalUsage)
    ) {
      limits.push({
        observedOnMachineId: input.machineId,
        harnessKey,
        accountRef: input.accountRef,
        bucket,
        windowKind: 'credits',
        windowMinutes: null,
        scope: 'account',
        rawId: 'openrouter:credits',
        scopeModel: null,
        unit: 'usd',
        used: totalUsage,
        limit: totalCredits,
        usedPercent: percentFromAmounts(totalUsage, totalCredits),
        state:
          totalCredits > 0 && totalUsage >= totalCredits
            ? 'exhausted'
            : 'available',
        provenance: 'reader',
        confidence,
        resetsAt: null,
        observedAt,
      })
    }
  }

  return limits
}

/** Optional reader pipeline entry uniting external T3 sources and API key readers. */
export async function readOptionalAccountUsage(input: {
  machineId: string
  accountRef: string
  harnessKey: string
  confidence?: LimitConfidence
  apiKeyEnv?: string | null
  usageSource?: string | null
  t3InstanceId?: string | null
  t3Source?: T3UsageWindowSource
  env?: Record<string, string | undefined>
  observedAt?: number
  fetch?: typeof fetch
  signal?: AbortSignal
}): Promise<LimitInput[]> {
  const readings: LimitInput[] = []
  if (input.t3InstanceId && input.t3Source) {
    readings.push(
      ...(await readT3UsageWindows(input.t3Source, {
        machineId: input.machineId,
        accountRef: input.accountRef,
        harnessKey: input.harnessKey,
        t3InstanceId: input.t3InstanceId,
        confidence: input.confidence,
        signal: input.signal,
      }))
    )
  }
  if (input.apiKeyEnv && input.harnessKey === 'openrouter') {
    readings.push(
      ...(await readOpenRouterUsage({
        machineId: input.machineId,
        accountRef: input.accountRef,
        apiKeyEnv: input.apiKeyEnv,
        harnessKey: input.harnessKey,
        env: input.env,
        observedAt: input.observedAt,
        confidence: input.confidence,
        fetch: input.fetch,
      }))
    )
  }
  if (input.apiKeyEnv && input.usageSource === 'vercel-ai-gateway') {
    readings.push(
      ...(await readVercelGatewayUsage({
        machineId: input.machineId,
        accountRef: input.accountRef,
        apiKeyEnv: input.apiKeyEnv,
        harnessKey: input.harnessKey,
        env: input.env,
        observedAt: input.observedAt,
        confidence: input.confidence,
        fetch: input.fetch,
        signal: input.signal,
      }))
    )
  }
  return readings
}

export async function readVercelGatewayUsageWithLabel(input: {
  machineId: string
  accountRef: string
  apiKeyEnv: string
  harnessKey?: string
  env?: Record<string, string | undefined>
  observedAt?: number
  confidence?: LimitConfidence
  fetch?: typeof fetch
  signal?: AbortSignal
}): Promise<VercelGatewayUsageResult> {
  return readVercelGatewayUsageResult(input)
}

export type { T3UsageWindowSource, T3UsageWindow } from './t3-usage-source.js'
