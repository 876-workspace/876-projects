import { agentVocabularyBlock } from '@876/projects/vocabulary'
import { describe, expect, it } from 'vitest'
import { AGENT_INSTRUCTIONS } from './agent-instructions.js'
import {
  VOCABULARY_VERSION,
  vocabularyResourceText,
} from './vocabulary-instructions.js'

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
    expect(composed).not.toContain('projectGoal')
    expect(composed).toContain('## Progressive software documentation')
    expect(composed).toContain('## Agent workflow reports')
    expect(composed).toContain('never a standalone Issue')
    expect(AGENT_INSTRUCTIONS).toContain('Solo:')
    expect(AGENT_INSTRUCTIONS).toContain(
      'create or choose Issues and launch each worker through eight76 agent run'
    )
    expect(AGENT_INSTRUCTIONS).toContain(
      'submits a final Execution Report, and ends its session'
    )
    expect(AGENT_INSTRUCTIONS).toContain('never create an issue for a report')
    expect(AGENT_INSTRUCTIONS).toContain(
      'exactly one task in_progress at a time'
    )
    // Server instructions stay lean; blocks only surface through the resource.
    expect(AGENT_INSTRUCTIONS).not.toContain('## Projects vocabulary')
    expect(AGENT_INSTRUCTIONS).not.toContain(agentVocabularyBlock())
  })
})
