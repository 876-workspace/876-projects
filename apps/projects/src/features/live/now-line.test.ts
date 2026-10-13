import { expect, it } from 'vitest'
import { nowLine } from './now-line'
import { liveScope } from './live-fixtures'

it('prioritizes current tasks, lifecycle state, steps, events and the neutral fallback', () => {
  const scope = liveScope()
  scope.progress.current = [
    {
      id: 't1',
      title: 'Current task',
      status: 'in-progress',
      startedAt: 900,
      completedAt: null,
    },
  ]
  scope.lifecycle!.state = 'verifying'
  expect(nowLine(scope)).toBe('Current task')
  scope.progress.current = []
  expect(nowLine(scope)).toBe('Verifying')
  scope.lifecycle!.state = 'handoff'
  expect(nowLine(scope)).toBe('Handing off')
  scope.lifecycle!.state = 'waiting'
  expect(nowLine(scope)).toBe('Waiting')
  scope.lifecycle!.state = 'live'
  scope.currentWork[0]!.currentStep = {
    id: 's1',
    key: 'build',
    title: 'Build step',
    status: 'running',
  }
  scope.recentEvents = [
    {
      id: 'e1',
      type: 'step.status-changed',
      at: 970,
      summary: 'Meaningful event',
      issueIdentifier: 'PROJ-1',
    },
  ]
  expect(nowLine(scope)).toBe('Build step')
  scope.currentWork[0]!.currentStep = null
  expect(nowLine(scope)).toBe('Meaningful event')
  scope.recentEvents = []
  expect(nowLine(scope)).toBe('Working')
})
