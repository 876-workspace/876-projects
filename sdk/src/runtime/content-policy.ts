/**
 * Content/privacy tiers (§15). The flight recorder defaults to Tier 0
 * metadata: prompt text, private reasoning, raw tool arguments/outputs,
 * and terminal transcript bodies are never persisted. Disallowed content
 * is omitted before persistence; omission counts stay visible so silent
 * data loss is detectable. Private reasoning is never ingested at any
 * tier, so no higher tier can re-admit it through this path.
 */

const FORBIDDEN_KEY_PATTERN =
  /prompt|reasoning|chain[-_]?of[-_]?thought|thought|tool[-_]?arg|argument|tool[-_]?output|raw[-_]?output|stdout|stderr|transcript|message|content|input|output|body|text|payload|diff[-_]?body|patch/i

/** Exact keys that are always metadata-safe even when broadly named. */
const SAFE_EXACT_KEYS: ReadonlySet<string> = new Set([
  'toolName',
  'tool_name',
  'model',
  'status',
  'durationMs',
  'duration_ms',
  'exitCode',
  'exit_code',
  'commandCategory',
  'command_category',
  'approvalState',
  'approval_state',
  'filePaths',
  'file_paths',
  'tokensIn',
  'tokens_in',
  'tokensOut',
  'tokens_out',
  'tokensCached',
  'tokens_cached',
  'inputTokens',
  'input_tokens',
  'outputTokens',
  'output_tokens',
  'cachedTokens',
  'cached_tokens',
  'cacheReadTokens',
  'cache_read_tokens',
  'reasoningTokens',
  'reasoning_tokens',
  'finalMessageChars',
  'final_message_chars',
  'latencyMs',
  'latency_ms',
  'costUsd',
  'cost_usd',
  'itemType',
  'item_type',
  'eventType',
  'event_type',
  'observerInstanceId',
  'observer_instance_id',
  'provenance',
  'source',
  'kind',
  'title',
])

export const TIER0_MAX_ATTRIBUTE_BYTES = 8 * 1024
export const TIER0_MAX_ATTRIBUTES_BYTES = 64 * 1024

export type Tier0ScrubResult = {
  attributes: Record<string, unknown>
  omitted: string[]
}

const textEncoder = new TextEncoder()

function byteSize(value: unknown): number {
  return textEncoder.encode(JSON.stringify(value) ?? '').byteLength
}

function isForbiddenKey(key: string): boolean {
  if (SAFE_EXACT_KEYS.has(key)) return false
  return FORBIDDEN_KEY_PATTERN.test(key)
}

const MAX_SAFE_FILE_PATHS = 20
const MAX_SAFE_FILE_PATH_CHARS = 200

function isSafeFilePaths(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_SAFE_FILE_PATHS &&
    value.every(
      (entry) =>
        typeof entry === 'string' && entry.length <= MAX_SAFE_FILE_PATH_CHARS
    )
  )
}

/**
 * Scrub one attribute map to Tier 0. Forbidden keys and oversized
 * values are omitted (not truncated: truncation could keep a prefix of
 * private content while looking complete). Returns what was dropped.
 */
export function scrubToTier0(
  attributes: Record<string, unknown>
): Tier0ScrubResult {
  const kept: Record<string, unknown> = {}
  const omitted: string[] = []
  let totalBytes = 0

  for (const [key, value] of Object.entries(attributes)) {
    if (isForbiddenKey(key)) {
      omitted.push(key)
      continue
    }
    if (value != null && typeof value === 'object') {
      if (!(key === 'filePaths' && isSafeFilePaths(value))) {
        omitted.push(key)
        continue
      }
    }
    const size = byteSize(value)
    if (size > TIER0_MAX_ATTRIBUTE_BYTES) {
      omitted.push(key)
      continue
    }
    if (totalBytes + size > TIER0_MAX_ATTRIBUTES_BYTES) {
      omitted.push(key)
      continue
    }
    totalBytes += size
    kept[key] = value
  }

  return { attributes: kept, omitted }
}

/** Predicate form for fixture tests proving Tier 0 stores no content. */
export function isTier0Clean(attributes: Record<string, unknown>): boolean {
  return scrubToTier0(attributes).omitted.length === 0
}
