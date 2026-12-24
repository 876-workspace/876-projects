import { describe, expect, it } from 'vitest'
import { softwareVocabularyBlock } from './software-vocabulary.js'

describe('Software Entity vocabulary', () => {

  it('teaches the five questions and keeps work out of the map', () => {
    const block = softwareVocabularyBlock()
    expect(block).toContain('Break software down with five questions')
    expect(block).toContain('Relations between entities, read from A to B')
    expect(block).toContain('13. Software that several Applications use')
    expect(block).toContain(
      'A Project, Goal, Issue or Plan is work and is never a Software Entity'
    )
  })
})
