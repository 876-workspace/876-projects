import { agentVocabularyBlock } from '@876/projects/vocabulary'
import { describe, expect, it } from 'vitest'
import { PROJECTS_SERVER_INSTRUCTIONS } from './instructions'
import {
  VOCABULARY_VERSION,
  buildServerInstructions,
} from './vocabulary-instructions'

describe('vocabulary server instructions (v2 §7.3, Milestone 4)', () => {
  it('appends the manifest-generated vocabulary block unconditionally', () => {
    const composed = buildServerInstructions()
    expect(composed.startsWith(PROJECTS_SERVER_INSTRUCTIONS)).toBe(true)
    expect(composed).toContain(agentVocabularyBlock())
    expect(composed).toContain(`(v${VOCABULARY_VERSION})`)
    expect(composed).toContain('**Goal:**')
  })
})
