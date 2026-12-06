import { describe, expect, it } from 'vitest'
import { parseOpenRouterCatalog } from '../sources/openrouter.js'
import {
  OPENROUTER_AUTHOR_TO_LAB,
  extractOpenRouterModelName,
  mapOpenRouterAuthorToLab,
  mapOpenRouterCatalog,
} from '../sources/openrouter.mapping.js'

function sampleModel(overrides: Record<string, unknown> = {}) {
  return {
    id: 'anthropic/claude-opus-4.6',
    canonical_slug: 'anthropic/claude-4.6-opus-20260205',
    hugging_face_id: null,
    is_open_weight: false,
    name: 'Anthropic: Claude Opus 4.6',
    created: 1770219050,
    description: 'Frontier Claude model',
    context_length: 1000000,
    architecture: {
      input_modalities: ['text', 'image', 'file'],
      output_modalities: ['text'],
    },
    top_provider: {
      context_length: 1000000,
      max_completion_tokens: 128000,
    },
    pricing: {
      prompt: '0.000005',
      completion: '0.000025',
      input_cache_read: '0.0000005',
      input_cache_write: '0.00000625',
    },
    supported_parameters: [
      'tools',
      'reasoning',
      'structured_outputs',
      'temperature',
    ],
    reasoning: {
      mandatory: false,
      supported_efforts: ['max', 'high', 'medium', 'low'],
      default_effort: 'high',
    },
    expiration_date: null,
    knowledge_cutoff: '2025-05-31',
    ...overrides,
  }
}

describe('openrouter author mapping & name helpers', () => {
  it('maps verified OpenRouter authors to models.dev lab keys', () => {
    expect(OPENROUTER_AUTHOR_TO_LAB).toMatchObject({
      'x-ai': 'xai',
      'z-ai': 'zhipuai',
      mistralai: 'mistral',
      'meta-llama': 'meta',
      qwen: 'alibaba',
      bytedance: 'bytedance-seed',
      elorian: 'elorian-labs',
      'ibm-granite': 'ibm',
    })
    expect(mapOpenRouterAuthorToLab('x-ai')).toBe('xai')
    expect(mapOpenRouterAuthorToLab('z-ai')).toBe('zhipuai')
    expect(mapOpenRouterAuthorToLab('mistralai')).toBe('mistral')
    expect(mapOpenRouterAuthorToLab('meta-llama')).toBe('meta')
    expect(mapOpenRouterAuthorToLab('anthropic')).toBe('anthropic')
  })

  it('extracts the part after ": " in model names and preserves names without it', () => {
    expect(extractOpenRouterModelName('Anthropic: Claude Opus 4.6')).toBe(
      'Claude Opus 4.6'
    )
    expect(extractOpenRouterModelName('Tinsel Alpha')).toBe('Tinsel Alpha')
  })
})

