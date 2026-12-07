import { describe, expect, it } from 'vitest'

import { isCanonicalReasoningEffort } from '../../delivery-enums.js'
import { normalizeSelectOptions } from '../../ai-runtime.js'
import { seedPlanSchema, seedRuntimeOptionSchema } from './types.js'
import {
  SEED_HARNESSES,
  SEED_HARNESS_MODELS,
  SEED_ORGANIZATIONS,
  SEED_PLANS,
  SEED_PROVIDERS,
  deriveHarnessAliases,
  validateSeedCatalog,
  HARNESS_LAUNCH_PROFILES,
  harnessLaunchProfileSchema,
} from './index.js'

describe('ai catalog seed validity', () => {
  it('validates every launch profile and binds each launcher exactly once', () => {
    const launchIds = new Set<string>()
    const binaries = new Set<string>()
    for (const [id, profile] of Object.entries(HARNESS_LAUNCH_PROFILES)) {
      expect(harnessLaunchProfileSchema.parse(profile)).toEqual(profile)
      expect(profile.id).toBe(id)
      expect(
        SEED_HARNESSES.filter((h) => h.launchProfile?.id === id)
      ).toHaveLength(1)
      for (const binary of profile.binaries) {
        expect(binaries.has(binary)).toBe(false)
        binaries.add(binary)
      }
      launchIds.add(id)
    }
    expect(launchIds.size).toBe(22)
    for (const key of [
      'roo-code',
      'vscode',
      'chatgpt-web',
      'codex-app',
      'zed-agent',
      'devin',
    ]) {
      expect(SEED_HARNESSES.find((h) => h.key === key)).toMatchObject({
        launchability: 'not-launchable',
        launchProfile: null,
      })
    }
  })

  it('seeds tap configuration on every harness launch profile', () => {
    expect(HARNESS_LAUNCH_PROFILES.claude.tap).toEqual({
      mode: 'stream',
      flags: ['--output-format', 'stream-json', '--verbose'],
      sessionIdFlag: '--session-id',
    })
    expect(HARNESS_LAUNCH_PROFILES.codex.tap).toEqual({
      mode: 'stream',
      flags: ['--json'],
    })
    expect(HARNESS_LAUNCH_PROFILES.agy.tap).toEqual({
      mode: 'stream',
      flags: ['--output-format', 'stream-json'],
    })
    expect(HARNESS_LAUNCH_PROFILES.opencode.tap).toEqual({
      mode: 'hooks',
      flags: [],
    })
    for (const [id, profile] of Object.entries(HARNESS_LAUNCH_PROFILES)) {
      if (
        id === 'claude' ||
        id === 'codex' ||
        id === 'agy' ||
        id === 'opencode'
      ) {
        continue
      }
      expect(profile.tap, id).toEqual({ mode: 'process', flags: [] })
    }
  })

  it('defines explicit model listing probes with parser kinds for codex, opencode, agy and command-code', () => {
    expect(HARNESS_LAUNCH_PROFILES.codex.probes.models).toEqual({
      args: ['debug', 'models'],
      parser: 'json',
    })
    expect(HARNESS_LAUNCH_PROFILES.opencode.probes.models).toEqual({
      args: ['models'],
      parser: 'lines',
    })
    expect(HARNESS_LAUNCH_PROFILES.agy.probes.models).toEqual({
      args: ['models'],
      parser: 'lines',
    })
    expect(HARNESS_LAUNCH_PROFILES['command-code'].probes.models).toEqual({
      args: ['--list-models'],
      parser: 'lines',
    })
    expect(HARNESS_LAUNCH_PROFILES.claude.probes.models).toBeUndefined()
    expect(
      harnessLaunchProfileSchema.safeParse({
        ...HARNESS_LAUNCH_PROFILES.codex,
        probes: {
          ...HARNESS_LAUNCH_PROFILES.codex.probes,
          models: { args: ['debug', 'models'], parser: 'codex-json' },
        },
      }).success
    ).toBe(false)
  })

  it('rejects malformed launch profiles and never claims absent CLIs were verified', () => {
    expect(
      harnessLaunchProfileSchema.safeParse({
        ...HARNESS_LAUNCH_PROFILES.codex,
        tap: { mode: 'invalid', flags: [] },
      }).success
    ).toBe(false)
    expect(
      harnessLaunchProfileSchema.safeParse({
        ...HARNESS_LAUNCH_PROFILES.codex,
        binaries: [],
      }).success
    ).toBe(false)
    expect(
      harnessLaunchProfileSchema.safeParse({
        ...HARNESS_LAUNCH_PROFILES.agy,
        prompt: { kind: 'flag', flags: [] },
      }).success
    ).toBe(false)
    for (const id of [
      'cursor',
      'copilot',
      'amp',
      'goose',
      'aider',
      'qwen',
      'kimi',
      'kiro',
      'droid',
      'grok',
      'q',
      'kilo',
      'warp',
      'openhands',
    ] as const) {
      expect(HARNESS_LAUNCH_PROFILES[id]).toMatchObject({
        verification: 'unverified',
        verifiedAt: null,
      })
    }
  })
  it('parses the whole bootstrap dataset', () => {
    const catalog = validateSeedCatalog()
    expect(catalog.harnesses.length).toBeGreaterThanOrEqual(35)
    expect(catalog.organizations.length).toBeGreaterThanOrEqual(10)
  })

  it('keeps only organizations and providers referenced by harnesses or routes', () => {
    const catalog = validateSeedCatalog()
    const referencedProviders = new Set<string>()
    for (const harness of catalog.harnesses) {
      if (harness.providerKey) referencedProviders.add(harness.providerKey)
    }
    for (const route of catalog.routes) {
      if (route.gatewayProviderKey)
        referencedProviders.add(route.gatewayProviderKey)
    }
    const providerKeys = new Set(SEED_PROVIDERS.map((p) => p.key))
    expect(providerKeys).toEqual(referencedProviders)

    const referencedOrgs = new Set<string>()
    for (const harness of catalog.harnesses) {
      if (harness.organizationKey) referencedOrgs.add(harness.organizationKey)
    }
    for (const provider of SEED_PROVIDERS) {
      if (provider.organizationKey) referencedOrgs.add(provider.organizationKey)
    }
    const orgKeys = new Set(SEED_ORGANIZATIONS.map((org) => org.key))
    expect(orgKeys).toEqual(referencedOrgs)
  })

  it('gives every provider a known organization or an explicit null', () => {
    const orgKeys = new Set(SEED_ORGANIZATIONS.map((org) => org.key))
    for (const provider of SEED_PROVIDERS) {
      if (
        provider.organizationKey === null ||
        provider.organizationKey === undefined
      )
        continue
      expect(orgKeys.has(provider.organizationKey)).toBe(true)
    }
  })

  it('never uses ultra as canonical reasoning effort', () => {
    for (const binding of SEED_HARNESS_MODELS) {
      for (const option of binding.optionDescriptors ?? []) {
        if (
          option.semanticKey !== 'reasoning.effort' ||
          option.type !== 'select'
        )
          continue
        for (const { value } of normalizeSelectOptions(option.options))
          expect(
            isCanonicalReasoningEffort(value),
            `${binding.harnessKey}/${binding.rawModelIdentifier}`
          ).toBe(true)
      }
    }
  })

  it('resolves every harness-model binding to a known harness', () => {
    const harnessKeys = new Set(SEED_HARNESSES.map((harness) => harness.key))
    for (const binding of SEED_HARNESS_MODELS) {
      expect(harnessKeys.has(binding.harnessKey)).toBe(true)
    }
  })

  it('gives every harness a kind, status, and steward-or-null', () => {
    const orgKeys = new Set(SEED_ORGANIZATIONS.map((org) => org.key))
    const { harnesses } = validateSeedCatalog()
    for (const harness of harnesses) {
      expect(harness.kind).toBeTruthy()
      expect(harness.status).toBeTruthy()
      if (harness.organizationKey)
        expect(orgKeys.has(harness.organizationKey)).toBe(true)
    }
  })

  it('derives harness-scoped aliases including the Junie gpt mapping', () => {
    const aliases = deriveHarnessAliases()
    const junieGpt = aliases.find(
      (alias) =>
        alias.scope === 'harness' &&
        alias.harnessKey === 'junie' &&
        alias.alias === 'gpt'
    )
    expect(junieGpt?.modelKey).toBe('gpt-6.1-sol')
    expect(aliases.some((alias) => alias.harnessKey === 'antigravity')).toBe(
      false
    )
  })

  it('marks antigravity as effortInModelId and binds suffixed model ids with impliedOptions', () => {
    const { harnesses, harnessModels } = validateSeedCatalog()
    const antigravity = harnesses.find((h) => h.key === 'antigravity')
    expect(antigravity?.effortInModelId).toBe(true)

    const agyBindings = harnessModels.filter(
      (b) => b.harnessKey === 'antigravity'
    )
    expect(agyBindings.length).toBeGreaterThanOrEqual(17)
    for (const binding of agyBindings) {
      expect(binding.optionDescriptors).toEqual([])
      expect(binding.impliedOptions.effort).toBeTruthy()
      expect(binding.rawModelIdentifier).toBe(
        `${binding.modelKey}-${binding.impliedOptions.effort}`
      )
    }
  })

  it('keeps controller harnesses distinct from execution harnesses', () => {
    const t3 = SEED_HARNESSES.find((harness) => harness.key === 't3-code')
    expect(t3?.kind).toBe('controller')
  })

  it('does not label unaudited bootstrap claims as authoritative', () => {
    expect(
      SEED_HARNESSES.filter(
        (record) => record.verificationStatus === 'authoritative'
      )
    ).toEqual([])
  })

  it('validates boolean and integer seed descriptors with their native defaults and limits', () => {
    const boolean = {
      semanticKey: 'reasoning.enabled',
      rawKey: 'thinking',
      type: 'boolean',
      defaultValue: false,
    }
    const integer = {
      semanticKey: 'reasoning.token-budget',
      rawKey: 'budget',
      type: 'integer',
      defaultValue: 16000,
      min: 0,
      max: 32000,
      unit: 'tokens',
    }
    expect(seedRuntimeOptionSchema.parse(boolean)).toEqual(boolean)
    expect(seedRuntimeOptionSchema.parse(integer)).toEqual(integer)
  })

  it('validates all seeded shared AI plans and rejects malformed prices or duplicate families', () => {
    const catalog = validateSeedCatalog()
    expect(catalog.plans).toHaveLength(15)
    expect(SEED_PLANS.map((plan) => plan.key)).toEqual([
      'claude-pro',
      'claude-max-5x',
      'claude-max-20x',
      'chatgpt-plus',
      'chatgpt-pro',
      'google-ai-pro',
      'google-ai-ultra',
      'github-copilot-pro',
      'github-copilot-pro-plus',
      'cursor-pro',
      'cursor-ultra',
      'openrouter-credits',
      'opencode-go',
      'opencode-go-plus',
      'opencode-go-teams',
    ])
    expect(new Set(SEED_PLANS.map((plan) => plan.providerKey))).toEqual(
      new Set([
        'anthropic',
        'openai',
        'google',
        'github-copilot',
        'cursor',
        'openrouter',
        'opencode',
      ])
    )

    const validPlan = SEED_PLANS[0]!
    expect(
      seedPlanSchema.safeParse({
        ...validPlan,
        prices: [
          {
            amount: '-20',
            currency: 'USD',
            period: 'month',
            billing: 'monthly',
          },
        ],
      }).success
    ).toBe(false)
    expect(
      seedPlanSchema.safeParse({
        ...validPlan,
        prices: [
          {
            amount: '20',
            currency: 'usd',
            period: 'month',
            billing: 'monthly',
          },
        ],
      }).success
    ).toBe(false)
    expect(
      seedPlanSchema.safeParse({
        ...validPlan,
        prices: [{ amount: '20', currency: 'USD', period: 'month' }],
      }).success
    ).toBe(false)
    expect(
      seedPlanSchema.safeParse({
        ...validPlan,
        families: [{ familyKey: 'claude-opus' }, { familyKey: 'claude-opus' }],
      }).success
    ).toBe(false)
  })
})
