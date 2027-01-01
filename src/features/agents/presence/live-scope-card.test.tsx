import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { isStillHeld, LiveScopeCard } from './live-scope-card'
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

describe('finished agents when a plan arrives', () => {
  const agent = (id: string, patch: Partial<PresenceExecution> = {}) => ({
    ...lead, id, parentId: lead.id, depth: 1, role: 'worker', title: id, ...patch,
  })
  const finished = (id: string) => agent(id, {
    state: 'ended', live: false, outcome: 'completed', finishedAt: 700,
    report: { title: 'Report', status: 'final' },
  })
  const model: PresenceCardModel = {
    ...card, shape: 'orchestrated',
    executions: [lead, agent('running'), finished('one'), finished('two')],
  }
  const withStep = (workerIds: string[]): PresenceCardModel => ({
    ...model,
    todos: [{ id: 't', title: 'First step', status: 'pending', workerIds }],
  })
  const open = (model: PresenceCardModel) => {
    const view = render(<LiveScopeCard model={model} now={900} />)
    fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
    return (next: PresenceCardModel) =>
      view.rerender(<LiveScopeCard model={next} now={900} />)
  }
  const step = () => within(screen.getByText('First step').closest('li')!)
  const lines = () => screen.getAllByRole('button', { name: /finished$/ })
  const expanded = (line: HTMLElement) => line.getAttribute('aria-expanded')

  it('leaves the steps alone when the line under the plan is used', () => {
    open(withStep(['one']))
    const [stepLine, planLine] = lines()
    fireEvent.click(planLine!)
    expect([stepLine!, planLine!].map(expanded)).toEqual(['false', 'true'])
    fireEvent.click(stepLine!)
    fireEvent.click(planLine!)
    expect([stepLine!, planLine!].map(expanded)).toEqual(['true', 'false'])
  })

  it.each([
    ['at once', []],
    ['after a plan without agents', [withStep([])]],
  ])('keeps rows open that move to a step %s, and then apart', (_, before) => {
    const refresh = open(model)
    fireEvent.click(screen.getByRole('button', { name: '2 finished' }))
    before.forEach(refresh)
    refresh(withStep(['one']))
    expect(step().getByText('one')).toBeVisible()
    const [stepLine, planLine] = lines()
    expect([stepLine!, planLine!].map(expanded)).toEqual(['true', 'true'])
    fireEvent.click(planLine!)
    expect([stepLine!, planLine!].map(expanded)).toEqual(['true', 'false'])
  })

  it('starts closed on a step whose own agent finishes', () => {
    const running = {
      ...withStep(['three']),
      executions: [...model.executions, agent('three')],
    }
    const refresh = open(running)
    fireEvent.click(screen.getByRole('button', { name: '2 finished' }))
    refresh({
      ...running, executions: [...model.executions, finished('three')],
    })
    expect(step().getByRole('button', { name: '1 finished' }))
      .toHaveAttribute('aria-expanded', 'false')
  })
})

describe('agent counts on the card', () => {
  const model = (
    patch: Partial<PresenceCardModel>
  ): PresenceCardModel => ({ ...card, shape: 'orchestrated', ...patch })
  const rollup = () => screen.getByTestId('agent-rollup')

  it('counts a stopped parent that stays in view as stopped', () => {
    const parent: PresenceExecution = {
      ...lead, id: 'parent', parentId: lead.id, depth: 1, role: 'worker',
      state: 'ended', live: false, outcome: 'canceled', finishedAt: 700,
    }
    const child: PresenceExecution = {
      ...lead, id: 'child', parentId: 'parent', depth: 2, role: 'worker',
    }
    render(
      <LiveScopeCard
        model={model({ executions: [lead, parent, child] })}
        now={900}
      />
    )
    expect(rollup()).toHaveTextContent('1 running')
    expect(rollup()).toHaveTextContent('1 stopped')
  })

  it('names failed agents on a closed card of the first level', () => {
    render(
      <LiveScopeCard
        model={model({
          agentCounts: {
            running: 1, queued: 0, finished: 0, failed: 2, total: 3,
          },
        })}
        now={900}
      />
    )
    expect(rollup()).toHaveTextContent('2 failed')
  })
})

describe('isStillHeld', () => {
  const since = '2027-01-01T10:00:00.000Z'
  const at = Date.parse(since) / 1000
  const held = (lastActivityAt: number) => ({
    stageHistory: [{ stage: 'waiting' as const, at: since }],
    lastActivityAt,
  })

  it('believes an agent that stopped working, and not one that went on', () => {
    expect(isStillHeld(held(at + 20), undefined)).toBe(true)
    expect(isStillHeld(held(at + 600), undefined)).toBe(false)
  })

  it('believes a question that the tool reports, whatever came after', () => {
    const lead = {
      runtimeSummary: { waiting: { reason: 'input' } },
    } as unknown as Parameters<typeof isStillHeld>[1]
    expect(isStillHeld(held(at + 600), lead)).toBe(true)
  })
})
