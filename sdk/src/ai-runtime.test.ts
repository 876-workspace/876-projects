import { describe, expect, it } from 'vitest'
import {
  isEffortSupported,
  normalizeRawModelIdentifier,
  normalizeSelectOptions,
  resolveCanonicalReasoningEffort,
} from './ai-runtime.js'

describe('canonical reasoning vocabulary', () => {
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
  it('supports xhigh for Grok 4.7 and maps it for Grok 4.5', () => {
    expect(isEffortSupported('xhigh', ['low', 'medium', 'high', 'xhigh'])).toBe(
      true
    )
    expect(resolveCanonicalReasoningEffort('xhigh', { xhigh: 'high' })).toEqual(
      { canonical: 'high', raw: 'xhigh' }
    )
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

  it('lifts shorthand string options into value objects', () => {
    expect(normalizeSelectOptions(['low', 'high'])).toEqual([
      { value: 'low', label: null, canonicalValue: null },
      { value: 'high', label: null, canonicalValue: null },
    ])
  })
})