describe('mapOpenRouterCatalog', () => {
  it('skips ~ rolling aliases and :batch variants, and aliases :free onto the base model', () => {
    const parsed = parseOpenRouterCatalog({
      data: [
        sampleModel({
          id: '~google/gemini-neon-latest',
          name: 'Google: Gemini Neon Latest',
        }),
        sampleModel({
          id: 'google/gemini-4-neon:batch',
          name: 'Google: Gemini 4 Neon (Batch)',
        }),
        sampleModel({
          id: 'meta-llama/llama-4-scout',
          name: 'Meta: Llama 4 Scout',
          pricing: { prompt: '0.0000001', completion: '0.0000002' },
        }),
        sampleModel({
          id: 'meta-llama/llama-4-scout:free',
          name: 'Meta: Llama 4 Scout (free)',
          pricing: { prompt: '0', completion: '0' },
        }),
        sampleModel({
          id: 'unknown-lab/orphan-model:free',
          name: 'Unknown: Orphan (free)',
          pricing: { prompt: '0', completion: '0' },
        }),
      ],
    })

    const mapped = mapOpenRouterCatalog(parsed)

    expect(mapped.skipped).toEqual({
      rollingAlias: 1,
      batchVariant: 1,
      freeVariantAliased: 1,
      freeVariantUnmatched: 1,
    })
    expect(mapped.modelsToCreate.map((m) => m.key)).toEqual(['llama-4-scout'])
    expect(mapped.providerModels).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          providerKey: 'openrouter',
          modelKey: 'llama-4-scout',
          rawModelIdentifier: 'meta-llama/llama-4-scout',
        }),
        expect.objectContaining({
          providerKey: 'openrouter',
          modelKey: 'llama-4-scout',
          rawModelIdentifier: 'meta-llama/llama-4-scout:free',
          metadata: expect.objectContaining({
            pricing: { prompt: '0', completion: '0' },
            variant: 'free',
          }),
        }),
      ])
    )
    // Free variant does not create a second AiModel or external ref.
    expect(mapped.externalRefs.map((r) => r.externalId)).toEqual([
      'meta-llama/llama-4-scout',
    ])
  })

  it('resolves existing models through all four resolution steps in order without creating duplicates', () => {
    const parsed = parseOpenRouterCatalog({
      data: [
        // Step 1: AiProviderModel with providerKey 'openrouter'
        sampleModel({
          id: 'anthropic/claude-opus-4.6',
          canonical_slug: 'anthropic/claude-4.6-opus-20260205',
        }),
        // Step 2: external ref (by canonical_slug)
        sampleModel({
          id: 'openai/gpt-6.2-sol',
          canonical_slug: 'openai/gpt-6.2-sol-20261001',
        }),
        // Step 3: hugging_face_id against huggingface external ref
        sampleModel({
          id: 'qwen/qwen4-35b-a3b',
          canonical_slug: 'qwen/qwen4-35b-a3b-20261203',
          hugging_face_id: 'Qwen/Qwen4-35B-A3B',
        }),
        // Step 4: normalized bare key ('.' vs '-') when mapped author matches developer
        sampleModel({
          id: 'z-ai/glm-5.4',
          canonical_slug: 'z-ai/glm-5.4-20261201',
          name: 'Z.ai: GLM 5.4',
        }),
        // Step 4 guard: same normalized bare key, WRONG developer -> creates new model with collision prefix!
        sampleModel({
          id: 'other-lab/glm-5-4',
          canonical_slug: 'other-lab/glm-5-4',
          name: 'Other Lab: GLM 5.4',
        }),
      ],
    })

    const mapped = mapOpenRouterCatalog(parsed, {
      existingModelsByKey: new Map([
        [
          'claude-opus-4-6',
          {
            key: 'claude-opus-4-6',
            developerOrgKey: 'anthropic',
            providerKey: 'anthropic',
          },
        ],
        [
          'gpt-6.2-sol',
          {
            key: 'gpt-6.2-sol',
            developerOrgKey: 'openai',
            providerKey: 'openai',
          },
        ],
        [
          'qwen4-35b-a3b',
          {
            key: 'qwen4-35b-a3b',
            developerOrgKey: 'alibaba',
            providerKey: 'alibaba',
          },
        ],
        [
          'glm-5-4',
          {
            key: 'glm-5-4',
            developerOrgKey: 'zhipuai',
            providerKey: 'zhipuai',
          },
        ],
      ]),
      existingOpenRouterProviderModels: new Map([
        ['anthropic/claude-opus-4.6', 'claude-opus-4-6'],
      ]),
      existingOpenRouterExternalRefs: new Map([
        ['openai/gpt-6.2-sol-20261001', 'gpt-6.2-sol'],
      ]),
      existingHuggingFaceExternalRefs: new Map([
        ['Qwen/Qwen4-35B-A3B', 'qwen4-35b-a3b'],
      ]),
      existingOrganizationKeys: new Set([
        'anthropic',
        'openai',
        'alibaba',
        'zhipuai',
      ]),
      existingProviderKeys: new Set([
        'anthropic',
        'openai',
        'alibaba',
        'zhipuai',
        'openrouter',
      ]),
    })

    expect(mapped.resolution).toEqual({
      byProviderModel: 1,
      byExternalRef: 1,
      byHuggingFace: 1,
      byNormalizedKey: 1,
      created: 1,
    })

    // Only the colliding model from other-lab was created, prefixed with its lab key (D03).
    expect(mapped.modelsToCreate).toHaveLength(1)
    expect(mapped.modelsToCreate[0]).toMatchObject({
      key: 'other-lab-glm-5-4',
      developerOrgKey: 'other-lab',
      sourceKey: 'openrouter',
    })
    expect(mapped.conflicts).toHaveLength(1)
    expect(mapped.organizations.map((o) => o.key)).toEqual(['other-lab'])

    // Every resolved model gets an openrouter AiProviderModel + external ref.
    expect(
      mapped.providerModels.map((p) => [p.rawModelIdentifier, p.modelKey])
    ).toEqual([
      ['anthropic/claude-opus-4.6', 'claude-opus-4-6'],
      ['openai/gpt-6.2-sol', 'gpt-6.2-sol'],
      ['other-lab/glm-5-4', 'other-lab-glm-5-4'],
      ['qwen/qwen4-35b-a3b', 'qwen4-35b-a3b'],
      ['z-ai/glm-5.4', 'glm-5-4'],
    ])
  })

  it('creates an unresolved model with mapped capabilities, reasoningOptions, raw pricing, no family, and unknown author org', () => {
    const parsed = parseOpenRouterCatalog({
      data: [
        sampleModel({
          id: 'newlab/aurora-2',
          name: 'NewLab: Aurora 2',
          description: 'Fast new model',
          created: 1770000000,
          context_length: 256000,
          top_provider: {
            context_length: 256000,
            max_completion_tokens: 32000,
          },
          architecture: {
            input_modalities: ['text', 'image', 'file'],
            output_modalities: ['text'],
          },
          supported_parameters: [
            'tools',
            'include_reasoning',
            'structured_outputs',
          ],
          reasoning: {
            mandatory: false,
            supported_efforts: ['low', 'medium', 'high'],
            default_effort: 'medium',
          },
          knowledge_cutoff: '2026-09-01',
          pricing: {
            prompt: '0.000001',
            completion: '0.000004',
            input_cache_read: '-1',
          },
        }),
      ],
    })

    const mapped = mapOpenRouterCatalog(parsed)

    expect(mapped.organizations).toEqual([
      expect.objectContaining({
        key: 'newlab',
        sourceKey: 'openrouter',
      }),
    ])
    expect(mapped.modelsToCreate).toEqual([
      expect.objectContaining({
        key: 'aurora-2',
        name: 'Aurora 2',
        description: 'Fast new model',
        developerOrgKey: 'newlab',
        providerKey: 'newlab',
        familyKey: null,
        contextWindow: 256000,
        maxOutputTokens: 32000,
        releasedAt: 1770000000n,
        knowledgeCutoff: '2026-09-01',
        lifecycle: 'active',
        sourceKey: 'openrouter',
        capabilities: expect.objectContaining({
          toolCall: true,
          reasoning: true,
          structuredOutput: true,
          inputText: true,
          inputImage: true,
          inputPdf: true,
          outputText: true,
        }),
        metadata: {
          reasoningOptions: [
            { type: 'effort', values: ['low', 'medium', 'high'] },
          ],
        },
      }),
    ])
    expect(mapped.providerModels[0]?.metadata.pricing).toEqual({
      prompt: '0.000001',
      completion: '0.000004',
      input_cache_read: '-1',
    })
  })
})
