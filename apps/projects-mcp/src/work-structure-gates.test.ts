import { describe, expect, it, beforeEach } from 'vitest'
import {
  checkAuthorizationGate,
  checkImplementNow,
  clearPrepareSelections,
  formatLintWarnings,
  recordPrepareSelection,
} from './work-structure-gates'

describe('declared-permission gates', () => {
  it('rejects implementation without implement or fix', () => {
    const verdict = checkAuthorizationGate(
      { authorizedActions: ['record'], prohibitions: [] },
      { anyOf: ['implement', 'fix'] },
      'runs_create'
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
        'runs_create'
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
      'runs_create'
    )
    expect(verdict.allowed).toBe(false)
    if (!verdict.allowed)
      expect(verdict.code).toBe('projects/authorization-undeclared')
  })
})

describe('in-process implementNow registry', () => {
  beforeEach(() => clearPrepareSelections())

  it('rejects implementation runs for record-only preparations', () => {
    recordPrepareSelection('PROJ-723', false)
    const verdict = checkImplementNow('proj-723', 'runs_create')
    expect(verdict.allowed).toBe(false)
    if (!verdict.allowed) {
      expect(verdict.code).toBe('projects/record-only-session')
      expect(verdict.message).toMatch(/implementNow/)
    }
  })

  it('allows runs for implementNow selections', () => {
    recordPrepareSelection('iss_123', true)
    expect(checkImplementNow('iss_123', 'runs_create')).toEqual({
      allowed: true,
    })
  })

  it('passes unknown issues so cross-process resumes keep working', () => {
    expect(checkImplementNow('PROJ-999', 'runs_create')).toEqual({
      allowed: true,
    })
  })
})

describe('lint formatting', () => {
  it('renders advisory warnings without blocking', () => {
    expect(
      formatLintWarnings([
        {
          code: 'BOOKKEEPING_TASK',
          severity: 'warning',
          message: 'Not user work.',
        },
      ])
    ).toBe('Warning [BOOKKEEPING_TASK]: Not user work.')
  })
})
