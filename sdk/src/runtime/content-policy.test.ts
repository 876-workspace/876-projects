import { describe, expect, it } from 'vitest'
import { isTier0Clean, scrubToTier0 } from './content-policy.js'

describe('Tier 0 content policy', () => {
  it('omits prompt, reasoning, argument, output, and transcript content', () => {
    const result = scrubToTier0({
      toolName: 'bash',
      exitCode: 0,
      prompt: 'do the thing',
      promptText: 'do the thing',
      reasoning: 'because',
      chainOfThought: 'hmm',
      toolArgs: { cmd: 'ls' },
      arguments: ['x'],
      toolOutput: 'ok',
      rawOutput: 'ok',
      stdout: 'ok',
      transcript: '...',
      messageContent: 'hi',
    })
    expect(result.attributes).toEqual({ toolName: 'bash', exitCode: 0 })
    expect(result.omitted).toContain('prompt')
    expect(result.omitted).toContain('reasoning')
    expect(result.omitted).toContain('toolArgs')
    expect(result.omitted).toContain('toolOutput')
    expect(result.omitted).toContain('transcript')
    expect(isTier0Clean(result.attributes)).toBe(true)
  })

  it('keeps Tier 0 metadata vocabulary', () => {
    const attributes = {
      toolName: 'bash',
      model: 'muse-spark',
      status: 'completed',
      durationMs: 1200,
      exitCode: 0,
      commandCategory: 'test',
      tokensIn: 10,
      tokensOut: 20,
      tokensCached: 5,
      inputTokens: 10,
      outputTokens: 20,
      cachedTokens: 5,
      reasoningTokens: 3,
      finalMessageChars: 445,
      latencyMs: 900,
      costUsd: 0.01,
    }
    const result = scrubToTier0(attributes)
    expect(result.attributes).toEqual(attributes)
    expect(result.omitted).toEqual([])
  })

  it('omits nested objects and oversized values without truncating content', () => {
    const result = scrubToTier0({
      nested: { deep: 'payload' },
      huge: 'x'.repeat(9 * 1024),
      ok: 'fine',
    })
    expect(result.attributes).toEqual({ ok: 'fine' })
    expect(result.omitted).toEqual(
      expect.arrayContaining(['nested', 'huge'])
    )
  })
})
