import { describe, expect, it } from 'vitest'

import {
  CANONICAL_REASONING_EFFORTS,
  REASONING_EFFORTS,
  isCanonicalReasoningEffort,
  isLegacyReasoningEffort,
} from './delivery-enums.js'
import {
  aiDiscoveredHarnessModelSchema,
  aiExecutionOptionSchema,
  aiHarnessModelSchema,
  aiModelObservationSchema,
  aiRuntimeOptionDescriptorSchema,
  executionConfigurationSchema,
  isEffortSupported,
  normalizeRawModelIdentifier,
  normalizeSelectOptions,
  recordDiscoveredHarnessModelsInputSchema,
  recordDiscoveredHarnessModelsResultSchema,
  resolveCanonicalReasoningEffort,
} from './ai-runtime.js'

describe('canonical reasoning vocabulary', () => {
  it('includes max as a canonical write value', () => {
    expect(CANONICAL_REASONING_EFFORTS).toContain('max')
    expect(isCanonicalReasoningEffort('max')).toBe(true)
  })

  it('keeps ultra readable but out of the canonical set', () => {
    expect(REASONING_EFFORTS).toContain('ultra')
    expect(CANONICAL_REASONING_EFFORTS).not.toContain('ultra')
    expect(isCanonicalReasoningEffort('ultra')).toBe(false)
    expect(isLegacyReasoningEffort('ultra')).toBe(true)
  })

  it('preserves legacy ultra as raw instead of inventing meaning', () => {
    expect(resolveCanonicalReasoningEffort('ultra')).toEqual({
      canonical: null,
      raw: 'ultra',
    })
    expect(resolveCanonicalReasoningEffort(null)).toEqual({
      canonical: null,
      raw: null,
    })
  })
})

describe('provider reasoning goldens', () => {
  it('rejects none for GPT-6 Astra but supports max', () => {
    const astra = ['low', 'medium', 'high', 'xhigh', 'max']
    expect(isEffortSupported('none', astra)).toBe(false)
    expect(isEffortSupported('max', astra)).toBe(true)
  })

  it('supports none for GPT-6 Luna', () => {
    expect(
      isEffortSupported('none', [
        'none',
        'low',
        'medium',
        'high',
        'xhigh',
        'max',
      ])
    ).toBe(true)
  })

  it('rejects minimal for Gemini 3.8 Flash but supports medium', () => {
    const flash = ['low', 'medium', 'high']
    expect(isEffortSupported('minimal', flash)).toBe(false)
    expect(isEffortSupported('medium', flash)).toBe(true)
  })

  it('supports xhigh for Grok 4.7 and maps it for Grok 4.5', () => {
    expect(isEffortSupported('xhigh', ['low', 'medium', 'high', 'xhigh'])).toBe(
      true
    )
    expect(resolveCanonicalReasoningEffort('xhigh', { xhigh: 'high' })).toEqual(
      { canonical: 'high', raw: 'xhigh' }
    )
  })

  it('supports max for DeepSeek V4.1 Flash', () => {
    expect(isEffortSupported('max', ['low', 'high', 'max'])).toBe(true)
  })

  it('rejects none for GLM-5.3 and supports max', () => {
    const glm53 = ['low', 'high', 'max']
    expect(isEffortSupported('none', glm53)).toBe(false)
    expect(isEffortSupported('max', glm53)).toBe(true)
  })

  it('models MiniMax thinking as reasoning.mode, never effort', () => {
    const descriptor = aiRuntimeOptionDescriptorSchema.parse({
      semanticKey: 'reasoning.mode',
      rawKey: 'thinking',
      label: 'Thinking',
      type: 'select',
      options: ['enabled', 'adaptive', 'disabled'],
      defaultValue: 'enabled',
    })
    expect(descriptor.semanticKey).toBe('reasoning.mode')
    expect(descriptor).not.toMatchObject({ semanticKey: 'reasoning.effort' })
  })

  it('models Amp ultra as harness.mode, never canonical effort', () => {
    const descriptor = aiRuntimeOptionDescriptorSchema.parse({
      semanticKey: 'harness.mode',
      rawKey: 'mode',
      type: 'select',
      options: ['low', 'medium', 'high', 'ultra'],
    })
    expect(descriptor.semanticKey).toBe('harness.mode')
    expect(resolveCanonicalReasoningEffort('ultra').canonical).toBeNull()
  })
})

