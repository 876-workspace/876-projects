export type TokenCounts = {
  inputTokens: number
  cachedInputTokens: number
  cacheWriteTokens: number
  outputTokens: number
  reasoningTokens: number
}

export type TokenParts = {
  uncachedInput: number
  cachedInput: number
  cacheWrite: number
  visibleOutput: number
  reasoning: number
}

/** Input already holds the cache, and output already holds reasoning. */
export function totalTokens(
  counts: Pick<TokenCounts, 'inputTokens' | 'outputTokens'>
): number {
  return counts.inputTokens + counts.outputTokens
}

/** Parts that add up to `totalTokens`. No part is negative. */
export function tokenParts(counts: TokenCounts): TokenParts {
  const cachedInput = Math.min(counts.cachedInputTokens, counts.inputTokens)
  const cacheWrite = Math.min(
    counts.cacheWriteTokens,
    counts.inputTokens - cachedInput
  )
  const reasoning = Math.min(counts.reasoningTokens, counts.outputTokens)
  return {
    uncachedInput: counts.inputTokens - cachedInput - cacheWrite,
    cachedInput,
    cacheWrite,
    visibleOutput: counts.outputTokens - reasoning,
    reasoning,
  }
}
