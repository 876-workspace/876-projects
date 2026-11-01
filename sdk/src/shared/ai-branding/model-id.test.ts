import { describe, expect, it } from 'vitest'
import { parseModelId } from './model-id.js'

describe('parseModelId', () => {
  it('parses vendor, variant and build', () => {
    expect(parseModelId('inclusionai/ling-3.1-flash-1019:free')).toMatchObject({
      exactId: 'inclusionai/ling-3.1-flash-1019:free',
      vendorKey: 'inclusionai',
      baseModelId: 'ling-3.1-flash',
      displayName: 'Ling 3.1 Flash',
      variant: 'free',
      build: '1019',
      logoKey: null,
    })
  })
  it('reads anthropic vendor', () => {
    expect(parseModelId('anthropic/claude-sonnet-5-5')).toMatchObject({
      vendorKey: 'anthropic',
      logoKey: 'providers/anthropic',
      displayName: 'Claude Sonnet 5.5',
      build: null,
    })
  })
  it('invents no vendor from a missing slash', () => {
    expect(parseModelId('gemini-3.8-flash-high')).toMatchObject({
      vendorKey: 'google',
      routes: [],
    })
    expect(parseModelId('mystery-1')).toMatchObject({
      vendorKey: null,
      logoKey: null,
    })
  })
  it('keeps 27b in the name, not a build', () => {
    const p = parseModelId('qwen/qwen3.8-27b:free')
    expect(p).toMatchObject({ vendorKey: 'qwen', variant: 'free', build: null })
    expect(p.displayName).toBe('Qwen 3.8 27B')
  })
  it('treats openrouter as route', () => {
    expect(parseModelId('openrouter/anthropic/claude-fable-5.1')).toMatchObject(
      {
        routes: ['openrouter'],
        vendorKey: 'anthropic',
        baseModelId: 'claude-fable-5.1',
      }
    )
    expect(parseModelId('openrouter/foo-1').vendorKey).toBeNull()
  })

  it('treats opencode as a route and a -free suffix as the variant', () => {
    const parsed = parseModelId('opencode/deepseek-v4.1-flash-free')
    expect(parsed.routes).toEqual(['opencode'])
    expect(parsed.vendorKey).toBe('deepseek')
    expect(parsed.baseModelId).toBe('deepseek-v4.1-flash')
    expect(parsed.variant).toBe('free')
  })

  it('does not read a numeric revision as a variant', () => {
    const parsed = parseModelId('bedrock/anthropic.claude-opus-5-5-v1:0')
    expect(parsed.routes).toEqual(['bedrock'])
    expect(parsed.variant).toBeNull()
    expect(parsed.exactId).toBe('bedrock/anthropic.claude-opus-5-5-v1:0')
  })
})
