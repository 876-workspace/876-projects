import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { LiveScopeCard } from './live-scope-card'
import type { PresenceCardModel, PresenceExecution } from './types'

const lead: PresenceExecution = {
  id: 'exe_1', parentId: null, depth: 0, startedAt: 10, finishedAt: null,
  lastActivityAt: 800, state: 'live', live: true,
  harnessName: 'Claude Code', harnessIconKey: null, modelName: 'Sonnet',
  modelIconKey: null, title: 'Connected session', todos: [],
  taskCounts: { total: 0, completed: 0, inProgress: 0 },
  role: 'orchestrator', reasoning: null, currentTask: null,
  activity: { text: 'Working', kind: 'heartbeat', at: 800, title: null },
}
const card: PresenceCardModel = {
  id: 'run_1', title: 'Connected session', issueKey: null, unplanned: true,
  projectName: null, destination: null, status: 'Running', terminal: false,
  phase: { label: 'Implementing', tone: 'neutral' }, stage: null, note: null,
  shape: 'solo', description: '', summary: null, lastActivityAt: 800,
  todos: [], executions: [lead],
  taskCounts: { total: 0, completed: 0, inProgress: 0, blocked: 0, failed: 0 },
}

it('renders a connected unassigned lead as idle without a running timer', () => {
  const view = render(<LiveScopeCard model={card} now={900} />)
  expect(screen.getByText('Idle')).toBeVisible()
  expect(screen.queryByText('Working')).toBeNull()
  expect(screen.queryByTestId('run-duration')).toBeNull()
  expect(screen.getByTestId('last-sync')).toBeVisible()

  view.rerender(<LiveScopeCard model={{
    ...card, executions: [{ ...lead, taskCounts: { total: 1, completed: 0, inProgress: 1 } }],
  }} now={900} />)
  expect(screen.getAllByText('Working').length).toBeGreaterThan(0)
  expect(screen.getByTestId('run-duration')).toBeVisible()
})

it('keeps the finished line open when the card gets a plan map', () => {
  const agent = (id: string, patch: Partial<PresenceExecution> = {}) => ({
    ...lead, id, parentId: lead.id, depth: 1, role: 'worker', title: id, ...patch,
  })
  const model: PresenceCardModel = {
    ...card, shape: 'orchestrated',
    executions: [
      lead,
      agent('running'),
      agent('finished', {
        state: 'ended', live: false, outcome: 'completed', finishedAt: 700,
        report: { title: 'Report', status: 'final' },
      }),
    ],
  }
  const view = render(<LiveScopeCard model={model} now={900} />)
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  fireEvent.click(screen.getByRole('button', { name: '1 finished' }))

  view.rerender(<LiveScopeCard model={{
    ...model, todos: [{ id: 't', title: 'First step', status: 'pending' }],
  }} now={900} />)
  expect(screen.getByRole('region', { name: 'Plan map' })).toBeVisible()
  expect(screen.getByRole('button', { name: '1 finished' }))
    .toHaveAttribute('aria-expanded', 'true')

  // The to-do now names the agent, so its row moves to the line of that step.
  view.rerender(<LiveScopeCard model={{
    ...model,
    todos: [{
      id: 't', title: 'First step', status: 'pending', workerIds: ['finished'],
    }],
  }} now={900} />)
  const step = screen.getByText('First step').closest('li')!
  const line = within(step).getByRole('button', { name: '1 finished' })
  expect(line).toHaveAttribute('aria-expanded', 'true')
  expect(within(step).getByText('finished')).toBeVisible()
  fireEvent.click(line)
  expect(line).toHaveAttribute('aria-expanded', 'false')
})
