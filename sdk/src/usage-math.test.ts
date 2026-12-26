import { describe, expect, it } from 'vitest'
import { addAmounts, tokenParts, totalTokens } from './usage-math.js'

describe('tokenParts', () => {
  it.each([
    {
      name: 'splits input by cache and output by reasoning',
      counts: [13_100, 10_000, 3_000, 500, 100],
      parts: [100, 10_000, 3_000, 400, 100],
    },
    {
      name: 'cuts reasoning that is larger than output',
      counts: [10, 0, 0, 50, 80],
      parts: [10, 0, 0, 0, 50],
    },
    {
      name: 'cuts cache writes before cache reads when they exceed input',
      counts: [100, 90, 40, 5, 0],
      parts: [0, 90, 10, 5, 0],
    },
    {
      name: 'cuts cache reads that alone exceed input',
      counts: [100, 120, 40, 5, 0],
      parts: [0, 100, 0, 5, 0],
    },
  ])('$name', ({ counts, parts }) => {
    const row = {
      inputTokens: counts[0]!,
      cachedInputTokens: counts[1]!,
      cacheWrite5mTokens: counts[2]!,
      cacheWrite1hTokens: null,
      outputTokens: counts[3]!,
      reasoningTokens: counts[4]!,
    }
    const result = tokenParts(row)
    expect([
      result.uncachedInput,
      result.cachedInput,
      result.cacheWrite,
      result.visibleOutput,
      result.reasoning,
    ]).toEqual(parts)
    expect(parts.reduce((sum, part) => sum + part, 0)).toBe(totalTokens(row))
  })

  it('adds both kinds of cache write', () => {
    expect(
      tokenParts({
        inputTokens: 100,
        cachedInputTokens: null,
        cacheWrite5mTokens: 20,
        cacheWrite1hTokens: 30,
        outputTokens: null,
        reasoningTokens: null,
      })
    ).toMatchObject({ uncachedInput: 50, cacheWrite: 50, visibleOutput: 0 })
  })
})

describe('totalTokens', () => {
  it.each([
    [null, null, null],
    [10, null, 10],
    [null, 0, 0],
  ])('adds what is known of %s and %s', (inputTokens, outputTokens, total) => {
    expect(totalTokens({ inputTokens, outputTokens })).toBe(total)
  })
})

describe('addAmounts', () => {
  it.each([
    [['0.1', '0.2'], '0.3'],
    [['99999999999.999999999999', '0.000000000001'], '100000000000'],
    [['0.25', '-1.5'], '-1.25'],
    [['100', '20'], '120'],
    [[], '0'],
  ])('adds %j exactly', (amounts, total) => {
    expect(addAmounts(amounts)).toBe(total)
  })
})
