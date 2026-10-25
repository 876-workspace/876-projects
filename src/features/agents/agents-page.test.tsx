import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { AgentSession } from '@876/projects/contracts'
import {
  AgentSessionRow,
  AgentsPage,
  agentSessionsQuery,
} from './agents-page.js'

const field = { value: null, source: null }
const session: AgentSession = {
  id: 'root',
  rootId: 'root',
  parentId: null,
  depth: 0,
  projectId: 'project',
  issueId: 'issue',
  issueKey: 'APP-1',
  runId: 'run',
  goalId: null,
  title: 'Build Agents',
  stage: 'implementing',
  state: 'active',
  outcome: null,
  summary: null,
  note: 'Working on the page',
  identity: {
    harness: { value: 'codex', source: 'observed' },
    harnessVersion: field,
    model: { value: 'gpt-6', source: 'reported' },
    reasoningEffort: field,
    role: 'orchestrator',
  },
  taskCounts: { done: 2, total: 4 },
  currentTask: 'Build rows',
  startedAt: '2026-10-24T00:00:00Z',
  lastActivityAt: '2026-10-24T00:00:00Z',
  endedAt: null,
}
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
it('renders identity provenance, unknown values, progress and issue link', () => {
  render(
    <AgentSessionRow
      session={session}
      now={Date.parse(session.startedAt) / 1000}
      onSelect={vi.fn()}
    />
  )
  expect(screen.getAllByText('gpt-6')[0]).toBeInTheDocument()
  expect(screen.queryByText(/unknown/)).toBeNull()
  expect(screen.getAllByText(/Codex · Orchestrator/)[0]).toBeInTheDocument()
  expect(screen.getByLabelText('Plan progress')).toHaveTextContent('2/4')
  expect(screen.getByRole('link', { name: 'APP-1' })).toHaveAttribute(
    'href',
    '/issues/APP-1'
  )
})
it('expands a recursive worker tree with descendant counts', () => {
  const child = {
    ...session,
    id: 'child',
    title: 'Worker',
    depth: 1,
    children: [{ ...session, id: 'nested', title: 'Nested worker', depth: 2 }],
  }
  render(
    <AgentSessionRow
      session={{ ...session, children: [child] }}
      now={0}
      onSelect={vi.fn()}
    />
  )
  expect(screen.queryByText('Worker')).toBeNull()
  expect(screen.getByText(/Subagents 2/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '▸ 2 workers' }))
  expect(screen.getAllByText('Worker')[0]).toBeInTheDocument()
  fireEvent.click(screen.getAllByRole('button', { name: '▸ 1 workers' })[0]!)
  expect(screen.getAllByText('Nested worker').length).toBeGreaterThan(0)
})
it('builds encoded filters and omits blank values', () => {
  expect(
    new URLSearchParams(
      agentSessionsQuery({
        state: 'ended',
        harness: 'claude code',
        projectId: 'p/1',
      })
    ).get('harness')
  ).toBe('claude code')
  expect(
    agentSessionsQuery({ state: 'live', harness: ' ', projectId: '' })
  ).toBe('state=live&limit=50')
})
it('shows the empty state and sends changed filters to the proxy', async () => {
  const fetcher = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ data: { sessions: [] } }),
  })
  vi.stubGlobal('fetch', fetcher)
  render(<AgentsPage initialSessions={[]} generatedAt={1000} />)
  expect(screen.getByText('No agents running.')).toBeInTheDocument()
  expect(
    screen.getByText(/session_start through the 876 Projects MCP/)
  ).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('State'), { target: { value: 'all' } })
  fireEvent.change(screen.getByLabelText('Harness'), {
    target: { value: 'codex' },
  })
  fireEvent.change(screen.getByLabelText('Project'), {
    target: { value: 'project' },
  })
  await waitFor(() =>
    expect(fetcher).toHaveBeenCalledWith(
      '/api/agent-sessions?state=all&limit=50&harness=codex&projectId=project',
      expect.anything()
    )
  )
})
it('loads selected session tasks and notes', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => ({
      ok: true,
      json: async () => ({
        data: url.includes('?')
          ? { sessions: [session] }
          : {
              ...session,
              tasks: [
                {
                  id: 'task',
                  title: 'Verify agents',
                  status: 'done',
                  position: 0,
                },
              ],
            },
      }),
    }))
  )
  render(<AgentsPage initialSessions={[session]} generatedAt={1000} />)
  fireEvent.click(screen.getByRole('button', { name: 'Build Agents' }))
  expect(await screen.findByText('Verify agents')).toBeInTheDocument()
  expect(screen.getAllByText('Working on the page')[0]).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'done' })).toBeInTheDocument()
})
