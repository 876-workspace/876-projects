import { describe, expect, it } from 'vitest'
import {
  isGenericAgentName,
  prettifyModelName,
  resolvePresenceIdentity,
  stripReasoningEffortSuffix,
} from './identity'

describe('resolvePresenceIdentity', () => {
  it.each([
    [
      'claude-code',
      'gpt-6.1-stealth',
      'harnesses/claude-code',
      'providers/openai',
      'Claude Code',
      'GPT 6.1 Stealth',
    ],
    [
      'claude-code',
      'Claude Opus 5 5',
      'harnesses/claude-code',
      'providers/anthropic',
      'Claude Code',
      'Claude Opus 5.5',
    ],
    [
      'claude-code',
      'claude-sonnet-5-5',
      'harnesses/claude-code',
      'providers/anthropic',
      'Claude Code',
      'Claude Sonnet 5.5',
    ],
    [
      'claude-code',
      'claude-opus-5-5',
      'harnesses/claude-code',
      'providers/anthropic',
      'Claude Code',
      'Claude Opus 5.5',
    ],
    [
      'codex',
      'gpt-6.1-sol',
      'harnesses/codex-cli',
      'providers/openai',
      'Codex',
      'GPT 6.1 Sol',
    ],
    [
      'opencode',
      'opencode/glm-5.3-flash-free',
      'harnesses/opencode',
      'providers/zhipu',
      'OpenCode',
      'GLM 5.3 Flash Free',
    ],
    [
      'claude',
      'gemini-3-pro',
      'harnesses/claude-code',
      'providers/google',
      'Claude Code',
      'Gemini 3 Pro',
    ],
    [
      'agy',
      'gemini-4-neon',
      'harnesses/antigravity',
      'providers/google',
      'Antigravity',
      'Gemini 4 Neon',
    ],
    [
      'pi',
      'claude-sonnet-5-5',
      'harnesses/pi',
      'providers/anthropic',
      'Pi',
      'Claude Sonnet 5.5',
    ],
    [
      'hermes',
      'gpt-6.2-sol',
      'harnesses/hermes-agent',
      'providers/openai',
      'Hermes',
      'GPT 6.2 Sol',
    ],
  ])('%s + %s', (harness, model, hIcon, mIcon, hName, mName) => {
    expect(resolvePresenceIdentity({ harness, model })).toEqual({
      harnessName: hName,
      harnessIconKey: hIcon,
      modelIconKey: mIcon,
      modelName: mName,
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
