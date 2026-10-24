import { describe, expect, it } from 'vitest'
import {
  noopVocabularySink,
  recordVocabularySignal,
  setVocabularySink,
  type VocabularySignal,
  type VocabularySink,
} from './vocabulary-analytics'

describe('vocabulary analytics', () => {
  it('records signals through the active sink without raw text', () => {
    const seen: VocabularySignal[] = []
    const sink: VocabularySink = { record: (s) => seen.push(s) }
    setVocabularySink(sink)
    try {
      recordVocabularySignal({ name: 'search_resolved', concept: 'milestone' })
      expect(seen).toHaveLength(1)
      expect(seen[0]).not.toHaveProperty('query')
      expect(seen[0]).not.toHaveProperty('text')
    } finally {
      setVocabularySink(noopVocabularySink)
    }
  })

  it('defaults to a no-op sink', () => {
    expect(() =>
      recordVocabularySignal({
        name: 'structure_created',
        kind: 'milestone',
        via: 'agent',
      })
    ).not.toThrow()
  })
})
