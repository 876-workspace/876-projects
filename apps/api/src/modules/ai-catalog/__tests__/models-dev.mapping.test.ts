import { describe, expect, it } from 'vitest'
import { aiRuntimeOptionDescriptorSchema } from '@876/projects/ai-runtime'
import { mergeCatalogEntity } from '../ai-catalog.merge.js'
import { parseModelsDevCatalog } from '../sources/models-dev.js'
import {
  deriveModelFamilies,
  mapModelsDevCatalog,
} from '../sources/models-dev.mapping.js'
import { createModelsDevFixture } from '../sources/__fixtures__/models-dev.fixture.js'

describe('models.dev parsing and mapping', () => {
  it('applies lab naming rules and creates minimal providers for labs without upstream providers', () => {
    const parsed = parseModelsDevCatalog(createModelsDevFixture())
    expect(parsed.failures).toEqual([])

    const mapped = mapModelsDevCatalog(parsed)
    const orgs = new Map(mapped.organizations.map((o) => [o.key, o]))
    const providers = new Map(mapped.providers.map((p) => [p.key, p]))

    expect(orgs.get('anthropic')?.logoKey).toBe('organizations/anthropic')
    expect(providers.get('anthropic')?.iconKey).toBe('providers/anthropic')
    expect(
      mapped.models.find((m) => m.developerOrgKey === 'anthropic')?.iconKey
    ).toBe('organizations/anthropic')
    expect(orgs.get('arcee-ai')?.logoKey).toBe('organizations/arcee-ai')
    expect(providers.get('arcee-ai')?.iconKey).toBeNull()

    // Uses matching provider name when present
    expect(orgs.get('anthropic')?.name).toBe('Anthropic')
    expect(orgs.get('openai')?.name).toBe('OpenAI')
    expect(orgs.get('google')?.name).toBe('Google')

    // Falls back to title case (with acronym uppercasing) when no provider exists
    expect(orgs.get('deepseek')?.name).toBe('Deepseek')
    expect(orgs.get('arcee-ai')?.name).toBe('Arcee AI')

    // Minimal provider rows created for labs without upstream provider entries
    expect(providers.get('deepseek')).toMatchObject({
      key: 'deepseek',
      name: 'Deepseek',
      organizationKey: 'deepseek',
      documentationUrl: null,
      sourceKey: 'models-dev',
    })
    expect(providers.get('arcee-ai')).toMatchObject({
      key: 'arcee-ai',
      name: 'Arcee AI',
      organizationKey: 'arcee-ai',
    })

    // Upstream providers link organizationKey only when a lab exists
    expect(providers.get('anthropic')?.organizationKey).toBe('anthropic')
    expect(providers.get('openrouter')?.organizationKey).toBeNull()
    expect(providers.get('openrouter')?.metadata).toEqual({
      npm: '@openrouter/ai-sdk-provider',
      api: 'https://openrouter.ai/api/v1',
      env: ['OPENROUTER_API_KEY'],
    })
  })

  it('uses null for a developer with no bundled icon', () => {
    const parsed = parseModelsDevCatalog(createModelsDevFixture())
    parsed.models['missing-lab/test-model'] = {
      ...parsed.models['anthropic/claude-sonnet-5-5']!,
      id: 'missing-lab/test-model',
    }
    const mapped = mapModelsDevCatalog(parsed)
    expect(
      mapped.organizations.find((org) => org.key === 'missing-lab')?.logoKey
    ).toBeNull()
    expect(
      mapped.models.find(
        (model) => model.upstreamModelId === 'missing-lab/test-model'
      )?.iconKey
    ).toBeNull()
  })

  it('preserves a manually curated icon during source precedence merging', () => {
    const existing = { iconKey: 'organizations/custom', sourceKey: 'manual' }
    const incoming = {
      iconKey: 'organizations/anthropic',
      sourceKey: 'models-dev',
    }
    const merged = mergeCatalogEntity({
      existing,
      incoming,
      existingSource: 'manual',
      incomingSource: 'models-dev',
    })
    expect(merged.data.iconKey).toBe('organizations/custom')
  })

  it('derives family parents per D04 and orders parents before children', () => {
    const families = deriveModelFamilies([
      { lab: 'anthropic', familyKey: 'claude-opus' },
      { lab: 'anthropic', familyKey: 'claude-sonnet' },
      { lab: 'openai', familyKey: 'gpt-sol' },
      { lab: 'openai', familyKey: 'gpt-terra' },
      { lab: 'google', familyKey: 'gemini' },
      { lab: 'deepseek', familyKey: 'deepseek-v4' },
    ])
    const byKey = new Map(families.map((f) => [f.key, f]))

    // Shared prefix creates parent row and attaches children
    expect(byKey.get('claude')).toMatchObject({
      key: 'claude',
      name: 'Claude',
      developerOrgKey: 'anthropic',
      parentKey: null,
    })
    expect(byKey.get('claude-opus')).toMatchObject({
      name: 'Claude Opus',
      parentKey: 'claude',
    })
    expect(byKey.get('claude-sonnet')).toMatchObject({
      name: 'Claude Sonnet',
      parentKey: 'claude',
    })

    // Acronyms upper-cased
    expect(byKey.get('gpt')).toMatchObject({
      name: 'GPT',
      parentKey: null,
    })
    expect(byKey.get('gpt-sol')).toMatchObject({
      name: 'GPT Sol',
      parentKey: 'gpt',
    })
    expect(byKey.get('gpt-terra')).toMatchObject({
      name: 'GPT Terra',
      parentKey: 'gpt',
    })

    // Top-level brand and single hyphenated family stay top-level
    expect(byKey.get('gemini')).toMatchObject({
      name: 'Gemini',
      parentKey: null,
    })
    expect(byKey.get('deepseek-v4')).toMatchObject({
      name: 'Deepseek V4',
      parentKey: null,
    })
    expect(byKey.has('deepseek')).toBe(false)

    // Parents come before children
    const firstChildIndex = families.findIndex((f) => f.parentKey !== null)
    const lastParentIndex = families.reduce(
      (acc, f, idx) => (f.parentKey === null ? idx : acc),
      -1
    )
    expect(lastParentIndex).toBeLessThan(firstChildIndex)
  })

  it('handles cross-developer bare-name collisions with <lab>-<model> and records conflicts', () => {
    const fixture = createModelsDevFixture()
    const raw = {
      providers: fixture.providers,
      models: {
        ...fixture.models,
        'other-lab/claude-opus-5-5': {
          id: 'other-lab/claude-opus-5-5',
          name: 'Other Opus',
          modalities: { input: ['text'], output: ['text'] },
        },
      },
    }
    const parsed = parseModelsDevCatalog(raw)
    const mapped = mapModelsDevCatalog(parsed, {
      existingModelsByKey: new Map([
        [
          'gpt-6.2-sol',
          {
            key: 'gpt-6.2-sol',
            developerOrgKey: 'legacy-corp',
            providerKey: 'legacy-corp',
          },
        ],
      ]),
    })

    const modelKeys = new Set(mapped.models.map((m) => m.key))
    expect(modelKeys.has('claude-opus-5-5')).toBe(true)
    expect(modelKeys.has('other-lab-claude-opus-5-5')).toBe(true)
    expect(modelKeys.has('openai-gpt-6.2-sol')).toBe(true)
    expect(mapped.conflicts).toHaveLength(2)
    expect(
      mapped.conflicts.some(
        (c) =>
          c.incomingId === 'other-lab/claude-opus-5-5' &&
          c.assignedKey === 'other-lab-claude-opus-5-5'
      )
    ).toBe(true)
    expect(
      mapped.conflicts.some(
        (c) =>
          c.incomingId === 'openai/gpt-6.2-sol' &&
          c.existingDeveloper === 'legacy-corp' &&
          c.assignedKey === 'openai-gpt-6.2-sol'
      )
    ).toBe(true)
  })

  it('resolves first-party and canonical_model_id offerings, counts unmatched offerings, and maps capabilities and descriptors', () => {
    const parsed = parseModelsDevCatalog(createModelsDevFixture())
    const mapped = mapModelsDevCatalog(parsed)

    const modelsByKey = new Map(mapped.models.map((m) => [m.key, m]))
    const offeringsByKey = new Map(
      mapped.providerModels.map((o) => [
        `${o.providerKey}/${o.rawModelIdentifier}`,
        o,
      ])
    )
    const refsById = new Map(mapped.externalRefs.map((r) => [r.externalId, r]))

    // First-party offering without canonical_model_id resolves via lab/bareName
    const opusOffering = offeringsByKey.get('anthropic/claude-opus-5-5')
    expect(opusOffering).toMatchObject({
      providerKey: 'anthropic',
      modelKey: 'claude-opus-5-5',
      routeKey: null,
      routeIdentity: '',
      rawModelIdentifier: 'claude-opus-5-5',
      sourceKey: 'models-dev',
    })
    expect(opusOffering?.optionDescriptors).toEqual([
      {
        semanticKey: 'reasoning.enabled',
        rawKey: 'reasoning',
        label: 'Reasoning',
        type: 'boolean',
      },
      {
        semanticKey: 'reasoning.effort',
        rawKey: 'reasoning_effort',
        label: 'Reasoning effort',
        type: 'select',
        options: ['low', 'medium', 'high', 'max'],
      },
      {
        semanticKey: 'reasoning.token-budget',
        rawKey: 'budget_tokens',
        label: 'Reasoning token budget',
        type: 'integer',
        min: 1024,
        max: 65536,
        unit: 'tokens',
      },
    ])
    for (const descriptor of opusOffering?.optionDescriptors ?? []) {
      expect(() =>
        aiRuntimeOptionDescriptorSchema.parse(descriptor)
      ).not.toThrow()
    }

    // Third-party offering with canonical_model_id resolves cleanly
    const orOpus = offeringsByKey.get('openrouter/anthropic/claude-opus-5.5')
    expect(orOpus?.modelKey).toBe('claude-opus-5-5')
    expect(orOpus?.metadata.cost).toEqual({ input: 5, output: 25 })

    // Fast mode cost copied raw into AiProviderModel.metadata for Phase 7
    const solOffering = offeringsByKey.get('openai/gpt-6.2-sol')
    expect(solOffering?.metadata).toMatchObject({
      cost: {
        input: 2,
        output: 10,
        tiers: [
          { tier: { type: 'context', size: 272000 }, input: 4, output: 15 },
        ],
      },
      fastCost: { input: 4, output: 20 },
      limit: { context: 1050000, input: 922000, output: 128000 },
    })

    // Unmatched offerings are counted and never create models
    expect(mapped.unmatchedOfferings).toBe(2)
    expect(modelsByKey.has('unmatched-google-preview')).toBe(false)
    expect(modelsByKey.has('phantom-model')).toBe(false)

    // Capabilities, lifecycle, dates, zero-limits, reasoningOptions, externalRef
    const neon = modelsByKey.get('gemini-4-neon')!
    expect(neon.capabilities).toEqual({
      toolCall: true,
      reasoning: true,
      attachment: true,
      structuredOutput: true,
      temperature: false,
      inputText: true,
      inputImage: true,
      inputAudio: true,
      inputVideo: true,
      inputPdf: true,
      outputText: true,
      outputImage: true,
      outputAudio: true,
      outputVideo: false,
    })
    expect(neon.metadata).toEqual({
      reasoningOptions: [
        { type: 'effort', values: ['low', 'medium', 'high', 'xhigh'] },
      ],
    })
    expect(neon.releasedAt).toBe(BigInt(Date.UTC(2026, 10, 18) / 1000))
    expect(neon.lifecycle).toBe('active')

    // Lifecycle mappings & YYYY-MM dates & non-positive limits -> null
    expect(modelsByKey.get('gpt-6.1-terra')?.lifecycle).toBe('preview')
    const deepseek = modelsByKey.get('deepseek-v4')!
    expect(deepseek.lifecycle).toBe('deprecated')
    expect(deepseek.releasedAt).toBe(BigInt(Date.UTC(2026, 7, 1) / 1000))
    expect(deepseek.contextWindow).toBe(131072)
    expect(deepseek.maxOutputTokens).toBeNull()
    expect(modelsByKey.get('trinity-1')?.contextWindow).toBeNull()

    // External ref uses verified models.dev URL form
    expect(refsById.get('anthropic/claude-sonnet-5-5')).toEqual({
      entityType: 'model',
      entityKey: 'claude-sonnet-5-5',
      sourceKey: 'models-dev',
      externalId: 'anthropic/claude-sonnet-5-5',
      externalUrl: 'https://models.dev/models/anthropic/claude-sonnet-5-5',
    })
  })

  it('counts malformed entities individually without failing the parse', () => {
    const fixture = createModelsDevFixture()
    const raw = {
      providers: {
        ...fixture.providers,
        brokenProvider: { id: '', name: 123 },
        openai: {
          ...fixture.providers.openai,
          models: {
            ...fixture.providers.openai.models,
            badOffering: { id: '' },
          },
        },
      },
      models: {
        ...fixture.models,
        'no-slash-model': { id: 'no-slash-model', name: 'No Slash' },
        'bad/missing-name': { id: 'bad/missing-name' },
      },
    }

    const parsed = parseModelsDevCatalog(raw)
    expect(parsed.failures).toHaveLength(4)
    expect(
      parsed.failures.map((f) => `${f.entityType}:${f.id}`).sort()
    ).toEqual([
      'model:bad/missing-name',
      'model:no-slash-model',
      'offering:openai/badOffering',
      'provider:brokenProvider',
    ])
    expect(Object.keys(parsed.models)).toContain('anthropic/claude-sonnet-5-5')
  })
})