describe('execution option provenance', () => {
  it('distinguishes explicit none, unsupported, and unreported', () => {
    const explicit = aiExecutionOptionSchema.parse({
      semanticKey: 'reasoning.effort',
      rawKey: 'reasoningEffort',
      requestedValue: 'none',
      effectiveValue: 'none',
      canonicalValue: 'none',
      source: 'explicit',
      reportedBy: 'harness',
    })
    const unsupported = aiExecutionOptionSchema.parse({
      semanticKey: 'reasoning.effort',
      source: 'unsupported',
      reportedBy: 'adapter',
    })
    const unreported = aiExecutionOptionSchema.parse({
      semanticKey: 'reasoning.effort',
      source: 'unreported',
      reportedBy: 'harness',
    })
    expect(
      new Set([explicit.source, unsupported.source, unreported.source]).size
    ).toBe(3)
  })

  it('captures a T3-controlled Codex execution without conflation', () => {
    const snapshot = executionConfigurationSchema.parse({
      model: { modelKey: 'gpt-6.1-sol', rawIdentifier: 'gpt-6.1-sol' },
      harness: {
        harnessKey: 'codex-cli',
        version: '0.30.0',
        controllerHarnessKey: 't3-code',
      },
      route: { routeKey: 'native', rawProfile: null },
      options: [
        {
          semanticKey: 'reasoning.effort',
          rawKey: 'reasoningEffort',
          requestedValue: 'high',
          effectiveValue: 'high',
          canonicalValue: 'high',
          source: 'explicit',
          reportedBy: 'harness',
        },
      ],
    })
    expect(snapshot.harness.controllerHarnessKey).toBe('t3-code')
    expect(snapshot.harness.harnessKey).toBe('codex-cli')
  })

  it('captures an OpenCode variant alongside canonical reasoning', () => {
    const snapshot = executionConfigurationSchema.parse({
      model: {
        modelKey: 'claude-sonnet-5-5',
        rawIdentifier: 'anthropic/claude-sonnet-5-5',
      },
      harness: { harnessKey: 'opencode', version: null },
      route: { routeKey: 'openrouter', rawProfile: null },
      options: [
        {
          semanticKey: 'runtime.variant',
          rawKey: 'variant',
          requestedValue: 'max',
          effectiveValue: 'max',
          source: 'explicit',
          reportedBy: 'harness',
        },
      ],
    })
    expect(snapshot.options[0]?.semanticKey).toBe('runtime.variant')
  })
})

