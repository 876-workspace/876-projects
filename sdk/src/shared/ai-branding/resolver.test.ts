import { describe, expect, it } from 'vitest'

import type { AiBrandManifest } from './types.js'
import {
  fallbackInitials,
  isKnownDeliveryIcon,
  resolveBrandIcon,
  resolveHarnessBrand,
  resolveModelBrand,
  resolveProviderBrand,
} from './resolver.js'

const manifest: AiBrandManifest = {
  'providers/anthropic': {
    iconKey: 'providers/anthropic',
    category: 'providers',
    file: 'providers/anthropic.svg',
    url: '/providers/anthropic.svg',
    monochrome: false,
    source: 'manual',
  },
  'models/gemini': {
    iconKey: 'models/gemini',
    category: 'models',
    file: 'models/gemini.svg',
    url: '/models/gemini.svg',
    monochrome: false,
    source: 'manual',
  },
  'harnesses/claude-code': {
    iconKey: 'harnesses/claude-code',
    category: 'harnesses',
    file: 'harnesses/claude-code.svg',
    url: '/harnesses/claude-code.svg',
    monochrome: false,
    source: 'manual',
  },
  'harnesses/codex-cli': {
    iconKey: 'harnesses/codex-cli',
    category: 'harnesses',
    file: 'harnesses/codex-cli.svg',
    url: '/harnesses/codex-cli.svg',
    monochrome: false,
    source: 'manual',
  },
}

describe('resolveBrandIcon', () => {
  it('returns the manifest entry for a known icon key', () => {
    expect(resolveBrandIcon('providers/anthropic', manifest)).toMatchObject({
      url: '/providers/anthropic.svg',
      monochrome: false,
    })
  })

  it('returns null for an unknown icon key', () => {
    expect(resolveBrandIcon('providers/zhipu', manifest)).toBeNull()
  })
})

describe('resolveModelBrand', () => {
  it('prefers the model-specific icon', () => {
    expect(
      resolveModelBrand(
        { modelKey: 'gemini', providerKey: 'google', name: 'Gemini' },
        manifest
      )
    ).toEqual({
      kind: 'asset',
      iconKey: 'models/gemini',
      url: '/models/gemini.svg',
      monochrome: false,
    })
  })

  it('falls back to the provider icon', () => {
    expect(
      resolveModelBrand(
        {
          modelKey: 'claude-sonnet-5-5',
          providerKey: 'anthropic',
          name: 'Claude Sonnet 5.5',
        },
        manifest
      )
    ).toEqual({
      kind: 'asset',
      iconKey: 'providers/anthropic',
      url: '/providers/anthropic.svg',
      monochrome: false,
    })
  })

  it('falls back to initials for an unknown model', () => {
    expect(
      resolveModelBrand(
        { modelKey: 'superai-x9', providerKey: 'superai', name: 'SuperAI X9' },
        manifest
      )
    ).toEqual({ kind: 'initials', initials: 'SX' })
  })
})

describe('resolveHarnessBrand', () => {
  it('resolves a known harness icon with its monochrome flag', () => {
    expect(
      resolveHarnessBrand(
        { harnessKey: 'codex-cli', name: 'Codex CLI' },
        manifest
      )
    ).toEqual({
      kind: 'asset',
      iconKey: 'harnesses/codex-cli',
      url: '/harnesses/codex-cli.svg',
      monochrome: false,
    })
  })

  it('never borrows a provider logo for an unknown harness', () => {
    expect(
      resolveHarnessBrand(
        { harnessKey: 'future-cli', organizationKey: null, name: 'future-cli' },
        manifest
      )
    ).toEqual({ kind: 'initials', initials: 'F' })
  })
})

describe('resolveProviderBrand', () => {
  it('falls back to initials for an unknown provider', () => {
    expect(
      resolveProviderBrand({ providerKey: 'zhipu', name: 'Zhipu' }, manifest)
    ).toEqual({ kind: 'initials', initials: 'Z' })
  })
})

describe('fallbackInitials', () => {
  it.each([
    ['Claude Sonnet 5.5', 'CS'],
    ['GPT', 'G'],
    ['  future-cli  ', 'F'],
    ['', '?'],
  ])('renders %s as %s', (name, initials) => {
    expect(fallbackInitials(name)).toBe(initials)
  })
})

describe('isKnownDeliveryIcon', () => {
  it('checks membership in the brand manifest', () => {
    expect(isKnownDeliveryIcon('providers/anthropic', manifest)).toBe(true)
    expect(isKnownDeliveryIcon('harnesses/codex-cli', manifest)).toBe(true)
    expect(isKnownDeliveryIcon('providers/missing', manifest)).toBe(false)
  })
})
