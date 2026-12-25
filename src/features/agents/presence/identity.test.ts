import { describe, expect, it } from 'vitest'
import {
  isGenericAgentName,
  prettifyModelName,
  resolvePresenceIdentity,
  stripReasoningEffortSuffix,
} from './identity'

describe('resolvePresenceIdentity', () => {
  it.each([
    ['claude-duet', 'Claude Duet', 'harnesses/claude-duet'],
    ['Claude Duet', 'Claude Duet', 'harnesses/claude-duet'],
    ['codex-cloud', 'Codex cloud', 'harnesses/codex-cli'],
    ['grok-bot', 'Grok Bot', 'harnesses/grok-build'],
    ['Cloud agent', 'Cloud agent', 'icons/cloud'],
  ])('names %s and gives it its own mark', (harness, name, iconKey) => {
    expect(resolvePresenceIdentity({ harness })).toMatchObject({
      harnessName: name,
      harnessIconKey: iconKey,
    })
  })
  it('drops generic model names and unknown marks', () => {
    const id = resolvePresenceIdentity({
      harness: null,
      model: 'general-purpose',
    })
    expect(id.modelName).toBeNull()
    expect(id.modelIconKey).toBeNull()
    expect(id.harnessName).toBe('Unknown harness')
  })
  it('keeps a pre-release provider namespace and uses a generic model mark', () => {
    expect(
      resolvePresenceIdentity({
        harness: 'codex',
        model: 'secret-labs/stealth-v7-preview',
      })
    ).toMatchObject({
      modelName: 'Secret Labs/stealth V7 Preview',
      modelIconKey: null,
    })
  })
  it('preserves the raw harness name with a null icon key when unknown', () => {
    expect(
      resolvePresenceIdentity({
        harness: 'custom-cli_v2',
        model: 'gpt-6.2-sol',
      })
    ).toMatchObject({
      harnessName: 'custom-cli_v2',
      harnessIconKey: null,
      modelName: 'GPT 6.2 Sol',
    })
  })
})

describe('prettifyModelName', () => {
  it('merges version digits and strips dates', () => {
    expect(prettifyModelName('claude-haiku-4-5-20251001')).toBe(
      'Claude Haiku 4.5'
    )
  })

  it('names a gateway-routed DeepSeek model without its vendor prefix', () => {
    expect(prettifyModelName('deepseek/deepseek-v4.1-flash')).toBe(
      'DeepSeek V4.1 Flash'
    )
    expect(prettifyModelName('deepseek-v4.1-flash', 'high')).toBe(
      'DeepSeek V4.1 Flash'
    )
    expect(
      resolvePresenceIdentity({
        harness: 'codex-cli',
        model: 'deepseek/deepseek-v4.1-flash',
      })
    ).toMatchObject({
      harnessName: 'Codex',
      modelName: 'DeepSeek V4.1 Flash',
      modelIconKey: 'providers/deepseek',
    })
  })

  it('strips trailing reasoning effort levels without dropping model tiers like qwen4-max', () => {
    expect(prettifyModelName('gemini-4-neon-high', 'high')).toBe(
      'Gemini 4 Neon'
    )
    expect(prettifyModelName('gemini-4-neon-xhigh')).toBe('Gemini 4 Neon')
    expect(prettifyModelName('Gemini 4 Neon (Medium)')).toBe('Gemini 4 Neon')
    expect(prettifyModelName('claude-opus-5-5-max', 'max')).toBe(
      'Claude Opus 5.5'
    )
    expect(prettifyModelName('qwen4-max', 'high')).toBe('Qwen4 Max')
    expect(prettifyModelName('qwen4-max', 'max')).toBe('Qwen4 Max')
    expect(stripReasoningEffortSuffix('gemini-4-neon-high', 'high')).toEqual({
      model: 'gemini-4-neon',
      inferredEffort: 'high',
    })
  })
})

it('flags generic names', () => {
  expect(isGenericAgentName('general-purpose')).toBe(true)
  expect(isGenericAgentName('Restore the Live card')).toBe(false)
})
