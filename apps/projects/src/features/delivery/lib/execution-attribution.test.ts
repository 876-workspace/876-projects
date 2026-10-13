import { describe, expect, it } from 'vitest'

import { resolveExecutionAttribution } from './execution-attribution'

describe('resolveExecutionAttribution', () => {
  it('uses the catalogue label when the raw identifier is the canonical key', () => {
    expect(
      resolveExecutionAttribution({
        modelKey: 'gpt-6-sol',
        rawModelIdentifier: 'gpt-6-sol',
        modelName: 'GPT-6 Sol',
        modelProviderKey: 'openai',
        harnessKey: 'codex-cli',
        routeKey: null,
        role: 'implementer',
      }).model.name
    ).toBe('GPT 6 Sol')
  })

  it('preserves a reported variant when the API supplies a broader catalogue name', () => {
    expect(
      resolveExecutionAttribution({
        modelKey: 'gpt-6-luna',
        rawModelIdentifier: 'GPT-6.1 Luna',
        modelName: 'GPT-6 Luna',
        modelProviderKey: 'openai',
        harnessKey: 'codex-cli',
        routeKey: null,
        role: 'implementer',
      }).model.name
    ).toBe('GPT 6.1 Luna')
  })

  it('prefers API-projected database attribution over static lookup', () => {
    expect(
      resolveExecutionAttribution({
        modelKey: 'gpt-6-sol',
        rawModelIdentifier: null,
        modelProviderKey: 'openai',
        harnessKey: 'codex-cli',
        routeKey: null,
        role: 'implementer',
        modelName: 'GPT-6 Sol (DB)',
        harnessName: 'Codex CLI (DB)',
        modelIconKey: 'providers/openai',
        harnessIconKey: 'harnesses/codex-cli',
      })
    ).toMatchObject({
      model: { name: 'GPT 6 Sol (DB)', iconKey: 'providers/openai' },
      harness: { name: 'Codex CLI (DB)', iconKey: 'harnesses/codex-cli' },
    })
  })

  it('falls back to the static catalogue when the API projects nothing', () => {
    expect(
      resolveExecutionAttribution({
        modelKey: 'gpt-6-sol',
        rawModelIdentifier: null,
        modelProviderKey: null,
        harnessKey: 'codex-cli',
        routeKey: null,
        role: 'implementer',
        modelName: null,
        harnessName: null,
        modelIconKey: null,
        harnessIconKey: null,
      })
    ).toMatchObject({
      model: { name: 'GPT 6 Sol', iconKey: 'providers/openai' },
      harness: { name: 'Codex', iconKey: 'harnesses/codex-cli' },
    })
  })

  it('strips routing qualifiers from raw runtime identifiers', () => {
    expect(
      resolveExecutionAttribution({
        modelKey: null,
        rawModelIdentifier: 'Muse Spark (muse-spark) via Muse Code',
        modelProviderKey: null,
        harnessKey: 'muse-code',
        routeKey: null,
        role: 'implementer',
      }).model.name
    ).toBe('Muse Spark')
  })

  it('keeps unknown identities renderable without catalogue data', () => {
    expect(
      resolveExecutionAttribution({
        modelKey: null,
        rawModelIdentifier: null,
        modelProviderKey: null,
        harnessKey: null,
        routeKey: null,
        role: 'implementer',
      })
    ).toMatchObject({
      model: { name: 'Unknown model', iconKey: undefined },
      harness: { name: 'Unknown harness', iconKey: undefined },
    })
  })
})
