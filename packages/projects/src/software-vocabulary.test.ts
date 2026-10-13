import { describe, expect, it } from 'vitest'
import {
  softwareKindLabel,
  softwareVocabulary,
  softwareVocabularyBlock,
} from './software-vocabulary'
import { SOFTWARE_ENTITY_KINDS } from './types/software'

describe('Software Entity vocabulary', () => {
  it('defines human and agent guidance for every supported kind', () => {
    expect(Object.keys(softwareVocabulary).sort()).toEqual(
      [...SOFTWARE_ENTITY_KINDS].sort()
    )

    for (const definition of Object.values(softwareVocabulary)) {
      expect(definition.label.singular.trim()).not.toBe('')
      expect(definition.label.plural.trim()).not.toBe('')
      expect(definition.definition.trim()).not.toBe('')
      expect(definition.agentDefinition.trim()).not.toBe('')
    }
  })

  it('qualifies durable software capability separately from work', () => {
    expect(softwareKindLabel('feature')).toBe('Software Feature')
    expect(softwareVocabulary.feature.notToBeConfusedWith).toContain(
      'Feature Issue'
    )
  })

  it('generates progressive discovery rules in canonical Projects vocabulary', () => {
    const block = softwareVocabularyBlock()

    expect(block).toContain('Goals organize substantial work')
    expect(block).toContain('Milestones describe observable results')
    expect(block).toContain('Steps divide Runs')
    expect(block).toContain('Feature Issue')
    expect(block).not.toContain('Project Phase')
    expect(block).not.toContain('PhaseSoftwareEntity')
    expect(block).not.toContain('Implementation Step')
    expect(block).not.toContain('AgentExecution')
    expect(block).not.toContain('Epic')
    expect(block).not.toContain('Initiative')
  })
})
