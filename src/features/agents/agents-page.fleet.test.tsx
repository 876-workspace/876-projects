import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { AgentSession } from '@876/projects/contracts'
import { fleet, machine } from '@/features/fleet/fleet-fixtures'
import { AgentsPage } from './agents-page'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const field = { value: null, source: null }

function root(id: string, machineId: string | null): AgentSession {
  return {
    id,
    rootId: id,
    parentId: null,
    depth: 0,
    projectId: 'project',
    issueId: 'issue',
    issueKey: null,
    runId: `run_${id}`,
    goalId: null,
    title: `Session ${id}`,
    stage: 'implementing',
    state: 'active',
    executionStatus: 'running',
    outcome: null,
    summary: null,
    note: null,
    identity: {
      harness: { value: 'claude', source: 'observed' },
      harnessVersion: field,
      model: { value: 'claude-sonnet-5-5', source: 'reported' },
      reasoningEffort: field,
      role: 'orchestrator',
      typeName: null,
    },
    runtime: machineId
      ? {
          provider: 'local',
          authority: 'projects',
          accessMode: null,
          machineId,
        }
      : null,
    taskCounts: { done: 0, total: 0 },
    currentTask: null,
    startedAt: '2026-11-15T00:00:00Z',
    lastActivityAt: '2026-11-15T00:00:00Z',
    endedAt: null,
  }
}

const GENERATED_AT = Date.parse('2026-11-15T00:00:10Z') / 1000

function stubFetch() {
  const fetcher = vi.fn(async (url: string) => ({
    ok: true,
    status: 200,
    json: async () =>
      url.startsWith('/api/delivery/fleet')
        ? {
            data: fleet({
              machines: [machine({ id: 'm1', label: 'worker-1' })],
            }),
          }
        : { data: { sessions: [] } },
  }))
  vi.stubGlobal('fetch', fetcher)
  return fetcher
}

it('names each session machine and groups sessions by machine on request', () => {
  stubFetch()
  render(
    <AgentsPage
      initialSessions={[root('a', 'm1'), root('b', null)]}
      initialFleet={fleet({
        machines: [
          machine({ id: 'm1', label: 'worker-1' }),
          machine({ id: 'm2', label: 'worker-2', online: false }),
        ],
      })}
      generatedAt={GENERATED_AT}
    />
  )
  // The machine sits in the card's details, not on its face.
  expect(screen.queryByTestId('machine-chip')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Expand Session a' }))
  expect(screen.getAllByTestId('machine-chip')).toHaveLength(1)
  expect(screen.queryByTestId('machine-group')).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'Display' }))
  const toggle = screen.getByRole('button', { name: 'Group by machine' })
  expect(toggle).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(toggle)
  expect(toggle).toHaveAttribute('aria-pressed', 'true')

  const groups = screen.getAllByTestId('machine-group')
  expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
    'Sessions on worker-1',
    'Sessions on No machine',
  ])
  expect(within(groups[0]!).getByText('Session a')).toBeInTheDocument()
  expect(within(groups[1]!).getByText('Session b')).toBeInTheDocument()

  fireEvent.click(toggle)
  expect(screen.queryByTestId('machine-group')).toBeNull()
})

it('still lists sessions when the fleet is unavailable', () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: false, status: 403, json: async () => ({}) }))
  )
  render(
    <AgentsPage
      initialSessions={[root('a', 'm1')]}
      generatedAt={GENERATED_AT}
    />
  )
  expect(screen.getByText('Session a')).toBeInTheDocument()
  expect(screen.queryByTestId('machine-chip')).toBeNull()
})

it('shows the plan trail, sub-agents and the runtime timeline for the selected session', async () => {
  const child: AgentSession = {
    ...root('child', null),
    rootId: 'a',
    parentId: 'a',
    depth: 1,
    title: 'Review the change',
    identity: {
      harness: { value: 'codex', source: 'observed' },
      harnessVersion: field,
      model: { value: 'gpt-6', source: 'reported' },
      reasoningEffort: field,
      role: 'reviewer',
      typeName: null,
    },
  }
  const detail: AgentSession = {
    ...root('a', 'm1'),
    tasks: [
      { id: 't1', title: 'Write the test', status: 'done', position: 0 },
      { id: 't2', title: 'Fix the queue', status: 'in_progress', position: 1 },
    ],
    children: [child],
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => ({
        data: url.includes('/timeline')
          ? {
              executionId: 'a',
              runId: 'run_a',
              turns: [],
              entries: [],
              nextCursor: null,
              hasMore: false,
            }
          : url.startsWith('/api/delivery/fleet')
            ? fleet()
            : url.includes('?')
              ? { sessions: [root('a', 'm1')] }
              : detail,
      }),
    }))
  )
  render(
    <AgentsPage
      initialSessions={[root('a', 'm1')]}
      initialFleet={fleet()}
      generatedAt={GENERATED_AT}
    />
  )
  fireEvent.click(within(screen.getByTestId('agent-title')).getByRole('button'))
  const panel = await screen.findByRole('region', {
    name: 'Selected agent session',
  })
  expect(await within(panel).findByTestId('agent-trail')).toHaveTextContent(
    'Fix the queue'
  )
  expect(within(panel).getByText('1 of 2 done')).toBeInTheDocument()
  expect(within(panel).getByTestId('crew-member')).toHaveTextContent(
    'Review the change'
  )
  expect(
    await within(panel).findByRole('region', { name: 'Runtime timeline' })
  ).toBeInTheDocument()
})
