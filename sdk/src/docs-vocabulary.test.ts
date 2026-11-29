import { describe, expect, it } from 'vitest'
import { DOCS_UNIT_KINDS } from './docs-templates.js'
import { DOCS_AUDIENCES, DOCS_PAGE_MODES } from './types/docs.js'
import {
  DOCS_KIND_LABELS,
  DOCS_UNIT_STATUSES,
  docsModeVocabulary,
  docsAudienceVocabulary,
  docsUnitStatusVocabulary,
  docsConfidenceVocabulary,
  docsRuleStatusVocabulary,
  docsEntityDepthVocabulary,
  generateDocsVocabularyDocument,
} from './docs-vocabulary.js'

describe('DOCS_KIND_LABELS', () => {
  it('labels every page kind', () => {
    for (const kind of DOCS_UNIT_KINDS)
      expect(DOCS_KIND_LABELS[kind]).toBeTruthy()
  })
})

describe('documentation vocabulary', () => {
  it('defines every mode, audience and status', () => {
    expect(Object.keys(docsModeVocabulary).sort()).toEqual(
      [...DOCS_PAGE_MODES].sort()
    )
    expect(Object.keys(docsAudienceVocabulary).sort()).toEqual(
      [...DOCS_AUDIENCES].sort()
    )
    expect(Object.keys(docsUnitStatusVocabulary)).toEqual([
      ...DOCS_UNIT_STATUSES,
    ])
    for (const set of [
      docsModeVocabulary,
      docsAudienceVocabulary,
      docsUnitStatusVocabulary,
      docsConfidenceVocabulary,
      docsRuleStatusVocabulary,
      docsEntityDepthVocabulary,
    ])
      for (const entry of Object.values(set))
        expect(entry.definition.trim()).not.toBe('')
  })
  it('never names a layer', () => {
    expect(generateDocsVocabularyDocument()).not.toMatch(/\blayers?\b/i)
  })
})
