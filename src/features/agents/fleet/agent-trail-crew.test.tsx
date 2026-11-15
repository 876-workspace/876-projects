import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import type { AgentSession, AgentSessionTask } from '@876/projects/contracts'
import { AgentCrew } from './agent-crew'
import { AgentTrail } from './agent-trail'

afterEach(cleanup)

const task = (
  id: string,
  position: number,
  status: AgentSessionTask['status']
): AgentSessionTask => ({ id, title: `Step ${id}`, position, status })

it('lists plan steps in order with the current one marked', () => {
  render(
    <AgentTrail
      tasks={[
        task('c', 2, 'pending'),
        task('a', 0, 'done'),
        task('b', 1, 'in_progress'),
      ]}
    />
  )
  expect(screen.getByText('1 of 3 done')).toBeInTheDocument()
  const steps = within(screen.getByTestId('agent-trail')).getAllByRole(
    'listitem'
  )
  expect(steps.map((step) => step.textContent)).toEqual([
    'Step aDone',
    'Step bIn progress',
    'Step cNot started',
  ])
  expect(steps[1]).toHaveAttribute('aria-current', 'step')
  expect(steps[0]).not.toHaveAttribute('aria-current')
})

it('says so when the plan has no steps', () => {
  render(<AgentTrail tasks={[]} />)
  expect(screen.getByText('No plan tasks reported.')).toBeInTheDocument()
})

function child(
  id: string,
  overrides: Partial<AgentSession> = {}
): AgentSession {
  return {
    id,
    rootId: 'root',
    parentId: 'root',
    depth: 1,
    projectId: 'p',
    issueId: 'i',
    issueKey: null,
    runId: 'r',
    goalId: null,
    title: `Child ${id}`,
    stage: 'implementing',
    state: 'active',
    outcome: null,
    summary: null,
    note: null,
    identity: {
      harness: { value: 'claude', source: 'observed' },
      harnessVersion: { value: null, source: null },
      model: { value: 'claude-sonnet-5-5', source: 'reported' },
      reasoningEffort: { value: null, source: null },
      role: 'reviewer',
    },
    taskCounts: { total: 0, done: 0 },
    currentTask: null,
    startedAt: '2026-11-15T00:00:00Z',
    lastActivityAt: '2026-11-15T00:00:00Z',
    endedAt: null,
    ...overrides,
  }
}

it('shows each sub-agent with its role, state and how it ended', () => {
  const now = Date.parse('2026-11-15T00:00:30Z') / 1000
  const root = child('root', {
    parentId: null,
    depth: 0,
    children: [
      child('live'),
      child('quota', {
        state: 'ended',
        outcome: 'failed',
        endedAt: '2026-11-15T00:00:20Z',
        runtimeSummary: {
          source: 'stream',
          observerHealth: 'stopped',
          openTurnStartedAt: null,
          currentTool: null,
          filesTouched: { count: 0, recent: [] },
          tokens: null,
          lastActivityAt: null,
          waiting: null,
          endClass: 'quota',
        },
      }),
    ],
  })
  render(<AgentCrew session={root} now={now} />)
  const members = screen.getAllByTestId('crew-member')
  expect(members).toHaveLength(2)
  expect(members[0]).toHaveTextContent('reviewer')
  expect(members[0]).toHaveTextContent('Live')
  expect(members[1]).toHaveTextContent('Ended')
  expect(members[1]).toHaveTextContent('Out of quota')
})

it('renders nothing for a session with no sub-agents', () => {
  const { container } = render(<AgentCrew session={child('root')} now={0} />)
  expect(container).toBeEmptyDOMElement()
})
