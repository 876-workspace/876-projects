import { expect, it } from 'vitest'
import { currentWorkLabel } from './current-work-label'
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
  expect(currentWorkLabel(scope)).toBe('Current task')
  scope.progress.current = []
  expect(currentWorkLabel(scope)).toBe('Verifying')
  scope.lifecycle!.state = 'handoff'
  expect(currentWorkLabel(scope)).toBe('Handing off')
  scope.lifecycle!.state = 'waiting'
  expect(currentWorkLabel(scope)).toBe('Waiting')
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
  expect(currentWorkLabel(scope)).toBe('Build step')
  scope.currentWork[0]!.currentStep = null
  expect(currentWorkLabel(scope)).toBe('Step status changed')
  scope.recentEvents = []
  expect(currentWorkLabel(scope)).toBe('Working')
})

it('humanizes a raw machine event instead of leaking its summary', () => {
  const scope = liveScope()
  scope.lifecycle!.state = 'live'
  scope.currentWork[0]!.currentStep = null
  scope.recentEvents = [
    {
      id: 'e1',
      type: 'execution.started',
      at: 970,
      summary: 'execution.started',
      issueIdentifier: 'PROJ-1',
    },
  ]
  expect(currentWorkLabel(scope)).toBe('Execution started')
})
