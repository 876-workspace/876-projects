import { describe, expect, it } from 'vitest'
import { phaseNeedsSuccessor } from '../delivery.phase-context.js'

// Rows are newest first, as listPhaseExecutions returns them.
describe('phaseNeedsSuccessor', () => {
  it('is true when the latest attempt failed and nothing is live', () => {
    expect(
      phaseNeedsSuccessor([{ status: 'quota-exhausted' }, { status: 'failed' }])
    ).toBe(true)
  })
  it('is false when an Execution is live', () => {
    expect(
      phaseNeedsSuccessor([{ status: 'running' }, { status: 'killed' }])
    ).toBe(false)
    expect(phaseNeedsSuccessor([{ status: 'queued' }])).toBe(false)
  })
  it('is false when the latest attempt completed', () => {
    expect(
      phaseNeedsSuccessor([{ status: 'completed' }, { status: 'failed' }])
    ).toBe(false)
  })
  it('is false with no attempts', () => {
    expect(phaseNeedsSuccessor([])).toBe(false)
  })
})
