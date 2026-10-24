import { describe, expect, it } from 'vitest'
import type { AiHarness, AiModel } from '@876/projects/contracts'
import { resolveExecutionDisplayAttribution } from '../ai-catalog.attribution.js'

function model(overrides: Partial<AiModel> = {}): AiModel {
  return {
    object: 'projects.ai-model',
    id: 'model_1',
    key: 'gpt-6-sol',
    name: 'GPT-6 Sol',
    providerKey: 'openai',
    iconKey: 'providers/openai',
    aliases: [],
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

function harness(overrides: Partial<AiHarness> = {}): AiHarness {
  return {
    object: 'projects.ai-harness',
    id: 'harness_1',
    key: 'codex-cli',
    name: 'Codex CLI',
    iconKey: 'harnesses/codex-cli',
    providerKey: null,
    capabilities: [],
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  } as AiHarness
}

describe('resolveExecutionDisplayAttribution', () => {
  it('does not replace an exact runtime model with an older catalogue key', () => {
    expect(
      resolveExecutionDisplayAttribution(
        {
          modelKey: 'gpt-6-sol',
          rawModelIdentifier: 'gpt-6.1-sol',
          harnessKey: 'codex',
        },
        [model()],
        []
      )
    ).toMatchObject({ modelName: 'GPT 6.1 Sol', attributionResolution: 'raw' })
  })
  it('keeps catalogue display names verbatim', () => {
    expect(
      resolveExecutionDisplayAttribution(
        {
          modelKey: 'gpt-6-sol',
          rawModelIdentifier: 'gpt-6-sol',
          harnessKey: 'codex-cli',
        },
        [model({ name: 'GPT-6 Sol (DB)' })],
        [harness()]
      )
    ).toMatchObject({
      modelName: 'GPT 6 Sol (DB)',
      harnessName: 'Codex CLI',
      attributionResolution: 'catalogue',
    })
  })

  it('strips routing qualifiers from uncatalogued raw identifiers', () => {
    expect(
      resolveExecutionDisplayAttribution(
        {
          modelKey: null,
          rawModelIdentifier: 'Muse Spark (muse-spark) via Muse Code',
          harnessKey: 'muse-code',
        },
        [],
        []
      )
    ).toMatchObject({
      modelName: 'Muse Spark',
      attributionResolution: 'raw',
    })
  })

  it('does not assign a brand icon to an uncatalogued public-looking ID', () => {
    expect(
      resolveExecutionDisplayAttribution(
        {
          modelKey: null,
          rawModelIdentifier: 'claude-private-new',
          harnessKey: 'new-agent',
        },
        [],
        []
      )
    ).toMatchObject({
      modelIconKey: null,
      harnessIconKey: null,
      attributionResolution: 'raw',
    })
  })

  it('does not collapse case-sensitive raw IDs into a catalogue match', () => {
    expect(
      resolveExecutionDisplayAttribution(
        {
          modelKey: 'gpt-6-sol',
          rawModelIdentifier: 'GPT-6-SOL',
          harnessKey: null,
        },
        [model()],
        []
      )
    ).toMatchObject({ modelIconKey: null, attributionResolution: 'raw' })
  })

  it('returns nulls when nothing identifies the execution', () => {
    expect(
      resolveExecutionDisplayAttribution(
        { modelKey: null, rawModelIdentifier: null, harnessKey: null },
        [],
        []
      )
    ).toMatchObject({
      modelName: null,
      harnessName: null,
      attributionResolution: 'unknown',
    })
  })
})
