import { agentVocabularyBlock } from '@876/projects/vocabulary'
import { describe, expect, it } from 'vitest'
import {
  AGENT_INSTRUCTIONS,
  ORCHESTRATOR_INSTRUCTIONS,
} from './agent-instructions.js'
import { systemGuidanceSeed } from '@876/projects/guidance'
import {
  VOCABULARY_VERSION,
  vocabularyResourceText,
} from './vocabulary-instructions.js'

describe('vocabulary resource (agents-docs v2)', () => {
  it('keeps orchestrator instructions and published workflow guidance on the existing planning records', () => {
    const workflow = systemGuidanceSeed.find(
      (entry) => entry.artifact.slug === 'projects/workflows'
    )!.revision.bodyMarkdown
    for (const text of [ORCHESTRATOR_INSTRUCTIONS, workflow]) {
      for (const action of [
        'plan_create',
        'plan_links_update',
        'run_steps_create',
        'briefs_create',
        '--brief <briefId>',
        'brief_context',
        'predecessorBriefId',
        'continuationReason',
      ])
        expect(text).toContain(action)
      expect(text).toContain('Keep Issues product-level')
      expect(text).not.toContain('pre-create each delegated unit')
    }
  })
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
      'use its prescribed delegation mechanism'
    )
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'do not start a competing worker'
    )
    expect(AGENT_INSTRUCTIONS).toContain(
      'role="orchestrator" with session_update'
    )
    expect(AGENT_INSTRUCTIONS).toContain(
      'submit a final Execution Report and end their session'
    )
    expect(AGENT_INSTRUCTIONS).toContain('never create an issue for a report')
    expect(AGENT_INSTRUCTIONS).toContain('keep one task in_progress')
    // Server instructions stay lean; blocks only surface through the resource.
    expect(AGENT_INSTRUCTIONS).not.toContain('## Projects vocabulary')
    expect(AGENT_INSTRUCTIONS).not.toContain(agentVocabularyBlock())
  })
})
