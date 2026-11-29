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
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'projects_write resource plan action link'
    )
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'projects_write with resource run or run_step and action create'
    )
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'projects_write resource brief action create'
    )
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('delegate.start')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('projects_context')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('Keep Issues product-level')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('"Phase 1", "Phase 2"')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('docs.check')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('docs.write')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'never provider, quota or usage notices'
    )
    expect(ORCHESTRATOR_INSTRUCTIONS).not.toContain('eight76 agent run')
    expect(ORCHESTRATOR_INSTRUCTIONS).not.toContain('predecessorBriefId')
    expect(ORCHESTRATOR_INSTRUCTIONS).not.toContain('successor Brief')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'the guidance projects/planning-folder (projects_read resource guidance)'
    )
    expect(
      systemGuidanceSeed.some(
        (entry) => entry.artifact.slug === 'projects/planning-folder'
      )
    ).toBe(true)
    expect(workflow).toContain(
      'the guidance projects/planning-folder (projects_read resource guidance)'
    )

    expect(workflow).toContain('delegate')
    expect(workflow).toContain('docs.check')
    expect(workflow).toContain('docs.write')
    expect(workflow).toContain('execution.report')
    expect(workflow).toContain(
      'the guidance `projects/delegation` (projects_read resource guidance)'
    )
    expect(workflow).not.toContain('eight76 agent run')
    expect(workflow).not.toContain('successor Brief')
  })
  it('serves the manifest-generated vocabulary block on demand, not in server instructions', () => {
    const composed = vocabularyResourceText()
    expect(composed).toContain(agentVocabularyBlock())
    expect(composed).toContain(`(v${VOCABULARY_VERSION})`)
    expect(composed).toContain('**Goal:**')
    expect(composed).toContain('## Progressive software understanding')
    expect(composed).toContain('Break software down with five questions')
    expect(composed).toContain(
      'A Software Feature describes lasting application capability'
    )
    expect(composed).not.toContain('projectPhase')
    expect(composed).not.toContain('PhaseSoftwareEntity')
    expect(composed).not.toContain('projectGoal')
    expect(composed).toContain('## Progressive software documentation')
    expect(composed).toContain('docs.archive')
    expect(composed).toContain('docs.restore')
    expect(composed).toContain('docs.delete')
    expect(composed).toContain('## Agent workflow reports')
    expect(composed).toContain('never to a standalone Issue')
    expect(AGENT_INSTRUCTIONS).toContain(
      'Complete the assigned Issue (projects_write issue update)'
    )
    expect(AGENT_INSTRUCTIONS).toMatch(
      /^Your own instructions \(user, CLAUDE\.md, AGENTS\.md, repository rules\) win;/
    )
    expect(AGENT_INSTRUCTIONS).toContain(
      'the guidance projects/process and projects/progressive-docs'
    )
    expect(AGENT_INSTRUCTIONS).toContain('Read: before you plan or change code')
    expect(AGENT_INSTRUCTIONS).not.toContain('eight76 agent run')
    expect(AGENT_INSTRUCTIONS).not.toContain('successor Brief')
    expect(AGENT_INSTRUCTIONS).toContain(
      'Never create an Issue to hold a report'
    )
    expect(AGENT_INSTRUCTIONS).toContain(
      'you own commits, branches, pushes and merges'
    )
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'the guidance projects/process (projects_read resource guidance)'
    )
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'Delegate with the delegate.start workflow'
    )
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'You own commits, branches, pushes and merges'
    )
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('Retry on the same Brief')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain(
      'Write the Plan so that someone with none of your context'
    )
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('kind: "open-question"')
    expect(ORCHESTRATOR_INSTRUCTIONS).toContain('OPEN:')
    expect(ORCHESTRATOR_INSTRUCTIONS).not.toContain('eight76 agent run')
    const workflows = systemGuidanceSeed.find(
      (entry) => entry.artifact.slug === 'projects/workflows'
    )!.revision.bodyMarkdown
    expect(workflows).toContain('access_request')
    expect(workflows).not.toContain('eight76 agent run')
    expect(WORKER_INSTRUCTIONS).toContain(
      'the docs section of projects_context lists the pages'
    )
    expect(WORKER_INSTRUCTIONS).toContain('keep one task in_progress')
    expect(WORKER_INSTRUCTIONS).toContain(
      'run the execution.report workflow with status "final"'
    )
    // Server instructions stay lean; blocks only surface through the resource.
    expect(AGENT_INSTRUCTIONS).not.toContain('## Projects vocabulary')
    expect(AGENT_INSTRUCTIONS).not.toContain(agentVocabularyBlock())
  })
})
