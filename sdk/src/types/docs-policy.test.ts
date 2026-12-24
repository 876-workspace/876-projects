import { describe, expect, it } from 'vitest'
import { stricterDocsGate } from './docs-policy.js'

describe('documentation policy helpers', () => {

  it('keeps the stricter of two gates', () => {
    expect(stricterDocsGate('off', 'contracts')).toBe('contracts')
    expect(stricterDocsGate('all', 'contracts')).toBe('all')
    expect(stricterDocsGate(null, 'off')).toBe('off')
    expect(stricterDocsGate(undefined, undefined)).toBeNull()
  })
})
