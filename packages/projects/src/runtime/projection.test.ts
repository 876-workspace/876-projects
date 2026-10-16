import { describe, expect, it } from 'vitest'
import {
  deriveCoverage,
  deriveRuntimeActivity,
  describeCurrentActivity,
  projectRuntimeDimensions,
  type RuntimeActivityInput,
  type RuntimeDimensionsInput,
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
    expect(deriveRuntimeActivity({ ...input(), quotaExhaustedAt: 990 })).toBe(
      'quota-exhausted'
    )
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

describe('projectRuntimeDimensions', () => {
  const admitted = { state: 'admitted', reasonCode: null, level: 'L1' } as const
  function dimensions(
    overrides: Partial<RuntimeDimensionsInput> = {}
  ): RuntimeDimensionsInput {
    return {
      verdict: admitted,
      freshLinks: 0,
      staleLinks: 0,
      hasNativeTasks: false,
      hasProjectsTasks: false,
      ...overrides,
    }
  }

  it('passes the verdict through untouched', () => {
    expect(
      projectRuntimeDimensions({
        ...dimensions(),
        verdict: {
          state: 'repair_required',
          reasonCode: 'observer-not-attached',
          level: 'L1',
        },
      })
    ).toMatchObject({
      admission: 'repair_required',
      admissionReason: 'observer-not-attached',
      enforcement: 'L1',
    })
  })

  it('reports native only with fresh links and no stale links', () => {
    expect(
      projectRuntimeDimensions(dimensions({ freshLinks: 3 })).todoSource
    ).toBe('native')
  })

  it('reports degraded on any staleness or unlinked native writes', () => {
    expect(
      projectRuntimeDimensions(dimensions({ freshLinks: 2, staleLinks: 1 }))
        .todoSource
    ).toBe('degraded')
    expect(
      projectRuntimeDimensions(dimensions({ staleLinks: 2 })).todoSource
    ).toBe('degraded')
    expect(
      projectRuntimeDimensions(dimensions({ hasNativeTasks: true })).todoSource
    ).toBe('degraded')
  })

  it('falls back to projects tasks, then unavailable', () => {
    expect(
      projectRuntimeDimensions(dimensions({ hasProjectsTasks: true }))
        .todoSource
    ).toBe('projects-fallback')
    expect(projectRuntimeDimensions(dimensions()).todoSource).toBe(
      'unavailable'
    )
  })
})
