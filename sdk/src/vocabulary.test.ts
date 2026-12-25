import { describe, expect, it } from 'vitest'
import { vocabulary, type ConceptKey } from './vocabulary.js'

describe('vocabulary manifest coverage', () => {
  const keys = Object.keys(vocabulary) as ConceptKey[]

  it('gives every term a human and an agent definition', () => {
    for (const key of keys) {
      expect(vocabulary[key].definition.trim().length).toBeGreaterThan(0)
      expect(vocabulary[key].agentDefinition.trim().length).toBeGreaterThan(0)
    }
  })
})
