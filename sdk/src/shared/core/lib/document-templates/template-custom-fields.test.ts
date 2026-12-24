import { describe, expect, it } from 'vitest'

import { layoutDefaults } from './layouts.js'
import { resolveDocumentTemplate } from './resolve.js'
import { documentTemplateSettingsSchema } from './schema.js'

describe('template custom-field controls', () => {

  it('resolves a stored template without the new fields to the defaults', () => {
    const stored = {
      documentDetails: { showTitle: false },
      table: { showBorders: true },
    }
    const resolved = resolveDocumentTemplate('standard', 'invoice', stored)
    expect(resolved.documentDetails.showCustomFields).toBe(true)
    expect(resolved.table.showCustomFieldColumns).toBe(true)
    expect(resolved.table.customFieldColumnWidth).toBeNull()
  })

  it('resolves stored custom-field toggles instead of the defaults', () => {
    const resolved = resolveDocumentTemplate('standard', 'invoice', {
      documentDetails: { showCustomFields: false },
      table: { showCustomFieldColumns: false, customFieldColumnWidth: 25 },
    })
    expect(resolved.documentDetails.showCustomFields).toBe(false)
    expect(resolved.table.showCustomFieldColumns).toBe(false)
    expect(resolved.table.customFieldColumnWidth).toBe(25)
  })

  it('rejects a custom-field column width outside the shared 4 to 80 scale', () => {
    const defaults = layoutDefaults('standard', 'invoice')
    expect(
      documentTemplateSettingsSchema.safeParse({
        ...defaults,
        table: { ...defaults.table, customFieldColumnWidth: 3 },
      }).success
    ).toBe(false)
    expect(
      documentTemplateSettingsSchema.safeParse({
        ...defaults,
        table: { ...defaults.table, customFieldColumnWidth: 81 },
      }).success
    ).toBe(false)
  })
})
