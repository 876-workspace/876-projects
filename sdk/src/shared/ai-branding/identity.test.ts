import { describe, expect, it } from 'vitest'
import {
  AI_HARNESSES,
  cleanRawModelIdentifier,
  resolveAiIdentity,
} from './identity.js'

describe('canonical AI identity', () => {
  it('excludes the legacy Gemini CLI from selectable harnesses', () => {
    expect(AI_HARNESSES.some(({ key }) => key === 'gemini-cli')).toBe(false)
    expect(AI_HARNESSES.some(({ key }) => key === 'antigravity')).toBe(true)
  })
  it.each([
    ['codex', 'Codex', 'harnesses/codex-cli'],
    [' Codex CLI ', 'Codex', 'harnesses/codex-cli'],
    ['CLAUDE_CODE', 'Claude Code', 'harnesses/claude-code'],
    ['muse', 'Muse Code', 'harnesses/muse-code'],
    ['muse-code', 'Muse Code', 'harnesses/muse-code'],
    ['gemini-cli', 'Gemini CLI (legacy)', 'harnesses/gemini-cli'],
    ['agy', 'Antigravity', 'harnesses/antigravity'],
    ['Muse Spark (Muse Code)', 'Muse Code', 'harnesses/muse-code'],
    ['OpenCode', 'OpenCode', 'harnesses/opencode'],
    ['hermes', 'Hermes', 'harnesses/hermes-agent'],
    ['hermes-agent', 'Hermes', 'harnesses/hermes-agent'],
    ['pi', 'Pi', 'harnesses/pi'],
    ['cline', 'Cline', 'harnesses/cline'],
  ])('normalizes %s', (harness, name, iconKey) => {
    expect(resolveAiIdentity({ harness, model: 'gpt-6-sol' })).toMatchObject({
      harness: { name, iconKey },
      model: { name: 'GPT 6 Sol', iconKey: 'providers/openai' },
      unresolved: false,
    })
  })
  it('keeps unknown values deterministic and neutral', () => {
    expect(resolveAiIdentity({ harness: 'Custom', model: 'Private' })).toEqual({
      harness: { key: 'custom', name: 'Custom', iconKey: null },
      model: {
        key: 'private',
        name: 'Private',
        iconKey: null,
        providerKey: null,
      },
      role: null,
      unresolved: true,
    })
  })
  it('preserves the precise GPT 6.1 Sol variant without identifier dashes', () => {
    expect(
      resolveAiIdentity({ harness: 'codex', model: 'gpt-6.1-sol' }).model.name
    ).toBe('GPT 6.1 Sol')
  })
  it('keeps distinct GPT versions distinct', () => {
    expect(resolveAiIdentity({ model: 'gpt-6-sol' }).model.name).toBe(
      'GPT 6 Sol'
    )
    expect(resolveAiIdentity({ model: 'gpt-6.1-sol' }).model.name).toBe(
      'GPT 6.1 Sol'
    )
  })
  it('formats versionless GPT identifiers instead of echoing raw keys', () => {
    expect(resolveAiIdentity({ model: 'gptreview' })).toMatchObject({
      model: {
        name: 'GPT Review',
        iconKey: 'providers/openai',
        providerKey: 'openai',
      },
      unresolved: true,
    })
    expect(resolveAiIdentity({ model: 'gpt' }).model.name).toBe('GPT')
  })
  it('keeps parenthetical qualifiers on server display names', () => {
    expect(resolveAiIdentity({ model: 'GPT-6 Sol (DB)' }).model.name).toBe(
      'GPT 6 Sol (DB)'
    )
  })
})

describe('cleanRawModelIdentifier', () => {
  it('preserves meaningful version and preview qualifiers', () => {
    expect(cleanRawModelIdentifier('Claude Opus (4.6)')).toBe(
      'Claude Opus (4.6)'
    )
    expect(cleanRawModelIdentifier('GPT 6.1 Sol (Preview)')).toBe(
      'GPT 6.1 Sol (Preview)'
    )
    expect(cleanRawModelIdentifier('Muse Spark (Muse Code)')).toBe('Muse Spark')
  })
  it('strips routing qualifiers from raw runtime model identifiers', () => {
    expect(
      cleanRawModelIdentifier('Muse Spark (muse-spark) via Muse Code')
    ).toBe('Muse Spark')
    expect(cleanRawModelIdentifier('gpt-6.1-sol')).toBe('gpt-6.1-sol')
    expect(
      resolveAiIdentity({
        model: cleanRawModelIdentifier('Muse Spark (muse-spark) via Muse Code'),
      })
    ).toMatchObject({
      model: { name: 'Muse Spark', providerKey: 'meta' },
    })
    expect(
      resolveAiIdentity({ model: 'muse-spark-1.3-contributor' }).model.name
    ).toBe('Muse Spark 1.3 Contributor')
  })
})
