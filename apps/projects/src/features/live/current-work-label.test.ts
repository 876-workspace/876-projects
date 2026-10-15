import { expect, it } from 'vitest'
import { currentWorkLabel } from './current-work-label'
import { liveScope } from './live-fixtures'

it('prefers the in-progress task activeForm over step and issue titles', () => {
  const scope = liveScope()
  scope.progress.current = [
    {
      id: 't1',
      title: 'Map native Muse event classes',
      activeForm: 'Mapping native Muse event classes',
      taskClass: 'work',
      status: 'in-progress',
      startedAt: 900,
      completedAt: null,
    },
  ]
  scope.currentWork[0]!.currentStep = {
    id: 's1',
    key: 'research',
    title: 'Research runtime events',
    status: 'running',
  }
  expect(currentWorkLabel(scope)).toBe('Mapping native Muse event classes')
})

it('skips system tasks and falls back through step to issue title', () => {
  const scope = liveScope()
  scope.progress.current = [
    {
      id: 't1',
      title: 'Verify Live presence',
      taskClass: 'system',
      status: 'in-progress',
      startedAt: 900,
      completedAt: null,
    },
  ]
  scope.currentWork[0]!.currentStep = {
    id: 's1',
    key: 'research',
    title: 'Research runtime events',
    status: 'running',
  }
  expect(currentWorkLabel(scope)).toBe('Research runtime events')

  scope.currentWork[0]!.currentStep = null
  expect(currentWorkLabel(scope)).toBe('Dashboard work')
})

it('keeps lifecycle and event fallbacks when no work resolves', () => {
  const scope = liveScope()
  scope.progress.current = []
  scope.currentWork = []
  scope.lifecycle!.state = 'verifying'
  expect(currentWorkLabel(scope)).toBe('Verifying')
  scope.lifecycle!.state = 'handoff'
  expect(currentWorkLabel(scope)).toBe('Handing off')
  scope.lifecycle!.state = 'live'
  scope.recentEvents = [
    {
      id: 'e1',
      type: 'step.status-changed',
      at: 970,
      summary: 'Meaningful event',
      issueIdentifier: 'PROJ-1',
    },
  ]
  expect(currentWorkLabel(scope)).toBe('Step status changed')
  scope.recentEvents = []
  expect(currentWorkLabel(scope)).toBe('Working')
})

it('humanizes a raw machine event instead of leaking its summary', () => {
  const scope = liveScope()
  scope.currentWork = []
  scope.lifecycle!.state = 'live'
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
