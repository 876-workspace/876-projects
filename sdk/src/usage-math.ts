/** Null means that nobody reported the count. It is never zero. */
export type TokenCounts = {
  inputTokens: number | null
  cachedInputTokens: number | null
  cacheWrite5mTokens: number | null
  cacheWrite1hTokens: number | null
  outputTokens: number | null
  reasoningTokens: number | null
}

export const TOKEN_COUNT_KEYS = [
  'inputTokens',
  'cachedInputTokens',
  'cacheWrite5mTokens',
  'cacheWrite1hTokens',
  'outputTokens',
  'reasoningTokens',
] as const satisfies readonly (keyof TokenCounts)[]

export type TokenParts = {
  uncachedInput: number
  cachedInput: number
  cacheWrite: number
  visibleOutput: number
  reasoning: number
}

/** The sum of what is known; null when neither is. */
export function addCounts(a: number | null, b: number | null): number | null {
  if (a === null) return b
  return b === null ? a : a + b
}

/** Adds exact decimal texts, such as amounts of one currency. */
export function addAmounts(amounts: Iterable<string>): string {
  let total = 0n
  let scale = 0
  for (const amount of amounts) {
    const [, sign, whole, fraction = ''] =
      /^(-?)(\d+)(?:\.(\d+))?$/.exec(amount) ?? []
    if (whole === undefined) throw new Error('Not a decimal amount.')
    if (fraction.length > scale) {
      total *= 10n ** BigInt(fraction.length - scale)
      scale = fraction.length
    }
    const units = BigInt(whole + fraction.padEnd(scale, '0'))
    total += sign ? -units : units
  }
  if (scale === 0) return total.toString()
  const digits = (total < 0n ? -total : total)
    .toString()
    .padStart(scale + 1, '0')
  const text = `${digits.slice(0, -scale)}.${digits.slice(-scale)}`
  return `${total < 0n ? '-' : ''}${text.replace(/\.?0+$/, '')}`
}

export function emptyTokenCounts(): TokenCounts {
  return {
    inputTokens: null,
    cachedInputTokens: null,
    cacheWrite5mTokens: null,
    cacheWrite1hTokens: null,
    outputTokens: null,
    reasoningTokens: null,
  }
}

/** Adds known counts to `into`; a count that no row reported stays null. */
export function addTokenCounts(into: TokenCounts, row: TokenCounts): void {
  for (const key of TOKEN_COUNT_KEYS) into[key] = addCounts(into[key], row[key])
}

/** Input already holds the cache, and output already holds reasoning. */
export function totalTokens(
  counts: Pick<TokenCounts, 'inputTokens' | 'outputTokens'>
): number | null {
  return addCounts(counts.inputTokens, counts.outputTokens)
}

/**
 * Parts that add up to `totalTokens`. No part is negative. A part that nobody
 * reported is 0 here, because its tokens are still inside the uncached input
 * or the visible output.
 */
export function tokenParts(counts: TokenCounts): TokenParts {
  const input = counts.inputTokens ?? 0
  const output = counts.outputTokens ?? 0
  const written =
    addCounts(counts.cacheWrite5mTokens, counts.cacheWrite1hTokens) ?? 0
  const cachedInput = Math.min(counts.cachedInputTokens ?? 0, input)
  const cacheWrite = Math.min(written, input - cachedInput)
  const reasoning = Math.min(counts.reasoningTokens ?? 0, output)
  return {
    uncachedInput: input - cachedInput - cacheWrite,
    cachedInput,
    cacheWrite,
    visibleOutput: output - reasoning,
    reasoning,
  }
}
