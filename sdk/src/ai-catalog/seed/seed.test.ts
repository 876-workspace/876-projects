import { describe, expect, it } from 'vitest'

import { isCanonicalReasoningEffort } from '../../delivery-enums.js'
import { normalizeSelectOptions } from '../../ai-runtime.js'
import {
  AI_BRAND_MANIFEST,
  AI_MODEL_FAMILIES,
} from '../../shared/ai-branding/index.js'
import { seedPlanSchema } from './types.js'
import {
  SEED_HARNESSES,
  SEED_HARNESS_MODELS,
  SEED_ORGANIZATIONS,
  SEED_PLANS,
  SEED_PROVIDERS,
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

  it('does not label unaudited bootstrap claims as authoritative', () => {
    expect(
      SEED_HARNESSES.filter(
        (record) => record.verificationStatus === 'authoritative'
      )
    ).toEqual([])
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
