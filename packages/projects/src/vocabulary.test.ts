import { describe, expect, it } from 'vitest'
import {
  VOCABULARY_VERSION,
  agentVocabularyBlock,
  generateTerminologyTable,
  termLabel,
  vocabulary,
  type ConceptKey,
} from './vocabulary'

describe('vocabulary manifest coverage', () => {
  const keys = Object.keys(vocabulary) as ConceptKey[]

  it('covers every user-visible concept with direct terms', () => {
    expect(keys).toEqual(
      expect.arrayContaining([
        'project',
        'goal',
        'milestone',
        'issue',
        'plan',
        'cycle',
        'run',
        'runStep',
        'execution',
        'brief',
        'executionReport',
        'verification',
        'session',
      ])
    )
  })

  it('gives every term a human and an agent definition', () => {
    for (const key of keys) {
      expect(vocabulary[key].definition.trim().length).toBeGreaterThan(0)
      expect(vocabulary[key].agentDefinition.trim().length).toBeGreaterThan(0)
    }
  })

  it('uses direct labels with no legacy names', () => {
    const labels = keys.flatMap((key) => {
      const def = vocabulary[key]
      return [def.label.singular, def.label.plural]
    })
    for (const legacy of [
      'Epic',
      'Initiative',
      'Outcome',
      'Phase',
      'Implementation Plan',
      'Implementation Step',
      'Agent Execution',
      'Execution Report',
    ]) {
      expect(labels).not.toContain(legacy)
    }
  })

  it('directs Brief copy to the objective field, never goal', () => {
    expect(vocabulary.brief.agentDefinition).toContain('(use objective)')
    expect(vocabulary.brief.agentDefinition).toContain('avoid "goal"')
    expect(vocabulary.brief.agentDefinition).not.toContain('instruction/scope')
  })
})

describe('termLabel', () => {
  it('returns singular and plural forms', () => {
    expect(termLabel('goal')).toBe('Goal')
    expect(termLabel('goal', { plural: true })).toBe('Goals')
    expect(termLabel('executionReport')).toBe('Report')
    expect(termLabel('executionReport', { qualified: true })).toBe(
      'Execution Report'
    )
    expect(termLabel('runStep', { plural: true })).toBe('Steps')
  })
})

describe('generated docs', () => {
  it('generates the terminology table from the manifest', () => {
    const table = generateTerminologyTable()
    expect(table).toContain('| Goal |')
    expect(table).toContain('| Milestone |')
  })

  it('generates a versioned agent instruction block', () => {
    const block = agentVocabularyBlock()
    expect(block).toContain(`(v${VOCABULARY_VERSION})`)
    expect(block).toContain('**Goal:**')
    expect(block).toContain('Never rewrite stored text')
  })

  it('pins compact-context fields and state wording in the block', () => {
    const block = agentVocabularyBlock()
    expect(block).toContain('`steps`')
    expect(block).toContain('`milestone`')
    expect(block).not.toContain('`projectMilestone`')
    expect(block).toContain('no\n    `milestones` alias field')
    expect(block).toContain('completed, partial, blocked, failed,')
    expect(block).toContain('passed, failed, or skipped')
  })
})
