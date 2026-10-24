import { agentVocabularyBlock } from '@876/projects/vocabulary'
import { describe, expect, it } from 'vitest'
import { AGENT_INSTRUCTIONS } from './agent-instructions'
import {
  VOCABULARY_VERSION,
  vocabularyResourceText,
} from './vocabulary-instructions'

describe('vocabulary resource (agents-docs v2)', () => {
  it('serves the manifest-generated vocabulary block on demand, not in server instructions', () => {
    const composed = vocabularyResourceText()
    expect(composed).toContain(agentVocabularyBlock())
    expect(composed).toContain(`(v${VOCABULARY_VERSION})`)
    expect(composed).toContain('**Goal:**')
    expect(composed).toContain('## Progressive software understanding')
    expect(composed).toContain(
      'A Software Feature describes lasting application capability'
    )
    expect(composed).not.toContain('projectPhase')
    expect(composed).not.toContain('PhaseSoftwareEntity')
    expect(composed).not.toContain('projectMilestone')
    expect(composed).toContain('## Progressive software documentation')
    // Server instructions stay lean; blocks only surface through the resource.
    expect(AGENT_INSTRUCTIONS).not.toContain('## Projects vocabulary')
    expect(AGENT_INSTRUCTIONS).not.toContain(agentVocabularyBlock())
  })
})
