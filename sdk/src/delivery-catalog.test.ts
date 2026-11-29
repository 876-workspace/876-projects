import { describe, expect, it } from 'vitest'

import {
  DELIVERY_HARNESSES,
  DELIVERY_HARNESS_ROUTES,
  DELIVERY_MODELS,
  DELIVERY_PROVIDERS,
  DELIVERY_ROUTES,
  fallbackInitials,
  findDeliveryHarness,
  findDeliveryModel,
  findDeliveryProvider,
  findDeliveryRoute,
  isDeliveryRouteForHarness,
  isKnownDeliveryIcon,
  listDeliveryHarnessRoutes,
  resolveDeliveryModelIconKey,
} from './delivery-catalog.js'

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
      'xai',
      'mistral',
      'alibaba',
      'microsoft',
      'zhipu',
    ])
  })

  it('lists every harness', () => {
    expect(DELIVERY_HARNESSES.map((harness) => harness.key)).toEqual([
      'claude-code',
      'cursor',
      'codex-cli',
      'cline',
      'opencode',
      'command-code',
      'chatgpt-web',
      'muse-code',
      'vscode',
      'kilo-code',
      'antigravity',
      'github-copilot',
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
      'gemini-3.1-pro',
      'gemini-3.8-flash',
      'nex-agi/nex-n2.5-pro',
      'kimi-k3',
      'glm-5.3',
      'deepseek-v4-pro',
    ])
    for (const model of DELIVERY_MODELS)
      expect(providerKeys.has(model.providerKey)).toBe(true)
  })

  it('keeps real vendor provider keys on routed models', () => {
    expect(findDeliveryModel('muse-spark-1.3-contributor')?.providerKey).toBe(
      'meta'
    )
    expect(findDeliveryModel('deepseek-v4.1-flash')?.providerKey).toBe(
      'deepseek'
    )
    expect(findDeliveryModel('kimi-k3')?.providerKey).toBe('moonshot')
    expect(findDeliveryModel('glm-5.3')?.providerKey).toBe('zhipu')
    expect(findDeliveryModel('deepseek-v4-pro')?.providerKey).toBe('deepseek')
    expect(findDeliveryModel('nex-agi/nex-n2.5-pro')?.providerKey).toBe(
      'openrouter'
    )
  })

  it('lists every route with its gateway provider', () => {
    expect(DELIVERY_ROUTES.map((route) => route.key)).toEqual([
      'native',
      'muse',
      'openrouter',
      'cline-free',
      'opencode-free',
      'command-code',
    ])
    expect(findDeliveryRoute('openrouter')?.gatewayProviderKey).toBe(
      'openrouter'
    )
    expect(findDeliveryRoute('muse')?.gatewayProviderKey).toBe('meta')
    expect(findDeliveryRoute('native')?.gatewayProviderKey).toBeNull()
    expect(findDeliveryRoute('unknown')).toBeNull()
  })

  it('maps each harness to its routes', () => {
    const routesFor = (harnessKey: string) =>
      listDeliveryHarnessRoutes(harnessKey).map((entry) => entry.routeKey)
    expect(routesFor('codex-cli')).toEqual(['native', 'muse', 'openrouter'])
    expect(routesFor('cline')).toEqual(['cline-free', 'openrouter'])
    expect(routesFor('opencode')).toEqual(['opencode-free'])
    expect(routesFor('cursor')).toEqual(['native'])
    expect(DELIVERY_HARNESS_ROUTES.find((entry) => entry.harnessKey === 'cursor'))
      .toMatchObject({ routeKey: 'native', providerKey: null })
    expect(routesFor('command-code')).toEqual(['command-code'])
    expect(routesFor('kilo-code')).toEqual(['native', 'openrouter'])
    for (const harnessKey of [
      'claude-code',
      'muse-code',
      'chatgpt-web',
      'vscode',
      'antigravity',
      'github-copilot',
    ])
      expect(routesFor(harnessKey)).toEqual(['native'])
    expect(routesFor('unknown')).toEqual([])
    expect(DELIVERY_HARNESS_ROUTES.length).toBe(16)
  })

  it('validates route membership per harness', () => {
    expect(isDeliveryRouteForHarness('codex-cli', 'muse')).toBe(true)
    expect(isDeliveryRouteForHarness('codex-cli', 'cline-free')).toBe(false)
    expect(isDeliveryRouteForHarness('cline', 'cline-free')).toBe(true)
    expect(isDeliveryRouteForHarness('opencode', 'openrouter')).toBe(false)
    expect(isDeliveryRouteForHarness('unknown', 'native')).toBe(false)
    expect(isDeliveryRouteForHarness('codex-cli', 'unknown')).toBe(false)
  })

  it('finds entries by key', () => {
    expect(findDeliveryProvider('anthropic')?.name).toBe('Anthropic')
    expect(findDeliveryProvider('xai')?.name).toBe('Grok')
    expect(findDeliveryProvider('alibaba')?.iconKey).toBe('providers/qwen')
    expect(findDeliveryHarness('codex-cli')?.name).toBe('Codex CLI')
    expect(findDeliveryHarness('cursor')).toMatchObject({
      name: 'Cursor',
      iconKey: 'harnesses/cursor',
    })
    expect(findDeliveryHarness('cursor')?.providerKey).toBeUndefined()
    expect(findDeliveryHarness('vscode')?.providerKey).toBe('microsoft')
    expect(findDeliveryHarness('antigravity')?.providerKey).toBe('google')
    expect(findDeliveryModel('gpt-6-sol')?.providerKey).toBe('openai')
    expect(findDeliveryProvider('unknown')).toBeNull()
    expect(findDeliveryHarness('unknown')).toBeNull()
    expect(findDeliveryModel('unknown')).toBeNull()
  })

  it('recognizes catalog icon keys and falls back to initials', () => {
    expect(isKnownDeliveryIcon('providers/anthropic')).toBe(true)
    expect(isKnownDeliveryIcon('harnesses/claude-code')).toBe(true)
    expect(isKnownDeliveryIcon('harnesses/cursor')).toBe(true)
    expect(isKnownDeliveryIcon('providers/openai')).toBe(true)
    expect(isKnownDeliveryIcon('models/gemini')).toBe(true)
    expect(isKnownDeliveryIcon('providers/missing')).toBe(false)
    expect(fallbackInitials('OpenAI')).toBe('O')
    expect(fallbackInitials('Claude Code')).toBe('CC')
    expect(fallbackInitials('  ')).toBe('?')
  })

  it('resolves model icons to the model file with provider fallback', () => {
    expect(
      resolveDeliveryModelIconKey(findDeliveryModel('gemini-3.1-pro')!)
    ).toBe('models/gemini')
    expect(
      resolveDeliveryModelIconKey(findDeliveryModel('gpt-6-sol')!)
    ).toBe('providers/openai')
    expect(
      resolveDeliveryModelIconKey({
        key: 'custom',
        name: 'Custom',
        providerKey: 'openai',
      })
    ).toBe('providers/openai')
    expect(
      resolveDeliveryModelIconKey({
        key: 'custom',
        name: 'Custom',
        providerKey: 'unknown',
      })
    ).toBe('')
  })
})
