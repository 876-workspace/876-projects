import { describe, expect, it } from 'vitest'

import {
  isStorablePlan,
  normalizeAgyTier,
  normalizeClaudePlan,
  normalizeCodexPlan,
  normalizeGrokPlan,
} from './plan-label.js'

describe('plan-label normalization', () => {
  describe('normalizeClaudePlan', () => {
    it('maps claude_pro to pro', () => {
      expect(
        normalizeClaudePlan({
          organizationType: 'claude_pro',
          rateLimitTier: 'default_claude_ai',
        })
      ).toBe('pro')
    })

    it('maps claude_max with 20x tier and claude_ultra to ultra', () => {
      expect(
        normalizeClaudePlan({
          organizationType: 'claude_max',
          rateLimitTier: 'default_claude_max_20x',
        })
      ).toBe('ultra')
      expect(
        normalizeClaudePlan({
          organizationType: 'claude_max',
          rateLimitTier: '20X',
        })
      ).toBe('ultra')
      expect(
        normalizeClaudePlan({
          organizationType: 'claude_ultra',
        })
      ).toBe('ultra')
    })

    it('maps claude_max without 20x tier (including 5x) to max', () => {
      expect(
        normalizeClaudePlan({
          organizationType: 'claude_max',
          rateLimitTier: 'default_claude_max_5x',
        })
      ).toBe('max')
      expect(
        normalizeClaudePlan({
          organizationType: 'claude_max',
        })
      ).toBe('max')
      expect(
        normalizeClaudePlan({
          organizationType: 'claude_max',
          rateLimitTier: null,
        })
      ).toBe('max')
    })

    it('maps claude_team, claude_enterprise, and claude_free', () => {
      expect(normalizeClaudePlan({ organizationType: 'claude_team' })).toBe(
        'team'
      )
      expect(
        normalizeClaudePlan({ organizationType: 'claude_enterprise' })
      ).toBe('enterprise')
      expect(normalizeClaudePlan({ organizationType: 'claude_free' })).toBe(
        'free'
      )
    })

    it('returns null for unknown or non-string Claude plans', () => {
      expect(normalizeClaudePlan({})).toBeNull()
      expect(normalizeClaudePlan({ organizationType: null })).toBeNull()
      expect(normalizeClaudePlan({ organizationType: 42 })).toBeNull()
      expect(normalizeClaudePlan({ organizationType: '' })).toBeNull()
      expect(
        normalizeClaudePlan({ organizationType: 'claude_secret_tier' })
      ).toBeNull()
      expect(normalizeClaudePlan({ organizationType: 'pro' })).toBeNull()
    })
  })

  describe('normalizeCodexPlan', () => {
    it.each([
      ['plus', 'plus'],
      ['PLUS', 'plus'],
      ['pro', 'pro'],
      ['pro_200', 'pro-200'],
      ['pro200', 'pro-200'],
      ['pro-200', 'pro-200'],
      ['pro_500', 'pro-500'],
      ['pro_100', 'pro-100'],
      ['go', 'go'],
      ['business', 'business'],
      ['team', 'business'],
      ['free', 'free'],
    ])('maps %s to %s', (input, expected) => {
      expect(normalizeCodexPlan(input)).toBe(expected)
    })

    it('returns null for unknown or non-string Codex plans', () => {
      expect(normalizeCodexPlan(undefined)).toBeNull()
      expect(normalizeCodexPlan(null)).toBeNull()
      expect(normalizeCodexPlan(123)).toBeNull()
      expect(normalizeCodexPlan('')).toBeNull()
      expect(normalizeCodexPlan('enterprise_secret')).toBeNull()
      expect(normalizeCodexPlan('chatgpt_plus')).toBeNull()
    })
  })

  describe('normalizeAgyTier', () => {
    it.each([
      ['free', 'free'],
      ['FREE', 'free'],
      ['Pro', 'pro'],
      ['pro', 'pro'],
      ['ULTRA', 'ultra'],
      ['  ultra  ', 'ultra'],
    ])('maps %s to %s', (input, expected) => {
      expect(normalizeAgyTier(input)).toBe(expected)
    })

    it('returns null for unknown or non-string Antigravity tiers', () => {
      expect(normalizeAgyTier(undefined)).toBeNull()
      expect(normalizeAgyTier(null)).toBeNull()
      expect(normalizeAgyTier({})).toBeNull()
      expect(normalizeAgyTier('')).toBeNull()
      expect(normalizeAgyTier('max')).toBeNull()
      expect(normalizeAgyTier('custom-tier')).toBeNull()
    })
  })

  describe('normalizeGrokPlan', () => {
    it('keeps the provider spelling of a tier', () => {
      expect(normalizeGrokPlan('SuperGrok')).toBe('SuperGrok')
      expect(normalizeGrokPlan('  SuperGrok  ')).toBe('SuperGrok')
    })

    it('rejects a tier that is not a short name', () => {
      expect(normalizeGrokPlan('')).toBeNull()
      expect(normalizeGrokPlan('Super Grok')).toBeNull()
      expect(normalizeGrokPlan('hidden@example.com')).toBeNull()
      expect(normalizeGrokPlan(20)).toBeNull()
    })

    it('stores a Grok tier and refuses other sources outside the known set', () => {
      expect(
        isStorablePlan({ label: 'SuperGrok', source: 'grok-billing' })
      ).toBe(true)
      expect(
        isStorablePlan({ label: ' SuperGrok', source: 'grok-billing' })
      ).toBe(false)
      expect(
        isStorablePlan({ label: 'Token Pass', source: 'vercel-gateway' })
      ).toBe(false)
      expect(isStorablePlan({ label: 'pro', source: 'agy-quota' })).toBe(true)
    })
  })
})
