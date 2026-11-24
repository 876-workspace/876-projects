import { describe, expect, it } from 'vitest'

import { ENTITY_PREFIXES, generateId, type EntityType } from './ids'

describe('generateId', () => {
  it('keeps every prefix and the 32-hex UUIDv7 shape', () => {
    for (const [type, prefix] of Object.entries(ENTITY_PREFIXES)) {
      const id = generateId(type as EntityType)
      expect(id.startsWith(prefix)).toBe(true)
      const hex = id.slice(prefix.length)
      expect(hex).toMatch(/^[0-9a-f]{32}$/)
      expect(hex[12]).toBe('7')
    }
  })

  it('orders IDs created in sequence', () => {
    const ids = Array.from({ length: 1_000 }, () => generateId('issue'))
    for (let i = 1; i < ids.length; i++) {
      expect(ids[i]! > ids[i - 1]!).toBe(true)
    }
  })

  it('rejects an unknown entity type', () => {
    expect(() => generateId('nope' as EntityType)).toThrow('Unknown entity type')
  })
})
