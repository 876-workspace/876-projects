import { describe, expect, it } from 'vitest'

import { isCanonicalReasoningEffort } from '../../delivery-enums.js'
import { normalizeSelectOptions } from '../../ai-runtime.js'
import {
  AI_BRAND_MANIFEST,
  AI_MODEL_FAMILIES,
} from '../../shared/ai-branding/index.js'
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
    expect(HARNESS_LAUNCH_PROFILES.grok.probes.models).toEqual({
      args: ['models'],
      parser: 'bullets',
    })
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

  it('gives every developer organization with models a logoKey present in AI_BRAND_MANIFEST', () => {
    const modelDeveloperKeys = new Set<string>([
      'openai',
      'anthropic',
      'google',
      'xai',
      'deepseek',
      'alibaba',
      'zai',
      'moonshot',
      'xiaomi',
      'meta',
      'microsoft',
      'amazon',
      'nous-research',
    ])
    for (const plan of SEED_PLANS) {
      if (plan.modelDeveloperKey) modelDeveloperKeys.add(plan.modelDeveloperKey)
    }
    const seededOrgKeys = new Set(SEED_ORGANIZATIONS.map((org) => org.key))
    for (const family of AI_MODEL_FAMILIES) {
      if (seededOrgKeys.has(family.providerKey)) {
        modelDeveloperKeys.add(family.providerKey)
      }
    }

    const orgByKey = new Map(SEED_ORGANIZATIONS.map((org) => [org.key, org]))
    for (const key of modelDeveloperKeys) {
      const org = orgByKey.get(key)
      expect(org, `missing organization ${key}`).toBeDefined()
      expect(org?.logoKey, `missing logoKey on ${key}`).toBeTruthy()
      expect(
        Object.hasOwn(AI_BRAND_MANIFEST, org!.logoKey!),
        `logoKey ${org?.logoKey} on ${key} not in AI_BRAND_MANIFEST`
      ).toBe(true)
    }

    for (const org of SEED_ORGANIZATIONS) {
      if (!org.logoKey) continue
      expect(
        Object.hasOwn(AI_BRAND_MANIFEST, org.logoKey),
        `logoKey ${org.logoKey} on ${org.key} not in AI_BRAND_MANIFEST`
      ).toBe(true)
    }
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

  it('resolves every harness-model binding to a known harness with unique identities and valid defaults', () => {
    const harnessKeys = new Set(SEED_HARNESSES.map((harness) => harness.key))
    const seen = new Set<string>()
    for (const binding of SEED_HARNESS_MODELS) {
      expect(harnessKeys.has(binding.harnessKey)).toBe(true)
      const identity = `${binding.harnessKey}\0${binding.routeKey ?? ''}\0${binding.rawModelIdentifier}`
      expect(seen.has(identity), `duplicate binding ${identity}`).toBe(false)
      seen.add(identity)
      for (const option of binding.optionDescriptors ?? []) {
        if (option.type !== 'select' || option.defaultValue == null) continue
        const values = normalizeSelectOptions(option.options).map(
          (entry) => entry.value
        )
        expect(
          values.includes(option.defaultValue),
          `${binding.harnessKey}/${binding.rawModelIdentifier} ${option.rawKey} default ${option.defaultValue}`
        ).toBe(true)
      }
    }
  })

  it('tracks verified bindings and effort levels for checked harnesses', () => {
    const { harnessModels } = validateSeedCatalog()
    const byHarness = (harnessKey: string) =>
      harnessModels.filter((b) => b.harnessKey === harnessKey)

    // Codex CLI: active GPT-6 lineup, service tiers instead of legacy reasoning_mode
    const codex = byHarness('codex-cli')
    expect(codex.map((b) => b.modelKey)).toEqual([
      'gpt-6.2-astra',
      'gpt-6.2-sol',
      'gpt-6-astra',
      'gpt-6.1-sol',
      'gpt-6.1-terra',
      'gpt-6-sol',
      'gpt-6-luna',
      'deepseek-v4.1-flash',
    ])
    const codexDeepseek = codex.find(
      (b) => b.modelKey === 'deepseek-v4.1-flash'
    )
    expect(codexDeepseek).toMatchObject({
      routeKey: 'vercel-ai-gateway',
      rawModelIdentifier: 'deepseek/deepseek-v4.1-flash',
      sourceKey: 'vercel-ai-gateway',
      displayName: 'DeepSeek V4.1 Flash',
    })
    expect(codexDeepseek?.optionDescriptors).toHaveLength(1)
    expect(codexDeepseek?.optionDescriptors[0]).toMatchObject({
      rawKey: 'reasoning_effort',
      options: ['none', 'low', 'high', 'max'],
    })
    const codexAstra = codex.find((b) => b.modelKey === 'gpt-6.2-astra')
    expect(
      codexAstra?.optionDescriptors.some((d) => d.rawKey === 'reasoning_mode')
    ).toBe(false)
    expect(
      codexAstra?.optionDescriptors.find((d) => d.rawKey === 'service_tier')
    ).toMatchObject({ options: ['standard', 'priority', 'ultrafast'] })

    // Claude Code: verified defaults (Sonnet 5.5 -> medium, Opus 4.7 -> xhigh, 4.6 lacks xhigh, Haiku 4.5 has no effort)
    const claude = byHarness('claude-code')
    for (const key of ['claude-sonnet-5-6', 'claude-opus-5-6'])
      expect(
        claude
          .find((b) => b.modelKey === key)
          ?.optionDescriptors.find((d) => d.rawKey === 'effort')
      ).toMatchObject({
        options: ['low', 'medium', 'high', 'xhigh', 'max'],
        defaultValue: 'medium',
      })
    expect(
      claude
        .find((b) => b.modelKey === 'claude-sonnet-5-5')
        ?.optionDescriptors.find((d) => d.rawKey === 'effort')?.defaultValue
    ).toBe('medium')
    expect(
      claude
        .find((b) => b.modelKey === 'claude-opus-4-7')
        ?.optionDescriptors.find((d) => d.rawKey === 'effort')?.defaultValue
    ).toBe('xhigh')
    expect(
      claude
        .find((b) => b.modelKey === 'claude-opus-4-6')
        ?.optionDescriptors.find((d) => d.rawKey === 'effort')
    ).toMatchObject({ options: ['low', 'medium', 'high', 'max'] })
    expect(
      claude.find((b) => b.modelKey === 'claude-haiku-4-5')?.optionDescriptors
    ).toEqual([])

    // Cursor, GitHub Copilot, Cline, and Amp have verified active bindings
    expect(byHarness('cursor').length).toBe(21)
    const grokBuild = byHarness('grok-build')
    expect(grokBuild.map((binding) => binding.rawModelIdentifier)).toEqual([
      'grok-4.7',
      'grok-4.7-build-fast',
      'grok-4.6',
      'grok-4.5',
    ])
    expect(grokBuild.map((binding) => binding.modelKey)).toEqual([
      'grok-4.7',
      'grok-4.7',
      'grok-4.6',
      'grok-4.5',
    ])
    for (const key of ['grok-4.7', 'grok-4.7-build-fast', 'grok-4.6']) {
      expect(
        grokBuild
          .find((binding) => binding.rawModelIdentifier === key)
          ?.optionDescriptors.find(
            (descriptor) => descriptor.rawKey === 'effort'
          )
      ).toMatchObject({
        options: ['low', 'medium', 'high', 'xhigh'],
        defaultValue: 'high',
      })
    }
    expect(
      grokBuild
        .find((binding) => binding.rawModelIdentifier === 'grok-4.5')
        ?.optionDescriptors.find((descriptor) => descriptor.rawKey === 'effort')
    ).toMatchObject({
      options: ['low', 'medium', 'high'],
      defaultValue: 'high',
    })
    expect(byHarness('github-copilot').length).toBe(33)
    expect(byHarness('cline').length).toBe(15)
    expect(byHarness('amp').map((b) => b.rawModelIdentifier)).toEqual([
      'anthropic/claude-opus-5-5',
      'anthropic/claude-sonnet-5-5',
      'openai/gpt-6-astra',
      'openai/gpt-6.1-sol',
      'zhipuai/glm-5.3-flash',
    ])

    // OpenCode free route reflects current Console free models (retired entries removed)
    const opencodeFree = byHarness('opencode')
      .filter((b) => b.routeKey === 'opencode-free')
      .map((b) => b.rawModelIdentifier)
    expect(opencodeFree).toEqual([
      'opencode/deepseek-v4.1-flash-free',
      'opencode/flint-40b-free',
      'opencode/hy4-flash-free',
      'opencode/mimo-v2.6-flash-free',
      'opencode/nemotron-3.5-lightning-free',
      'opencode/nemotron-3.5-super-vl-free',
      'opencode/subq-savant-1.4-free',
    ])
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

  it('derives harness-scoped aliases including the Junie mappings', () => {
    const aliases = deriveHarnessAliases()
    const junieMap = new Map(
      aliases
        .filter(
          (alias) => alias.scope === 'harness' && alias.harnessKey === 'junie'
        )
        .map((alias) => [alias.alias, alias.modelKey])
    )
    expect(junieMap.get('gpt')).toBe('gpt-6.1-sol')
    expect(junieMap.get('gpt-sol')).toBe('gpt-6.1-sol')
    expect(junieMap.get('fable')).toBe('claude-fable-5-1')
    expect(junieMap.get('gemini-pro')).toBe('gemini-3.1-pro-preview')
    expect(junieMap.get('gemini-flash')).toBe('gemini-3.8-flash')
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
    expect(agyBindings).toHaveLength(37)
    expect(
      agyBindings.some((b) => b.rawModelIdentifier === 'gemini-4-argon-xhigh')
    ).toBe(false)
    expect(
      agyBindings.some((b) => b.rawModelIdentifier === 'gemini-4-neon-xhigh')
    ).toBe(true)
    expect(
      agyBindings.some(
        (b) => b.rawModelIdentifier === 'gemini-3.1-pro-preview-high'
      )
    ).toBe(true)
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
    expect(catalog.plans).toHaveLength(36)
    expect(SEED_PLANS.map((plan) => plan.key)).toEqual([
      'claude-pro',
      'claude-max',
      'claude-ultra',
      'claude-team-standard',
      'claude-team-premium',
      'chatgpt-go',
      'chatgpt-plus',
      'chatgpt-pro-100',
      'chatgpt-pro-200',
      'chatgpt-pro-500',
      'chatgpt-business-standard',
      'chatgpt-business-premium',
      'google-ai-pro',
      'google-ai-ultra-5x',
      'google-ai-ultra-20x',
      'google-ai-plus',
      'github-copilot-pro',
      'github-copilot-pro-plus',
      'github-copilot-free',
      'github-copilot-max',
      'github-copilot-business',
      'cursor-premium',
      'cursor-ultra',
      'cursor-free',
      'cursor-plus',
      'cursor-super',
      'cursor-teams-premium',
      'cursor-teams-super',
      'cursor-teams-ultra',
      'openrouter-credits',
      'openrouter-free',
      'openrouter-business',
      'opencode-go',
      'opencode-go-plus',
      'opencode-go-teams',
      'opencode-console-credits',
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
