import { describe, expect, it } from 'vitest'
import { closedDelegationRunError } from './delivery.managed-delegation-service.js'

describe('closedDelegationRunError (PROJ-220)', () => {
  it('names the closed Run and suggests the caller Run or --issue', () => {
    const error = closedDelegationRunError(
      { id: 'run_old', status: 'completed', number: 4 },
      'run_current'
    )
    expect(error?.code).toBe('projects/run-immutable')
    expect(error?.message).toContain('Run 4')
    expect(error?.message).toContain('run_old')
    expect(error?.message).toContain('run_current')
    expect(error?.message).toContain('--issue')
  })
  it('returns null for an open Run', () => {
    expect(
      closedDelegationRunError({ id: 'run_open', status: 'in_progress' }, null)
    ).toBeNull()
  })
})
