import { describe, expect, it } from 'vitest'

import { hexColorSchema } from '../document-templates/schema.js'
import {
  BRAND_ACCENT_PRESETS,
  BRAND_APPEARANCES,
  BRAND_TOKEN_NAMES,
  DEFAULT_BRANDING,
  POWERED_BY_876_LABEL,
  SIDEBAR_TONES,
  accentForeground,
  brandScopeTokens,
  brandTokens,
  brandedEmailHtml,
  brandingSchema,
  isStatusGreen,
  contrastRatio,
  relativeLuminance,
  resolveBranding,
} from './index.js'

const NON_OBJECT_STORED: [unknown][] = [[undefined], [null], ['x']]

function channel(color: string, offset: number): number {
  return Number.parseInt(color.slice(offset, offset + 2), 16)
}

describe('brandingSchema', () => {
  it('accepts the default branding', () => {
    expect(brandingSchema.parse(DEFAULT_BRANDING)).toEqual({
      accentColor: '#2563eb',
      appearance: 'system',
      sidebarTone: 'light',
      showPoweredBy: false,
    })
  })

  it('rejects a non-boolean Powered-by flag', () => {
    expect(
      brandingSchema.safeParse({ ...DEFAULT_BRANDING, showPoweredBy: 'yes' })
        .success
    ).toBe(false)
  })

  it('rejects an unknown appearance', () => {
    expect(
      brandingSchema.safeParse({ ...DEFAULT_BRANDING, appearance: 'sepia' })
        .success
    ).toBe(false)
  })

  it('rejects an unknown sidebar tone', () => {
    expect(
      brandingSchema.safeParse({ ...DEFAULT_BRANDING, sidebarTone: 'blue' })
        .success
    ).toBe(false)
  })

  it('rejects a named accent color', () => {
    expect(
      brandingSchema.safeParse({ ...DEFAULT_BRANDING, accentColor: 'blue' })
        .success
    ).toBe(false)
  })

  it('rejects an extra key', () => {
    expect(
      brandingSchema.safeParse({ ...DEFAULT_BRANDING, logoFileId: 'file_abc' })
        .success
    ).toBe(false)
  })
})

describe('resolveBranding', () => {
  it.each(NON_OBJECT_STORED)(
    'falls back to the default branding for %j',
    (stored) => {
      expect(resolveBranding(stored)).toEqual(DEFAULT_BRANDING)
    }
  )

  it('resolves a stored brand and normalizes the accent color', () => {
    expect(
      resolveBranding({
        accentColor: '#E11D48',
        appearance: 'dark',
        sidebarTone: 'dark',
      })
    ).toEqual({
      accentColor: '#e11d48',
      appearance: 'dark',
      sidebarTone: 'dark',
      showPoweredBy: false,
    })
  })

  it('degrades only the malformed field', () => {
    expect(
      resolveBranding({ accentColor: 'nope', appearance: 'dark' })
    ).toEqual({
      accentColor: '#2563eb',
      appearance: 'dark',
      sidebarTone: 'light',
      showPoweredBy: false,
    })
  })
})

describe('BRAND_ACCENT_PRESETS', () => {
  it('declares a unique key per preset', () => {
    const keys = BRAND_ACCENT_PRESETS.map((preset) => preset.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('declares a unique color per preset', () => {
    const colors = BRAND_ACCENT_PRESETS.map((preset) => preset.color)
    expect(new Set(colors).size).toBe(colors.length)
  })

  it.each([...BRAND_ACCENT_PRESETS])(
    'declares a valid hex color for $key',
    (preset) => {
      expect(hexColorSchema.safeParse(preset.color).success).toBe(true)
      expect(hexColorSchema.parse(preset.color)).toBe(preset.color)
    }
  )

  it.each([...BRAND_ACCENT_PRESETS])('keeps $key away from green', (preset) => {
    const red = channel(preset.color, 1)
    const green = channel(preset.color, 3)
    const blue = channel(preset.color, 5)
    expect(green > red + 40 && green > blue + 40).toBe(false)
  })
})

describe('contrast helpers', () => {
  it('scores white against black at the WCAG maximum', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5)
  })

  it('scores a color against itself as the minimum ratio', () => {
    expect(contrastRatio('#2563eb', '#2563eb')).toBe(1)
  })

  it('is symmetric in its arguments', () => {
    expect(contrastRatio('#0f172a', '#facc15')).toBe(
      contrastRatio('#facc15', '#0f172a')
    )
  })

  it('computes zero relative luminance for black', () => {
    expect(relativeLuminance('#000000')).toBeCloseTo(0, 5)
  })

  it('computes full relative luminance for white', () => {
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 5)
  })

  it('picks white text on the default blue accent', () => {
    expect(accentForeground('#2563eb')).toBe('#ffffff')
  })

  it('picks near-black text on a pale yellow accent', () => {
    expect(accentForeground('#fde047')).toBe('#111827')
  })
})

