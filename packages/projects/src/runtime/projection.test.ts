import { describe, expect, it } from 'vitest'
import {
  deriveCoverage,
  deriveRuntimeActivity,
  describeCurrentActivity,
  type RuntimeActivityInput,
} from './projection.js'

function input(overrides: Partial<RuntimeActivityInput> = {}) {
  return {
    now: 1000,
    lastEventKind: null,
    lastEventAt: null,
    approvalRequestedAt: null,
    approvalDecidedAt: null,
    quotaExhaustedAt: null,
    openTurn: false,
    observerHealth: null,
    nativeSessionState: null,
    tActive: 300,
    ...overrides,
  } as RuntimeActivityInput
}

describe('deriveRuntimeActivity', () => {
  it('derives tool, model, and working from fresh event classes', () => {
    expect(
      deriveRuntimeActivity({
        ...input(),
        lastEventKind: 'tool.completed',
        lastEventAt: 990,
      })
    ).toBe('tool')
    expect(
      deriveRuntimeActivity({
        ...input(),
        lastEventKind: 'model.completed',
        lastEventAt: 990,
      })
    ).toBe('model')
    expect(
      deriveRuntimeActivity({
        ...input(),
        lastEventKind: 'turn.started',
        lastEventAt: 990,
      })
    ).toBe('working')
  })

  it('keeps a healthy open turn working without inner events', () => {
    expect(
      deriveRuntimeActivity({
        ...input(),
        observerHealth: 'healthy',
        openTurn: true,
      })
    ).toBe('working')
  })

  it('derives approval and quota states from explicit events', () => {
    expect(
      deriveRuntimeActivity({ ...input(), approvalRequestedAt: 500 })
    ).toBe('awaiting-approval')
    expect(
      deriveRuntimeActivity({
        ...input(),
        approvalRequestedAt: 500,
        approvalDecidedAt: 600,
      })
    ).toBe('unknown')
    expect(
      deriveRuntimeActivity({ ...input(), quotaExhaustedAt: 990 })
    ).toBe('quota-exhausted')
  })

  it('falls back to quiet and unknown without fresh proof', () => {
    expect(
      deriveRuntimeActivity({
        ...input(),
        lastEventKind: 'tool.completed',
        lastEventAt: 100,
        observerHealth: 'healthy',
        nativeSessionState: 'idle',
      })
    ).toBe('quiet')
    expect(deriveRuntimeActivity(input())).toBe('unknown')
  })
})

describe('deriveCoverage', () => {
  it('reports missing classes and a ratio', () => {
    expect(
      deriveCoverage({
        expectedClasses: ['tool.*', 'model.*'],
        observedClasses: ['tool.*'],
      })
    ).toEqual({
      expectedClasses: ['tool.*', 'model.*'],
      observedClasses: ['tool.*'],
      missingClasses: ['model.*'],
      ratio: 0.5,
    })
  })

  it('returns a null ratio when nothing is expected', () => {
    expect(
      deriveCoverage({ expectedClasses: [], observedClasses: [] }).ratio
    ).toBeNull()
  })
})

describe('describeCurrentActivity', () => {
  it('renders Live card activity lines', () => {
    expect(describeCurrentActivity('tool', 'Running tests')).toBe(
      'Running tests'
    )
    expect(describeCurrentActivity('model', null)).toBe('Generating response')
    expect(describeCurrentActivity('awaiting-approval', null)).toBe(
      'Awaiting approval'
    )
    expect(describeCurrentActivity('quota-exhausted', null)).toBe(
      'Usage exhausted'
    )
    expect(describeCurrentActivity('quiet', null)).toBeNull()
  })
})
