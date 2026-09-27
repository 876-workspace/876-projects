import { describe, expect, it } from 'vitest'

import {
  DELIVERY_HARNESSES,
  DELIVERY_MODELS,
  DELIVERY_PROVIDERS,
  fallbackInitials,
  findDeliveryHarness,
  findDeliveryModel,
  findDeliveryProvider,
  isKnownDeliveryIcon,
} from './delivery-catalog'

describe('delivery catalog', () => {
  it('lists every provider', () => {
    expect(DELIVERY_PROVIDERS.map((provider) => provider.key)).toEqual([
      'openai',
      'anthropic',
      'google',
      'meta',
      'deepseek',
      'moonshot',
      'openrouter',
    ])
  })

  it('lists every harness', () => {
    expect(DELIVERY_HARNESSES.map((harness) => harness.key)).toEqual([
      'claude-code',
      'codex-cli',
      'cline',
      'opencode',
      'command-code',
      'chatgpt-web',
      'muse-code',
    ])
  })

  it('lists every model with a known provider', () => {
    const providerKeys = new Set(
      DELIVERY_PROVIDERS.map((provider) => provider.key)
    )
    expect(DELIVERY_MODELS.map((model) => model.key)).toEqual([
      'gpt-6-sol',
      'gpt-6-luna',
      'gpt-6-astra',
      'claude-opus-5-5',
      'claude-sonnet-5',
      'claude-fable-5-1',
      'muse-spark-1.3-contributor',
      'deepseek-v4.1-flash',
    ])
    for (const model of DELIVERY_MODELS)
      expect(providerKeys.has(model.providerKey)).toBe(true)
  })

  it('finds entries by key', () => {
    expect(findDeliveryProvider('anthropic')?.name).toBe('Anthropic')
    expect(findDeliveryHarness('codex-cli')?.name).toBe('Codex CLI')
    expect(findDeliveryModel('gpt-6-sol')?.providerKey).toBe('openai')
    expect(findDeliveryProvider('unknown')).toBeNull()
    expect(findDeliveryHarness('unknown')).toBeNull()
    expect(findDeliveryModel('unknown')).toBeNull()
  })

  it('recognizes catalog icon keys and falls back to initials', () => {
    expect(isKnownDeliveryIcon('providers/anthropic')).toBe(true)
    expect(isKnownDeliveryIcon('harnesses/claude-code')).toBe(true)
    expect(isKnownDeliveryIcon('providers/openai')).toBe(true)
    expect(isKnownDeliveryIcon('providers/missing')).toBe(false)
    expect(fallbackInitials('OpenAI')).toBe('O')
    expect(fallbackInitials('Claude Code')).toBe('CC')
    expect(fallbackInitials('  ')).toBe('?')
  })
})
