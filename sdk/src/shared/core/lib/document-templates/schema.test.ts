import { describe, expect, it } from 'vitest'

import { layoutDefaults } from './layouts.js'
import {
  documentTemplateOverridesSchema,
  documentTemplateSettingsSchema,
  hexColorSchema,
  templateFileIdSchema,
} from './schema.js'

const VALID_COLORS: [string, string][] = [
  ['#1f6feb', '#1f6feb'],
  ['#1F6FEB', '#1f6feb'],
  ['  #1f6feb ', '#1f6feb'],
  ['  #1F6FEB  ', '#1f6feb'],
]

const INVALID_COLORS: [unknown][] = [
  ['#fff'],
  ['red'],
  ['#12345g'],
  [''],
  ['rgb(0, 0, 0)'],
  [123],
  [null],
]

const INVALID_FILE_IDS: [unknown][] = [
  ['file_'],
  ['abc'],
  ['file_../../x'],
  ['https://x/y.png'],
  [''],
]

describe('hexColorSchema', () => {
  it.each(VALID_COLORS)('normalizes %j to %j', (input, expected) => {
    expect(hexColorSchema.parse(input)).toBe(expected)
  })

  it.each(INVALID_COLORS)('rejects %j', (value) => {
    expect(hexColorSchema.safeParse(value).success).toBe(false)
  })
})

describe('templateFileIdSchema', () => {

  it.each(INVALID_FILE_IDS)('rejects %j', (value) => {
    expect(templateFileIdSchema.safeParse(value).success).toBe(false)
  })
})

describe('documentTemplateSettingsSchema', () => {

  it('rejects an unknown key at the top level', () => {
    const defaults = layoutDefaults('standard', 'invoice')
    expect(
      documentTemplateSettingsSchema.safeParse({
        ...defaults,
        unknownSection: {},
      }).success
    ).toBe(false)
  })

  it('rejects an unknown key inside the general section', () => {
    const defaults = layoutDefaults('standard', 'invoice')
    expect(
      documentTemplateSettingsSchema.safeParse({
        ...defaults,
        general: { ...defaults.general, accent: '#1f6feb' },
      }).success
    ).toBe(false)
  })

  it('rejects header content of 2001 characters', () => {
    const defaults = layoutDefaults('standard', 'invoice')
    expect(
      documentTemplateSettingsSchema.safeParse({
        ...defaults,
        header: { ...defaults.header, content: 'x'.repeat(2001) },
      }).success
    ).toBe(false)
  })

  it('rejects a detail field label longer than 60 characters', () => {
    const defaults = layoutDefaults('standard', 'invoice')
    const fields = defaults.documentDetails.fields.map((field, index) =>
      index === 0 ? { ...field, label: 'L'.repeat(61) } : field
    )
    expect(
      documentTemplateSettingsSchema.safeParse({
        ...defaults,
        documentDetails: { ...defaults.documentDetails, fields },
      }).success
    ).toBe(false)
  })

  function withGeneralFontSize(fontSize: number) {
    const defaults = layoutDefaults('standard', 'invoice')
    return { ...defaults, general: { ...defaults.general, fontSize } }
  }

  it.each([[5], [37]])('rejects a general font size of %i', (fontSize) => {
    expect(
      documentTemplateSettingsSchema.safeParse(withGeneralFontSize(fontSize))
        .success
    ).toBe(false)
  })
})

describe('documentTemplateOverridesSchema', () => {

  const INVALID_OVERRIDES: [unknown][] = [
    [{ general: { paperSize: 'a3' } }],
    [{ unknownSection: {} }],
    [{ general: { fontSize: 5 } }],
  ]

  it.each(INVALID_OVERRIDES)('rejects %j', (value) => {
    expect(documentTemplateOverridesSchema.safeParse(value).success).toBe(false)
  })
})
