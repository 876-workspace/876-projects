import { agentVocabularyBlock } from '@876/projects/vocabulary'
import { describe, expect, it } from 'vitest'
import {
  AGENT_INSTRUCTIONS,
  ORCHESTRATOR_INSTRUCTIONS,
  WORKER_INSTRUCTIONS,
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
      for (const phrase of [
        '"Phase 1", "Phase 2"',
        'brief_context',
        'docs_check',
        'docs_write',
        'never provider, quota or usage notices',
      ])
        expect(text).toContain(phrase)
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
    expect(AGENT_INSTRUCTIONS).toMatch(
      /^876 Projects is optional guidance\. Your own instructions/
    )
    expect(AGENT_INSTRUCTIONS).toContain('guidance_get("projects/workflows")')
    expect(AGENT_INSTRUCTIONS).not.toContain('eight76 agent run')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'use its prescribed delegation mechanism'
    )
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('You own commits, branches')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('Name each Brief')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('Write one Plan per Goal')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'do not start a competing worker'
    )
    expect(AGENT_INSTRUCTIONS).toContain('Never create an issue for a report')
    expect(AGENT_INSTRUCTIONS).toContain('The orchestrator owns commits')
    const workflows = systemGuidanceSeed.find(
      (entry) => entry.artifact.slug === 'projects/workflows'
    )!.revision.bodyMarkdown
    expect(workflows).toContain('session_update(role="orchestrator")')
    expect(workflows).toContain('access_request')
    expect(workflows.match(/eight76 agent run/g)).toHaveLength(1)
    expect(WORKER_INSTRUCTIONS).toContain('Keep one task in_progress')
    expect(WORKER_INSTRUCTIONS).toContain('status="final"')
    // Server instructions stay lean; blocks only surface through the resource.
    expect(AGENT_INSTRUCTIONS).not.toContain('## Projects vocabulary')
    expect(AGENT_INSTRUCTIONS).not.toContain(agentVocabularyBlock())
  })
})
