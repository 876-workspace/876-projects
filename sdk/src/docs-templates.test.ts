import { describe, expect, it } from 'vitest'
import {
  DOCS_TEMPLATES,
  DOCS_UNIT_KINDS,
  compactDocsTemplate,
  docsUnitKey,
} from './docs-templates.js'
import { DOCS_PAGE_MODES } from './types/docs.js'
import { docsWriteUnitsInputSchema } from './types/docs-units.js'

describe('documentation unit templates', () => {
  it.each(DOCS_UNIT_KINDS)(
    '%s has concrete fields, sections and a compact prompt',
    (kind) => {
      const t = DOCS_TEMPLATES[kind]
      expect(t.fields.length).toBeGreaterThan(0)
      expect(t.sections.length).toBeGreaterThan(0)
      expect(DOCS_PAGE_MODES).toContain(t.mode)
      expect(t.fields.every((f) => f.name && f.type && f.description)).toBe(
        true
      )
      // Served only for the kinds a change touches; described fields guide
      // less capable agents, so they get a larger budget than bare types.
      const described = t.fields.some(
        (f) => !f.description.endsWith('state unknowns explicitly.')
      )
      expect(compactDocsTemplate(kind).length).toBeLessThanOrEqual(
        described ? 1300 : 700
      )
    }
  )
  it('preserves a stable kind:container/name identity', () => {
    expect(docsUnitKey('endpoint', 'apps/api', 'users')).toBe(
      'endpoint:apps/api/users'
    )
    expect(docsUnitKey('module', '.', 'index')).toBe('module:./index')
    expect(docsUnitKey('module', 'apps\\api/', 'users')).toBe(
      'module:apps/api/users'
    )
  })
  it('rejects oversized batches and mismatched keys', () => {
    const unit = {
      unitKey: 'module:./test',
      kind: 'module',
      title: 'Test',
      summary: 'Test',
      fields: {},
      sections: [{ heading: 'Usage', markdown: 'Example' }],
      sources: [{ path: 'test.ts' }],
      confidence: 'observed',
    }
    expect(
      docsWriteUnitsInputSchema.safeParse({ batchId: 'b', units: [unit] })
        .success
    ).toBe(true)
    expect(
      docsWriteUnitsInputSchema.safeParse({
        batchId: 'b',
        units: Array.from({ length: 9 }, (_, i) => ({
          ...unit,
          unitKey: `module:./test${i}`,
        })),
      }).success
    ).toBe(false)
    expect(
      docsWriteUnitsInputSchema.safeParse({
        batchId: 'b',
        units: [{ ...unit, unitKey: 'endpoint:./test' }],
      }).success
    ).toBe(false)
  })
})
