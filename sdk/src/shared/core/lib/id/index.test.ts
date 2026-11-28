import { describe, expect, it } from 'vitest'

import { createPrefixedId, generateId, uuidv7Hex } from './index.js'

describe('uuidv7Hex', () => {
  it('is a 32-char lowercase hex UUIDv7 with RFC 9562 variant', () => {
    const hex = uuidv7Hex()
    expect(hex).toMatch(/^[0-9a-f]{32}$/)
    expect(hex[12]).toBe('7')
    expect(['8', '9', 'a', 'b']).toContain(hex[16])
  })

  it('encodes the current Unix ms in the first 48 bits', () => {
    const before = Date.now()
    const ms = parseInt(uuidv7Hex().slice(0, 12), 16)
    expect(ms).toBeGreaterThanOrEqual(before)
    expect(ms).toBeLessThanOrEqual(Date.now() + 1)
  })

  it('orders 10,000 IDs strictly and keeps them unique', () => {
    const ids = Array.from({ length: 10_000 }, () => uuidv7Hex())
    for (let i = 1; i < ids.length; i++) {
      expect(ids[i]! > ids[i - 1]!).toBe(true)
    }
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('createPrefixedId', () => {
  it('keeps the <prefix>_<32 hex> shape', () => {
    const id = createPrefixedId('user')
    expect(id).toMatch(/^user_[0-9a-f]{32}$/)
    expect(id[5 + 12]).toBe('7')
  })

  it('keeps the existing entity prefixes', () => {
    expect(generateId('user')).toMatch(/^user_[0-9a-f]{32}$/)
    expect(generateId('organization')).toMatch(/^org_[0-9a-f]{32}$/)
    expect(generateId('apiKey')).toMatch(/^876_app_key_[0-9a-f]{32}$/)
  })
})
