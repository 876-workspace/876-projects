import { describe, expect, it } from 'vitest'
import {
  docsGateForPolicy,
  docsProjectPolicyInputSchema,
  stricterDocsGate,
} from './docs-policy.js'

describe('documentation policy helpers', () => {
  it('maps enforcement and scope to the Run gate (D08)', () => {
    expect(docsGateForPolicy({ enforcement: 'disabled', scope: 'all' })).toBe(
      'off'
    )
    expect(docsGateForPolicy({ enforcement: 'advisory', scope: 'all' })).toBe(
      'off'
    )
    expect(
      docsGateForPolicy({ enforcement: 'required', scope: 'contracts' })
    ).toBe('contracts')
    expect(docsGateForPolicy({ enforcement: 'strict', scope: 'all' })).toBe(
      'all'
    )
  })

  it('keeps the stricter of two gates', () => {
    expect(stricterDocsGate('off', 'contracts')).toBe('contracts')
    expect(stricterDocsGate('all', 'contracts')).toBe('all')
    expect(stricterDocsGate(null, 'off')).toBe('off')
    expect(stricterDocsGate(undefined, undefined)).toBeNull()
  })

  it('accepts partial project settings and refuses unknown fields', () => {
    expect(
      docsProjectPolicyInputSchema.safeParse({ enforcement: 'strict' }).success
    ).toBe(true)
    expect(
      docsProjectPolicyInputSchema.safeParse({
        enforcement: null,
        depth: 'basic',
      }).success
    ).toBe(true)
    expect(
      docsProjectPolicyInputSchema.safeParse({
        floor: { enforcement: 'strict' },
      }).success
    ).toBe(false)
  })
})
