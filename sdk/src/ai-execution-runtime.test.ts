import { describe, expect, it } from 'vitest'

import {
  buildExecutionConfiguration,
  resolveExecutionReasoningCanonical,
  runtimeSelectionInputSchema,
  effectiveRuntimeSelection,
  canonicalRuntimeIntent,
  executionUsageInputSchema,
  runtimeSelectionsFromSnapshot,
} from './ai-execution-runtime.js'

describe('buildExecutionConfiguration', () => {
  it('replaces earlier snapshot reasoning when a running selection is refined', () => {
    const previous = buildExecutionConfiguration({
      rawReasoningEffort: 'high',
      options: [{ key: 'service-tier', value: 'priority' }],
    })
    const selected = effectiveRuntimeSelection(
      { runtime: { rawReasoningEffort: 'superthink' } },
      {
        rawReasoningEffort: 'high',
        options: runtimeSelectionsFromSnapshot(previous),
      }
    )
    const snapshot = buildExecutionConfiguration(selected)
    expect(snapshot.options).toMatchObject([
      { semanticKey: 'service-tier', effectiveValue: 'priority' },
      {
        semanticKey: 'reasoning.effort',
        effectiveValue: 'superthink',
        canonicalValue: null,
      },
    ])
  })
  it('round-trips typed values and supplied provenance', () => {
    const input = runtimeSelectionInputSchema.parse({
      modelKey: 'm'.repeat(150),
      options: [
        {
          key: 'reasoning.enabled',
          value: false,
          source: 'explicit',
          reportedBy: 'adapter',
        },
        {
          key: 'reasoning.token-budget',
          value: 16000,
          source: 'provider-default',
          requestedValue: 0,
          effectiveValue: 16000,
          reportedBy: 'provider',
        },
        { key: 'reasoning.effort', value: 'high' },
      ],
    })
    const snapshot = buildExecutionConfiguration(input)
    expect(snapshot.model.modelKey).toHaveLength(150)
    expect(snapshot.options).toMatchObject([
      { effectiveValue: false, source: 'explicit', reportedBy: 'adapter' },
      { requestedValue: 0, effectiveValue: 16000, source: 'provider-default' },
      { effectiveValue: 'high', canonicalValue: 'high', source: 'unreported' },
    ])
  })

  it('rejects new canonical ultra while preserving arbitrary raw strings', () => {
    expect(
      runtimeSelectionInputSchema.safeParse({ reasoningEffort: 'ultra' })
        .success
    ).toBe(false)
    expect(
      runtimeSelectionInputSchema.parse({ rawReasoningEffort: 'superthink' })
        .rawReasoningEffort
    ).toBe('superthink')
  })

  it('preserves omitted usage fields and rejects cumulative metric clears', () => {
    expect(executionUsageInputSchema.parse({ outputTokens: 350 })).toEqual({
      outputTokens: 350,
    })
    expect(
      executionUsageInputSchema.safeParse({ inputTokens: null }).success
    ).toBe(false)
    expect(
      executionUsageInputSchema.safeParse({ inputTokens: 2 ** 31 }).success
    ).toBe(false)
  })

  it('applies canonical patches including explicit clears and compares all runtime options', () => {
    const selection = effectiveRuntimeSelection(
      {
        modelKey: 'legacy',
        runtime: { modelKey: 'canonical', routeKey: null },
      },
      { routeKey: 'old', options: [{ key: 'service-tier', value: 'standard' }] }
    )
    expect(selection).toMatchObject({
      modelKey: 'canonical',
      routeKey: null,
      options: [{ key: 'service-tier', value: 'standard' }],
    })
    expect(canonicalRuntimeIntent(selection)).not.toBe(
      canonicalRuntimeIntent({
        ...selection,
        options: [{ key: 'service-tier', value: 'priority' }],
      })
    )
  })

  it('does not infer explicit provenance from a raw value', () => {
    const snapshot = buildExecutionConfiguration({
      harnessKey: 'codex-cli',
      reasoningEffort: 'high',
      rawReasoningEffort: 'high',
    })
    expect(
      snapshot.options.find(
        (option) => option.semanticKey === 'reasoning.effort'
      )
    ).toMatchObject({ source: 'unreported', canonicalValue: 'high' })
  })

  it('records unreported reasoning instead of inventing none', () => {
    const snapshot = buildExecutionConfiguration({ harnessKey: 'opencode' })
    expect(
      snapshot.options.find(
        (option) => option.semanticKey === 'reasoning.effort'
      )
    ).toMatchObject({ source: 'unreported', canonicalValue: null })
  })

  it('preserves legacy ultra raw with null canonical', () => {
    const snapshot = buildExecutionConfiguration({
      harnessKey: 'amp',
      reasoningEffort: 'ultra',
      rawReasoningEffort: 'ultra',
    })
    expect(
      snapshot.options.find(
        (option) => option.semanticKey === 'reasoning.effort'
      )
    ).toMatchObject({ requestedValue: 'ultra', canonicalValue: null })
    expect(
      resolveExecutionReasoningCanonical({ reasoningEffort: 'ultra' })
    ).toBeNull()
  })

  it('keeps unknown option keys intact under custom', () => {
    const snapshot = buildExecutionConfiguration({
      harnessKey: 'opencode',
      options: [{ key: 'variant', value: 'max' }],
    })
    const custom = snapshot.options.find(
      (option) => option.semanticKey === 'custom'
    )
    expect(custom).toMatchObject({
      rawKey: 'variant',
      requestedValue: 'max',
      source: 'unreported',
    })
  })

  it('resolves canonical reasoning from raw when normalized is absent', () => {
    expect(
      resolveExecutionReasoningCanonical({ rawReasoningEffort: 'xhigh' })
    ).toBe('xhigh')
  })
})
