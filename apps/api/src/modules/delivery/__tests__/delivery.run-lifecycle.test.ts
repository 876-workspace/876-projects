import { describe, expect, it } from 'vitest'
import { RUN_STATUSES, type RunStatus } from '@876/projects/contracts'
import { canTransitionRun, isTerminalRunStatus } from '../delivery.lifecycle.js'

const mutable: RunStatus[] = [
  'proposed',
  'planning',
  'ready',
  'implementing',
  'verifying',
  'blocked',
]
const terminal: RunStatus[] = ['completed', 'canceled', 'failed']

describe('run lifecycle', () => {
  it.each(terminal)(
    'does not update a terminal %s run even to itself',
    (status) => {
      expect(canTransitionRun(status, status)).toBe(false)
    }
  )
  it.each<[RunStatus, RunStatus]>([
    ['proposed', 'planning'],
    ['planning', 'ready'],
    ['ready', 'implementing'],
    ['implementing', 'verifying'],
    ['verifying', 'implementing'],
    ['verifying', 'completed'],
  ])('permits %s → %s', (from, to) =>
    expect(canTransitionRun(from, to)).toBe(true)
  )

  it.each<RunStatus>(['planning', 'ready', 'implementing', 'verifying'])(
    'blocks and explicitly resumes %s',
    (status) => {
      expect(canTransitionRun(status, 'blocked')).toBe(true)
      expect(canTransitionRun('blocked', status)).toBe(true)
    }
  )
  it.each(mutable)('permits cancellation/failure of %s', (status) => {
    expect(canTransitionRun(status, 'canceled')).toBe(true)
    expect(canTransitionRun(status, 'failed')).toBe(true)
  })
  for (const from of terminal) {
    it.each(RUN_STATUSES.filter((to) => to !== from))(
      `refuses ${from} → %s`,
      (to) => {
        expect(canTransitionRun(from, to)).toBe(false)
      }
    )
  }
  it.each(RUN_STATUSES)('classifies %s terminality', (status) => {
    expect(isTerminalRunStatus(status)).toBe(terminal.includes(status))
  })
  it.each(mutable)('permits identical mutable %s status', (status) => {
    expect(canTransitionRun(status, status)).toBe(true)
  })
  it.each<[RunStatus, RunStatus]>([
    ['proposed', 'implementing'],
    ['ready', 'verifying'],
    ['implementing', 'ready'],
    ['blocked', 'completed'],
  ])('refuses unordered %s → %s', (from, to) =>
    expect(canTransitionRun(from, to)).toBe(false)
  )
})
