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
      'Without native hooks or the launcher, pre-create each delegated child with session_start(parent=your session, title=assignment, plan, role="worker", harness/model/effort) and pass its id and returned workerBrief with the assignment.'
    )
    expect(AGENT_INSTRUCTIONS).toContain(
      'execution_report_submit(execution=child session id, bodyMarkdown, status="final", result), then session_end'
    )
    expect(AGENT_INSTRUCTIONS).toContain('never create an issue for a report')
    // Server instructions stay lean; blocks only surface through the resource.
    expect(AGENT_INSTRUCTIONS).not.toContain('## Projects vocabulary')
    expect(AGENT_INSTRUCTIONS).not.toContain(agentVocabularyBlock())
  })
})
