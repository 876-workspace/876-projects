import { describe, expect, it } from 'vitest'
import { composeCategoryGroups } from './docs-archetypes.js'

describe('docs-archetypes', () => {

  it('composes category groups across multiple archetypes without duplicates', () => {
    const composed = composeCategoryGroups(['api-first', 'service'])
    // Both define their groups, but no duplicates exist
    expect(new Set(composed).size).toBe(composed.length)
    expect(composed).toContain('Start here')
    expect(composed).toContain('API reference')
    expect(composed).toContain('Architecture')
    expect(composed).toContain('Operations')
  })
})
