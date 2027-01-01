/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AgentSession } from '@876/projects/contracts'
import { AgentsSection } from '@/features/home/home-dashboard'
import { AgentsPage } from './agents-page'
import { liveList, liveOrchestrator } from '@/test/live-records'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ data: { sessions: [] } }),
    }))
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const GENERATED_AT = Date.parse('2026-11-15T00:10:00Z') / 1000
const ago = (seconds: number) =>
  new Date((GENERATED_AT - seconds) * 1000).toISOString()
const field = { value: null, source: null }

function session(id: string, extra: Partial<AgentSession> = {}): AgentSession {
  return {
    id,
    rootId: id,
    parentId: null,
    depth: 0,
    projectId: 'project',
    issueId: 'issue',
    issueKey: 'PROJ-1',
    runId: 'run',
    goalId: null,
    title: `Session ${id}`,
    stage: 'implementing',
    executionStatus: 'running',
    state: 'active',
    outcome: null,
    summary: null,
    note: null,
    identity: {
      harness: { value: 'claude-code', source: 'observed' },
      harnessVersion: field,
      model: { value: 'claude-sonnet-5-5', source: 'reported' },
      reasoningEffort: field,
      role: 'orchestrator',
      typeName: null,
    },
    runtime: null,
    taskCounts: { done: 0, total: 0 },
    currentTask: null,
    startedAt: ago(600),
    lastActivityAt: ago(60),
    endedAt: null,
    ...extra,
  }
}

function worker(id: string, parent: string): AgentSession {
  return session(id, {
    rootId: parent,
    parentId: parent,
    depth: 1,
    title: `Worker ${id}`,
    identity: { ...session(id).identity, role: 'implementer' },
  })
}

const page = (sessions: AgentSession[]) =>
  render(
    <AgentsPage
      initialSessions={sessions}
      generatedAt={GENERATED_AT}
      viewer={{ id: 'u_me' }}
    />
  )
const cards = () => screen.queryAllByRole('article')
const expand = () =>
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
const title = () => screen.getByTestId('agent-title')
const rowTitles = () =>
  screen.getAllByTestId('worker-title').map((row) => row.textContent)

const three = () => [
  session('first', {
    lastActivityAt: ago(300),
    children: [worker('w1', 'first')],
  }),
  session('lead', {
    lastActivityAt: ago(5),
    children: [worker('w2', 'lead')],
  }),
  session('second', { lastActivityAt: ago(100) }),
]

it('draws one card for three sessions on a Run, led by the newest, with each row once', () => {
  const onSessions = three()
  page(onSessions)

  expect(cards()).toHaveLength(1)
  expect(title()).toHaveTextContent('Session lead')
  // The counts are of sessions, not cards.
  expect(screen.getByTestId('user-group')).toHaveTextContent('5 running')

  expand()
  // Each orchestrator is followed by its own workers.
  expect(rowTitles().sort()).toEqual(
    ['Session first', 'Session second', 'Worker w1', 'Worker w2'].sort()
  )
  const rows = rowTitles()
  expect(rows[rows.indexOf('Session first') + 1]).toBe('Worker w1')
  expect(
    screen
      .getAllByTestId('agent-role')
      .filter((badge) => badge.textContent === 'Orchestrator')
  ).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: 'Session second' }))
  expect(fetch).toHaveBeenCalledWith(
    '/api/agent-sessions/second',
    expect.anything()
  )
})

it('keeps a card for each Run, each person, and each session with no Run', () => {
  page([
    session('a'),
    session('b', { runId: 'other-run' }),
    session('c', { userId: 'u_other', userName: 'Sam' }),
    session('d', { runId: '' }),
    session('e', { runId: '' }),
    session('f', { runId: 'standing', unplanned: true, issueKey: null }),
    session('g', { runId: 'standing', unplanned: true, issueKey: null }),
  ])

  expect(cards()).toHaveLength(7)
})

it('swaps the lead when the lead goes idle and another session is active', () => {
  const lead = (
    first: Partial<AgentSession>,
    second: Partial<AgentSession>
  ) => {
    page([session('one', first), session('two', second)])
    expect(cards()).toHaveLength(1)
    const text = title().textContent
    cleanup()
    return text
  }

  expect(lead({ lastActivityAt: ago(10) }, { lastActivityAt: ago(60) })).toBe(
    'Session one'
  )
  expect(
    lead(
      { state: 'idle', lastActivityAt: ago(400) },
      { lastActivityAt: ago(60) }
    )
  ).toBe('Session two')
  // Heard from last, but over: its worker keeps it on the card, not the lead.
  expect(
    lead(
      {
        state: 'ended',
        outcome: 'handed_off',
        executionStatus: 'completed',
        endedAt: ago(5),
        lastActivityAt: ago(5),
        children: [worker('w', 'one')],
      },
      { lastActivityAt: ago(60) }
    )
  ).toBe('Session two')
})

it('does not read as a chain because another orchestrator has workers', () => {
  page(three())

  expect(cards()[0]).toHaveAttribute('data-shape', 'orchestrated')
})

it('keeps the lead plan map and lists the other orchestrator below it', () => {
  page([
    session('lead', {
      lastActivityAt: ago(5),
      tasks: [
        {
          id: 't1',
          title: 'Ship it',
          status: 'in_progress',
          position: 0,
        },
      ] as AgentSession['tasks'],
      children: [worker('w2', 'lead')],
    }),
    session('other', { children: [worker('w1', 'other')] }),
  ])

  expand()

  expect(screen.getByRole('region', { name: 'Plan map' })).toBeInTheDocument()
  const others = screen.getByRole('region', { name: 'Current' })
  expect(
    within(others)
      .getAllByTestId('worker-title')
      .map((row) => row.textContent)
  ).toEqual(['Session other', 'Worker w1'])
})

it('draws the Run once on Home', () => {
  const working = (id: string, heard: number) =>
    liveOrchestrator(id, {
      title: `Session ${id}`,
      last_active_at: GENERATED_AT - heard,
    })
  render(
    <AgentsSection
      canViewDelivery
      seed={{
        orchestrators: liveList([
          working('first', 300),
          working('lead', 5),
          working('second', 100),
        ]),
        generatedAt: GENERATED_AT,
        status: 'ok',
      }}
      projects={[]}
    />
  )

  expect(cards()).toHaveLength(1)
  expect(title()).toHaveTextContent('Session lead')
})
