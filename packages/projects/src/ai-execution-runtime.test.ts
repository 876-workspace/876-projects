import { describe, expect, it } from 'vitest'

import {
  buildExecutionConfiguration,
  resolveExecutionReasoningCanonical,
} from './ai-execution-runtime'

describe('buildExecutionConfiguration', () => {
  it('marks reported reasoning without raw detail as harness-default', () => {
    const snapshot = buildExecutionConfiguration({
      harnessKey: 'claude-code',
      modelKey: 'claude-sonnet-5-5',
      reasoningEffort: 'high',
    })
    const effort = snapshot.options.find(
      (option) => option.semanticKey === 'reasoning.effort'
    )
    expect(effort).toMatchObject({
      canonicalValue: 'high',
      source: 'harness-default',
      reportedBy: 'harness',
    })
  })

  it('marks raw-reported reasoning as explicit', () => {
    const snapshot = buildExecutionConfiguration({
      harnessKey: 'codex-cli',
      reasoningEffort: 'high',
      rawReasoningEffort: 'high',
    })
    expect(
      snapshot.options.find(
        (option) => option.semanticKey === 'reasoning.effort'
      )
    ).toMatchObject({ source: 'explicit', canonicalValue: 'high' })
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
      source: 'explicit',
    })
  })

  it('resolves canonical reasoning from raw when normalized is absent', () => {
    expect(
      resolveExecutionReasoningCanonical({ rawReasoningEffort: 'xhigh' })
    ).toBe('xhigh')
  })
})
