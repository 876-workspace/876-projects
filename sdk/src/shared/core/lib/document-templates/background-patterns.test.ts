import { describe, expect, it } from 'vitest'

import { layoutDefaults } from './layouts.js'
import { resolveDocumentTemplate } from './resolve.js'
import {
  DOCUMENT_BACKGROUND_PATTERNS,
  DOCUMENT_BACKGROUND_PATTERN_LABELS,
  DOCUMENT_TEMPLATE_LAYOUT_KEYS,
  documentTemplateOverridesSchema,
} from './schema.js'

describe('background pattern settings', () => {
  it.each([...DOCUMENT_TEMPLATE_LAYOUT_KEYS])(
    'defaults %s to no pattern on the page, header and footer',
    (layout) => {
      const settings = layoutDefaults(layout, 'invoice')

      expect(settings.general.backgroundPattern).toBe('none')
      expect(settings.header.backgroundPattern).toBe('none')
      expect(settings.footer.backgroundPattern).toBe('none')
      expect(settings.general.backgroundPatternOpacity).toBe(0.12)
    }
  )

  it('resolves a stored template saved before patterns existed', () => {
    const resolved = resolveDocumentTemplate('standard', 'invoice', {
      general: { fontSize: 10 },
      header: { show: true },
      footer: { show: true },
    })

    expect(resolved.general.backgroundPattern).toBe('none')
    expect(resolved.header.backgroundPatternOpacity).toBe(0.12)
    expect(resolved.footer.backgroundPattern).toBe('none')
  })

  it('applies a stored pattern override to its own section only', () => {
    const resolved = resolveDocumentTemplate('standard', 'invoice', {
      header: { backgroundPattern: 'waves', backgroundPatternOpacity: 0.3 },
    })

    expect(resolved.header.backgroundPattern).toBe('waves')
    expect(resolved.header.backgroundPatternOpacity).toBe(0.3)
    expect(resolved.general.backgroundPattern).toBe('none')
    expect(resolved.footer.backgroundPattern).toBe('none')
  })

  it('rejects an unknown pattern key', () => {
    const result = documentTemplateOverridesSchema.safeParse({
      general: { backgroundPattern: 'paisley' },
    })

    expect(result.success).toBe(false)
  })

  it.each([0.01, 0.41, -1])('rejects opacity %s', (opacity) => {
    const result = documentTemplateOverridesSchema.safeParse({
      footer: { backgroundPatternOpacity: opacity },
    })

    expect(result.success).toBe(false)
  })

  it.each([0.04, 0.4])('accepts boundary opacity %s', (opacity) => {
    const result = documentTemplateOverridesSchema.safeParse({
      footer: { backgroundPatternOpacity: opacity },
    })

    expect(result.success).toBe(true)
  })

  it('labels every pattern and lists none first', () => {
    expect(DOCUMENT_BACKGROUND_PATTERNS[0]).toBe('none')
    expect(Object.keys(DOCUMENT_BACKGROUND_PATTERN_LABELS).sort()).toEqual(
      [...DOCUMENT_BACKGROUND_PATTERNS].sort()
    )
  })
})
