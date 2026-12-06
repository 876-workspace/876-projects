import { describe, expect, it } from 'vitest'

import { resolveExecutionAttribution } from './execution-attribution.js'

describe('resolveExecutionAttribution', () => {
  it('does not expand a reported model into an unreported catalogue variant', () => {
    expect(
      resolveExecutionAttribution({
        modelKey: 'muse-spark-1.3',
        rawModelIdentifier: 'Muse Spark 1.3',
        modelName: 'Muse Spark 1.3 Contributor',
        modelProviderKey: 'meta',
        harnessKey: 'muse-code',
        routeKey: null,
        role: 'implementer',
      }).model.name
    ).toBe('Muse Spark 1.3')
  })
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

  it('falls back to brand identity resolution when the API projects nothing', () => {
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

  it('uses database catalog entries when provided to resolve route and model metadata', () => {
    expect(
      resolveExecutionAttribution(
        {
          modelKey: 'custom-model',
          rawModelIdentifier: null,
          modelProviderKey: null,
          harnessKey: 'custom-harness',
          routeKey: 'openrouter',
          role: 'implementer',
        },
        {
          models: [
            {
              key: 'custom-model',
              name: 'Custom Model',
              providerKey: 'openai',
              iconKey: null,
            },
          ],
          harnesses: [
            {
              key: 'custom-harness',
              name: 'Custom Harness',
              iconKey: 'harnesses/codex-cli',
            },
          ],
          routes: [
            {
              key: 'openrouter',
              name: 'OpenRouter',
              gatewayProviderKey: 'openrouter',
            },
          ],
        }
      )
    ).toMatchObject({
      model: {
        name: 'Custom Model',
        providerKey: 'openai',
        iconKey: 'providers/openai',
      },
      harness: { name: 'Custom Harness', iconKey: 'harnesses/codex-cli' },
      route: {
        key: 'openrouter',
        name: 'OpenRouter',
        gatewayProviderKey: 'openrouter',
      },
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

  it('prefers the exact runtime identifier over a broader catalogue name', () => {
    expect(
      resolveExecutionAttribution({
        modelKey: 'muse-spark-1.3',
        rawModelIdentifier: 'Muse Spark 1.3 Contributor',
        modelName: 'Muse Spark 1.3',
        modelProviderKey: 'meta',
        harnessKey: 'muse-code',
        routeKey: null,
        role: 'implementer',
      }).model.name
    ).toBe('Muse Spark 1.3 Contributor')
  })

  it('keeps routing qualifiers out of the exact runtime name', () => {
    expect(
      resolveExecutionAttribution({
        modelKey: 'muse-spark-1.3',
        rawModelIdentifier: 'Muse Spark 1.3 Contributor via Muse Code',
        modelName: 'Muse Spark 1.3',
        modelProviderKey: 'meta',
        harnessKey: 'muse-code',
        routeKey: null,
        role: 'implementer',
      }).model.name
    ).toBe('Muse Spark 1.3 Contributor')
  })

  it('never guesses a variant the runtime data does not provide', () => {
    expect(
      resolveExecutionAttribution({
        modelKey: 'muse-spark-1.3',
        rawModelIdentifier: null,
        modelProviderKey: null,
        harnessKey: 'muse-code',
        routeKey: null,
        role: 'implementer',
      }).model.name
    ).toBe('Muse Spark 1.3')
  })

  it('resolves the Muse harness separately from the exact model', () => {
    expect(
      resolveExecutionAttribution({
        modelKey: null,
        rawModelIdentifier: 'Muse Spark 1.3 Contributor',
        modelProviderKey: null,
        harnessKey: 'muse-code',
        routeKey: null,
        role: 'implementer',
      })
    ).toMatchObject({
      model: { name: 'Muse Spark 1.3 Contributor' },
      harness: { name: 'Muse Code', iconKey: 'harnesses/muse-code' },
    })
  })

  it('prefers the runtime configuration raw identifier over stored fields', () => {
    expect(
      resolveExecutionAttribution({
        modelKey: 'gpt-6-sol',
        rawModelIdentifier: 'gpt-6-sol',
        modelProviderKey: 'openai',
        harnessKey: 'codex-cli',
        routeKey: null,
        role: 'implementer',
        runtimeConfiguration: {
          model: {
            modelKey: null,
            rawIdentifier: 'Muse Spark 1.3 Contributor',
          },
          harness: { harnessKey: 'muse-code', version: null },
          route: { routeKey: null, rawProfile: null },
          options: [],
        },
      })
    ).toMatchObject({
      model: { name: 'Muse Spark 1.3 Contributor' },
      harness: { name: 'Muse Code' },
    })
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
