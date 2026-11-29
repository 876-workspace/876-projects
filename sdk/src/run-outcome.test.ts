import { describe, expect, it } from 'vitest'
import {
  isTerminalRun,
  isSuccessfulRun,
  isInterruptedRun,
  isFailedRun,
} from './run-outcome.js'

describe('Run finality and outcome', () => {
  it.each([
    'completed',
    'partial',
    'blocked',
    'failed',
    'canceled',
    'interrupted',
  ])('keeps %s distinct from terminality', (result) => {
    const run = { status: 'completed', result }
    expect(isTerminalRun(run)).toBe(true)
    expect(isSuccessfulRun(run)).toBe(result === 'completed')
    expect(isInterruptedRun(run)).toBe(result === 'interrupted')
    expect(isFailedRun(run)).toBe(result === 'failed')
  })
})
