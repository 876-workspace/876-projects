import { describe, expect, it } from 'vitest'
import {
  SOFTWARE_KIND_FAMILIES,
  SOFTWARE_WORD_TRANSLATIONS,
  generateSoftwareVocabularyDocument,
  softwareKindFamily,
  softwareRelationVocabulary,
  softwareKindLabel,
  softwareVocabulary,
  softwareVocabularyBlock,
} from './software-vocabulary.js'
import {
  SOFTWARE_ENTITY_KINDS,
  SOFTWARE_RELATION_TYPES,
} from './types/software.js'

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

    expect(block).toContain('Goals describe observable results')
    expect(block).toContain('Steps divide Runs')
    expect(block).toContain('Feature Issue')
    expect(block).not.toContain('Project Phase')
    expect(block).not.toContain('PhaseSoftwareEntity')
    expect(block).not.toContain('Implementation Step')
    expect(block).not.toContain('AgentExecution')
    expect(block).not.toContain('Epic')
    expect(block).not.toContain('Initiative')
  })

  it('places every kind in one of five families', () => {
    expect(SOFTWARE_ENTITY_KINDS).toHaveLength(25)
    for (const kind of SOFTWARE_ENTITY_KINDS)
      expect(SOFTWARE_KIND_FAMILIES).toContain(softwareKindFamily(kind))
    expect(softwareKindFamily('business-rule')).toBe('behaviour')
    expect(softwareKindFamily('area')).toBe('product')
    expect(softwareKindFamily('subsystem')).toBe('architecture')
    expect(softwareKindFamily('system')).toBe('product')
    expect(softwareKindFamily('capability')).toBe('product')
    expect(softwareKindFamily('setting')).toBe('behaviour')
    expect(softwareKindFamily('lifecycle')).toBe('behaviour')
    expect(softwareKindFamily('sdk-method')).toBe('contracts')
    expect(softwareKindFamily('error')).toBe('contracts')
  })

  it('labels the code boundary and the product part differently', () => {
    expect(softwareKindLabel('module')).toBe('Code Module')
    expect(softwareKindLabel('area')).toBe('Product Area')
    expect(softwareVocabulary.module.notToBeConfusedWith).toContain(
      'Product Area'
    )
  })

  it('defines every relation type', () => {
    expect(Object.keys(softwareRelationVocabulary).sort()).toEqual(
      [...SOFTWARE_RELATION_TYPES].sort()
    )
    for (const entry of Object.values(softwareRelationVocabulary))
      expect(entry.definition.trim()).not.toBe('')
  })

  it('teaches the five questions and keeps work out of the map', () => {
    const block = softwareVocabularyBlock()
    expect(block).toContain('Break software down with five questions')
    expect(block).toContain('Relations between entities, read from A to B')
    expect(block).toContain('13. Software that several Applications use')
    expect(block).toContain(
      'A Project, Goal, Issue or Plan is work and is never a Software Entity'
    )
  })

  it('generates a document with every kind, relation and translated word', () => {
    const doc = generateSoftwareVocabularyDocument()
    for (const kind of SOFTWARE_ENTITY_KINDS)
      expect(doc).toContain(`\`${kind}\``)
    for (const type of SOFTWARE_RELATION_TYPES)
      expect(doc).toContain(`\`${type}\``)
    expect(SOFTWARE_WORD_TRANSLATIONS).toHaveLength(11)
    expect(doc).toContain('| Milestone |')
  })
})
