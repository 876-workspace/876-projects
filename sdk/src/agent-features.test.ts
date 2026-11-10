import { describe, expect, it } from 'vitest'
import {
  AGENT_FEATURES,
  effectiveFeature,
  featurePersonalKey,
  featurePolicyKey,
  findTriggerWords,
  removeTriggerWords,
} from './agent-features.js'

describe('agent features', () => {
  describe('effectiveFeature', () => {
    it('computes effective policy taking the more restrictive setting or inheriting', () => {
      expect(effectiveFeature('allow', 'inherit')).toBe('allow')
      expect(effectiveFeature('allow', 'disable')).toBe('disable')
      expect(effectiveFeature('disable', 'allow')).toBe('disable')
      expect(effectiveFeature('ask', 'allow')).toBe('ask')
      expect(effectiveFeature('disable', 'inherit')).toBe('disable')
      expect(effectiveFeature('ask', 'inherit')).toBe('ask')
      expect(effectiveFeature('allow', 'ask')).toBe('ask')
      expect(effectiveFeature('ask', 'disable')).toBe('disable')
    })
  })

  describe('findTriggerWords', () => {
    it('finds workflow trigger word when present as a whole word', () => {
      const trigger = 'ultra' + 'code'
      const text = 'please use ' + trigger + ' now'
      expect(findTriggerWords(text)).toEqual([trigger])
    })

    it('finds nothing when word is part of another word', () => {
      const nonTrigger = 'ultra' + 'coder'
      const text = 'please use ' + nonTrigger + ' now'
      expect(findTriggerWords(text)).toEqual([])
    })

    it('matches case-insensitively', () => {
      const triggerUpper = ('ultra' + 'code').toUpperCase()
      const text = 'please use ' + triggerUpper + ' now'
      expect(findTriggerWords(text)).toEqual(['ultra' + 'code'])
    })
  })

  describe('removeTriggerWords', () => {
    it('replaces trigger word with [removed] when feature is not allowed', () => {
      const trigger = 'ultra' + 'code'
      const text = 'please use ' + trigger + ' now'
      const res = removeTriggerWords(text, [])
      expect(res.text).toBe('please use [removed] now')
      expect(res.removed).toEqual([trigger])
    })

    it('keeps trigger word when feature is allowed', () => {
      const trigger = 'ultra' + 'code'
      const text = 'please use ' + trigger + ' now'
      const res = removeTriggerWords(text, ['claude-workflow'])
      expect(res.text).toBe(text)
      expect(res.removed).toEqual([])
    })

    it('removes multiple occurrences', () => {
      const trigger = 'ultra' + 'code'
      const text = trigger + ' and ' + trigger
      const res = removeTriggerWords(text, [])
      expect(res.text).toBe('[removed] and [removed]')
      expect(res.removed).toEqual([trigger])
    })
  })

  describe('metadata and helpers', () => {
    it('feature keys are unique and harnesses are known', () => {
      const keys = AGENT_FEATURES.map((f) => f.key)
      expect(new Set(keys).size).toBe(keys.length)

      const knownHarnesses = ['claude-code', 'codex']
      for (const feature of AGENT_FEATURES) {
        expect(knownHarnesses).toContain(feature.harness)
      }
    })

    it('featurePolicyKey and featurePersonalKey formats', () => {
      expect(featurePolicyKey('codex-goals')).toBe('agents.feature.codex-goals')
      expect(featurePersonalKey('codex-goals')).toBe(
        'agents.feature.codex-goals.personal'
      )
    })
  })
})
