import { describe, expect, it } from 'vitest'
import { resolveDocumentTemplate } from './resolve.js'
import { documentTemplateOverridesSchema } from './schema.js'

describe('background pattern settings', () => {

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
})