describe('observations', () => {
  it('preserves case in identifiers from sources without an explicit normalization policy', () => {
    expect(normalizeRawModelIdentifier('  private/CaseSensitive  ')).toBe(
      'private/CaseSensitive'
    )
    expect(normalizeRawModelIdentifier('private/CaseSensitive')).not.toBe(
      normalizeRawModelIdentifier('private/casesensitive')
    )
  })
  it('records unknown models without inventing canonical identity', () => {
    const observation = aiModelObservationSchema.parse({
      object: 'projects.ai-model-observation',
      id: 'aiobs_1',
      tenantId: null,
      rawModelIdentifier: 'new-provider/new-model',
      normalizedIdentifier: normalizeRawModelIdentifier(
        'new-provider/new-model'
      ),
      harnessKey: 'kilo-code',
      routeKey: null,
      reportedProviderKey: null,
      firstSeenAt: 1790000000,
      lastSeenAt: 1790000000,
      occurrenceCount: 1,
      resolvedModelKey: null,
      resolutionStatus: 'unresolved',
      createdAt: 1790000000,
      updatedAt: 1790000000,
    })
    expect(observation.resolvedModelKey).toBeNull()
    expect(observation.normalizedIdentifier).toBe('new-provider/new-model')
  })

  it('parses harness-model bindings with per-harness descriptors', () => {
    const binding = aiHarnessModelSchema.parse({
      object: 'projects.ai-harness-model',
      id: 'aihm_1',
      harnessKey: 'codex-cli',
      modelKey: 'gpt-6-astra',
      routeKey: 'native',
      rawModelIdentifier: 'gpt-6-astra',
      displayName: null,
      status: 'active',
      optionDescriptors: [
        {
          semanticKey: 'reasoning.effort',
          rawKey: 'reasoning_effort',
          type: 'select',
          options: ['low', 'medium', 'high', 'xhigh', 'max'],
        },
        {
          semanticKey: 'reasoning.mode',
          rawKey: 'reasoning_mode',
          type: 'select',
          options: ['standard', 'pro'],
        },
      ],
      sourceKey: 'openai',
      firstSeenAt: null,
      lastSeenAt: null,
      lastVerifiedAt: null,
      createdAt: 1790000000,
      updatedAt: 1790000000,
    })
    expect(binding.optionDescriptors).toHaveLength(2)
  })

  it('lifts shorthand string options into value objects', () => {
    expect(normalizeSelectOptions(['low', 'high'])).toEqual([
      { value: 'low', label: null, canonicalValue: null },
      { value: 'high', label: null, canonicalValue: null },
    ])
  })

  it('validates per-machine and per-account discovered harness model contracts', () => {
    const input = recordDiscoveredHarnessModelsInputSchema.parse({
      machineId: 'machine_1',
      harnessKey: 'codex',
      accountRef: 'acct_hash_1',
      models: [{ rawModelIdentifier: 'gpt-7-new' }],
    })
    expect(input.mode).toBe('snapshot')
    expect(input.models[0]!.source).toBe('probe')

    expect(
      recordDiscoveredHarnessModelsInputSchema.safeParse({
        machineId: 'machine_1',
        harnessKey: 'codex',
        accountRef: 'bad|ref',
        models: [{ rawModelIdentifier: 'gpt-7-new' }],
      }).success
    ).toBe(false)

    expect(
      recordDiscoveredHarnessModelsInputSchema.safeParse({
        machineId: 'machine_1',
        harnessKey: 'codex',
        accountRef: 'acct_hash_1',
        models: [{ rawModelIdentifier: '--flag-injection' }],
      }).success
    ).toBe(false)

    const item = aiDiscoveredHarnessModelSchema.parse({
      object: 'projects.ai-discovered-harness-model',
      id: 'aidhm_1',
      tenantId: 'tnt_1',
      machineId: 'machine_1',
      harnessKey: 'codex-cli',
      accountRef: 'acct_hash_1',
      rawModelIdentifier: 'gpt-7-new',
      canonicalModelKey: null,
      observationId: 'aiobs_1',
      source: 'probe',
      harnessVersion: '1.2.0',
      loginFingerprint: 'abc123',
      configLocation: '~/.codex',
      status: 'active',
      firstSeenAt: 1790000000,
      lastSeenAt: 1790000000,
      createdAt: 1790000000,
      updatedAt: 1790000000,
    })
    const result = recordDiscoveredHarnessModelsResultSchema.parse({
      object: 'projects.ai-discovered-harness-models-sync',
      machineId: 'machine_1',
      harnessKey: 'codex-cli',
      accountRef: 'acct_hash_1',
      recorded: 1,
      markedMissing: 0,
      observationsCreatedOrUpdated: 1,
      items: [item],
    })
    expect(result.items).toHaveLength(1)
  })
})
