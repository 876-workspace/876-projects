import type { TapAttributes } from '@876/projects/runtime/tap'

function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

/**
 * Token attributes of one Claude message. Claude reports `input_tokens` without
 * the cache; `tokensIn` holds cache reads and writes too, as for every harness.
 */
export function claudeTokenAttributes(
  usage: Record<string, unknown>
): TapAttributes {
  const uncached = count(usage.input_tokens)
  const cached = count(usage.cache_read_input_tokens)
  const written = count(usage.cache_creation_input_tokens)
  const tokensOut = count(usage.output_tokens)
  return {
    ...(uncached !== undefined
      ? { tokensIn: uncached + (cached ?? 0) + (written ?? 0) }
      : {}),
    ...(tokensOut !== undefined ? { tokensOut } : {}),
    ...(cached !== undefined ? { tokensCached: cached } : {}),
  }
}
