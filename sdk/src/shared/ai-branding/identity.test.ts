import { describe, expect, it } from 'vitest'
import { cleanRawModelIdentifier, resolveAiIdentity, resolveModelLogoKey } from './identity.js'

describe('canonical AI identity', () => {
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

describe('resolveModelLogoKey', () => {

  it('does not false-match unrelated prefixes for short family keys', () => {
    expect(resolveModelLogoKey({ model: 'hyper-1' })).toBeNull()
    expect(resolveModelLogoKey({ model: 'stepper-v2' })).toBeNull()
    expect(resolveModelLogoKey({ model: 'Private Model' })).toBeNull()
    expect(resolveModelLogoKey({})).toBeNull()
  })

  it('follows the resolution order: models/* iconKey -> family.logo -> family provider -> developerLogoKey -> iconKey -> null', () => {
    expect(
      resolveModelLogoKey({
        model: 'gemini-4-neon',
        iconKey: 'providers/google',
      })
    ).toBe('models/gemini')
    expect(
      resolveModelLogoKey({
        model: 'claude-sonnet-5-5',
        iconKey: 'organizations/anthropic',
        developerLogoKey: 'providers/anthropic',
      })
    ).toBe('models/claude')
    expect(
      resolveModelLogoKey({
        model: 'gpt-6-luna',
        iconKey: 'models/gemini',
        developerLogoKey: 'organizations/openai',
      })
    ).toBe('models/gemini')
    expect(
      resolveModelLogoKey({
        model: 'unknown-model',
        developerLogoKey: 'providers/openai',
      })
    ).toBe('providers/openai')
    expect(
      resolveModelLogoKey({
        model: 'unknown-model',
        developerLogoKey: 'providers/openai',
        iconKey: 'providers/google',
      })
    ).toBe('providers/openai')
    expect(
      resolveModelLogoKey({
        model: null,
        iconKey: 'providers/google',
      })
    ).toBe('providers/google')
    expect(
      resolveModelLogoKey({
        model: null,
        iconKey: 'models/gemini',
      })
    ).toBe('models/gemini')
    expect(
      resolveModelLogoKey({
        model: null,
        iconKey: 'models/claude',
      })
    ).toBe('models/claude')
  })

  it('returns null when resolved logos are absent from the manifest', () => {
    expect(
      resolveModelLogoKey({ model: 'gemini-4-neon' }, {})
    ).toBeNull()
    expect(
      resolveModelLogoKey({ model: 'gpt-6-luna' }, {})
    ).toBeNull()
    expect(
      resolveModelLogoKey({ iconKey: 'models/nonexistent' })
    ).toBeNull()
    expect(
      resolveModelLogoKey({
        model: 'unknown-model',
        developerLogoKey: 'organizations/nonexistent',
      })
    ).toBeNull()
  })
})