describe('brand tokens', () => {
  it('returns exactly the three brand token values', () => {
    expect(brandTokens(DEFAULT_BRANDING)).toEqual({
      '--brand-accent': '#2563eb',
      '--brand-accent-foreground': '#ffffff',
      '--brand-accent-subtle': 'color-mix(in oklab, #2563eb 12%, transparent)',
    })
  })

  it('returns one value per declared token name', () => {
    expect(Object.keys(brandTokens(DEFAULT_BRANDING))).toEqual([
      ...BRAND_TOKEN_NAMES,
    ])
  })

  it('offers system, light and dark appearances', () => {
    expect([...BRAND_APPEARANCES]).toEqual(['system', 'light', 'dark'])
  })

  it('offers light and dark sidebar tones', () => {
    expect([...SIDEBAR_TONES]).toEqual(['light', 'dark'])
  })
})

describe('resolveBranding showPoweredBy', () => {
  it('keeps a stored true flag', () => {
    expect(
      resolveBranding({ ...DEFAULT_BRANDING, showPoweredBy: true })
    ).toEqual({ ...DEFAULT_BRANDING, showPoweredBy: true })
  })

  it('degrades a row stored before the flag existed to off', () => {
    expect(
      resolveBranding({
        accentColor: '#e11d48',
        appearance: 'dark',
        sidebarTone: 'dark',
      })
    ).toEqual({
      accentColor: '#e11d48',
      appearance: 'dark',
      sidebarTone: 'dark',
      showPoweredBy: false,
    })
  })
})

describe('brandScopeTokens', () => {
  it('returns the organization accent and its readable foreground', () => {
    expect(brandScopeTokens({ accentColor: '#2563eb' })).toEqual({
      '--org-brand-accent': '#2563eb',
      '--org-brand-accent-foreground': '#ffffff',
    })
  })

  it('picks a dark foreground for a pale accent', () => {
    expect(brandScopeTokens({ accentColor: '#fde68a' })).toEqual({
      '--org-brand-accent': '#fde68a',
      '--org-brand-accent-foreground': '#111827',
    })
  })
})

describe('isStatusGreen', () => {
  it.each(['#16a34a', '#22c55e', '#10b981', '#15803d', '#84cc16'])(
    'treats %s as green',
    (hex) => {
      expect(isStatusGreen(hex)).toBe(true)
    }
  )

  it.each([
    '#2563eb',
    '#e11d48',
    '#ea580c',
    '#d97706',
    '#7c3aed',
    '#0d9488',
    '#475569',
    '#000000',
    '#ffffff',
  ])('does not treat %s as green', (hex) => {
    expect(isStatusGreen(hex)).toBe(false)
  })

  it('accepts uppercase hex', () => {
    expect(isStatusGreen('#16A34A')).toBe(true)
  })

  it.each(['green', '#16a34', '', '16a34a'])(
    'returns false for malformed %j',
    (value) => {
      expect(isStatusGreen(value)).toBe(false)
    }
  )

  it('keeps every accent preset out of the green range', () => {
    expect(
      BRAND_ACCENT_PRESETS.filter((preset) => isStatusGreen(preset.color))
    ).toEqual([])
  })
})

describe('brandedEmailHtml', () => {
  const base = {
    bodyHtml: '<p>Hello Alejandra,</p>',
    branding: { ...DEFAULT_BRANDING, accentColor: '#e11d48' },
    organizationName: 'Reyes Freight',
    logoUrl: 'https://assets.876.test/logo.png',
  }

  it('embeds the body, the logo and the accent rule', () => {
    const html = brandedEmailHtml(base)

    expect(html).toContain('<p>Hello Alejandra,</p>')
    expect(html).toContain(
      '<img src="https://assets.876.test/logo.png" alt="Reyes Freight"'
    )
    expect(html).toContain('border-bottom:3px solid #e11d48')
  })

  it('falls back to the organization name when there is no logo', () => {
    const html = brandedEmailHtml({ ...base, logoUrl: null })

    expect(html).not.toContain('<img')
    expect(html).toContain('>Reyes Freight</span>')
  })

  it.each([
    'http://assets.876.test/logo.png',
    'javascript:alert(1)',
    'not a url',
  ])('drops a non-https logo url %j', (logoUrl) => {
    expect(brandedEmailHtml({ ...base, logoUrl })).not.toContain('<img')
  })

  it('escapes the organization name', () => {
    const html = brandedEmailHtml({
      ...base,
      logoUrl: null,
      organizationName: '<script>alert(1)</script> & "Co"',
    })

    expect(html).toContain(
      '&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;Co&quot;'
    )
    expect(html).not.toContain('<script>')
  })

  it('escapes quotes inside the logo url', () => {
    const html = brandedEmailHtml({
      ...base,
      logoUrl: 'https://assets.876.test/a.png?x="><script>',
    })

    expect(html).not.toContain('"><script>')
  })

  it('omits the Powered-by footer by default', () => {
    expect(brandedEmailHtml(base)).not.toContain(POWERED_BY_876_LABEL)
  })

  it('adds the Powered-by footer when the organization opts in', () => {
    const html = brandedEmailHtml({
      ...base,
      branding: { ...base.branding, showPoweredBy: true },
    })

    expect(html).toContain(`>${POWERED_BY_876_LABEL}</td>`)
  })

  it('replaces a malformed accent with the default', () => {
    const html = brandedEmailHtml({
      ...base,
      branding: { ...base.branding, accentColor: 'red;background:url(x)' },
    })

    expect(html).toContain('border-bottom:3px solid #2563eb')
    expect(html).not.toContain('url(x)')
  })
})
