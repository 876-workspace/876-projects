import { describe, expect, it } from 'vitest'
import { DOCS_UNIT_KINDS } from './docs-templates.js'
import { DOCS_KIND_LABELS } from './docs-vocabulary.js'

describe('DOCS_KIND_LABELS', () => {
  it('labels every page kind', () => {
    for (const kind of DOCS_UNIT_KINDS)
      expect(DOCS_KIND_LABELS[kind]).toBeTruthy()
  })
})
