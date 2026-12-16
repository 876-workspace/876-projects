import { describe, expect, it } from 'vitest'
import {
  dependencyOrderTransition,
  dependencyOrderWarning,
  type DependencyOrderEdge,
} from '../issue-dependency-order.js'

const TYPES = [
  'finish-to-start',
  'start-to-start',
  'finish-to-finish',
  'start-to-finish',
] as const

function edge(
  type: (typeof TYPES)[number],
  state: { started: boolean; released: boolean },
  satisfiedWhen = 'completed'
): DependencyOrderEdge {
  return {
    type,
    satisfiedWhen,
    predecessor: {
      id: `issue-${type}`,
      identifier: `ENG-${TYPES.indexOf(type) + 1}`,
      title: `Before ${type}`,
      status: state.started ? 'in_progress' : 'todo',
    },
    ...state,
  }
}

const notStarted = { started: false, released: false }
const started = { started: true, released: false }
const released = { started: true, released: true }

describe('dependencyOrderTransition', () => {
  it('starts when work enters a started state and completes when it enters a completed one', () => {
    expect(dependencyOrderTransition('unstarted', 'started')).toBe('start')
    expect(dependencyOrderTransition('backlog', 'started')).toBe('start')
    expect(dependencyOrderTransition('started', 'completed')).toBe('complete')
    expect(dependencyOrderTransition('unstarted', 'completed')).toBe('complete')
  })
  it('ignores moves within a category, reopening and canceling', () => {
    expect(dependencyOrderTransition('started', 'started')).toBeNull()
    expect(dependencyOrderTransition('completed', 'completed')).toBeNull()
    expect(dependencyOrderTransition('completed', 'unstarted')).toBeNull()
    expect(dependencyOrderTransition('started', 'canceled')).toBeNull()
  })
})

describe('dependencyOrderWarning', () => {
  it('on start, holds for finish-to-start until the predecessor finishes and start-to-start until it starts', () => {
    const warning = dependencyOrderWarning(
      'start',
      TYPES.map((type) => edge(type, notStarted))
    )
    expect(warning?.transition).toBe('start')
    expect(Object.keys(warning!.predecessorsByType).sort()).toEqual([
      'finish-to-start',
      'start-to-start',
    ])
    expect(warning!.predecessorsByType['finish-to-start']![0]).toMatchObject({
      identifier: 'ENG-1',
      waitingFor: 'finish',
      satisfiedWhen: 'completed',
    })
    expect(warning!.predecessorsByType['start-to-start']![0]!.waitingFor).toBe(
      'start'
    )
    expect(
      dependencyOrderWarning('start', [edge('start-to-start', started)])
    ).toBeNull()
    expect(
      dependencyOrderWarning('start', [edge('finish-to-start', started)])
    ).not.toBeNull()
  })

  it('on completion, respects all four types', () => {
    const warning = dependencyOrderWarning(
      'complete',
      TYPES.map((type) => edge(type, notStarted))
    )
    expect(Object.keys(warning!.predecessorsByType).sort()).toEqual(
      [...TYPES].sort()
    )
    const once = dependencyOrderWarning(
      'complete',
      TYPES.map((type) => edge(type, started))
    )
    expect(Object.keys(once!.predecessorsByType).sort()).toEqual([
      'finish-to-finish',
      'finish-to-start',
    ])
    expect(
      dependencyOrderWarning(
        'complete',
        TYPES.map((type) => edge(type, released))
      )
    ).toBeNull()
  })

  it('carries the dependency rule so a merged rule reads as waiting on that evidence', () => {
    const warning = dependencyOrderWarning('complete', [
      edge('finish-to-finish', started, 'merged'),
    ])
    expect(
      warning!.predecessorsByType['finish-to-finish']![0]!.satisfiedWhen
    ).toBe('merged')
  })

  it('returns null with no dependencies', () => {
    expect(dependencyOrderWarning('start', [])).toBeNull()
  })
})
