import { describe, expect, it } from 'vitest'
import { resolveAiIdentity } from './identity'

describe('canonical AI identity', () => {
  it.each([
    ['codex', 'Codex', 'harnesses/codex-cli'],
    [' Codex CLI ', 'Codex', 'harnesses/codex-cli'],
    ['CLAUDE_CODE', 'Claude Code', 'harnesses/claude-code'],
    ['Muse Spark (Muse Code)', 'Muse Code', 'harnesses/muse-code'],
    ['OpenCode', 'OpenCode', 'harnesses/opencode'],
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
})
