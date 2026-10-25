import { describe, expect, it } from 'vitest'
import {
  isGenericAgentName,
  prettifyModelName,
  resolvePresenceIdentity,
} from './identity'

describe('resolvePresenceIdentity', () => {
  it.each([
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
})

describe('prettifyModelName', () => {
  it('merges version digits and strips dates', () => {
    expect(prettifyModelName('claude-haiku-4-5-20251001')).toBe(
      'Claude Haiku 4.5'
    )
  })
})

it('flags generic names', () => {
  expect(isGenericAgentName('general-purpose')).toBe(true)
  expect(isGenericAgentName('Restore the Live card')).toBe(false)
})
