import { describe, expect, it } from 'vitest'
import { checkAuthorizationGate } from './work-structure-gates.js'

describe('declared-permission gates', () => {
  it('rejects implementation without implement or fix', () => {
    const verdict = checkAuthorizationGate(
      { authorizedActions: ['record'], prohibitions: [] },
      { anyOf: ['implement', 'fix'] },
      'run.create'
    )
    expect(verdict.allowed).toBe(false)
    if (!verdict.allowed) {
      expect(verdict.code).toBe('projects/authorization-denied')
      expect(verdict.message).toMatch(/record-only tracking creates no Run/)
    }
  })

  it('allows implementation when fix is authorized', () => {
    expect(
      checkAuthorizationGate(
        { authorizedActions: ['fix'], prohibitions: [] },
        { anyOf: ['implement', 'fix'] },
        'run.create'
      )
    ).toEqual({ allowed: true })
  })

  it('rejects merge under a merge prohibition', () => {
    const verdict = checkAuthorizationGate(
      { authorizedActions: ['integrate'], prohibitions: ['merge'] },
      { merge: true },
      'github_merge'
    )
    expect(verdict.allowed).toBe(false)
  })

  it('rejects undeclared sessions with a remedy', () => {
    const verdict = checkAuthorizationGate(
      null,
      { action: 'implement' },
      'run.create'
    )
    expect(verdict.allowed).toBe(false)
    if (!verdict.allowed)
      expect(verdict.code).toBe('projects/authorization-undeclared')
  })
})
