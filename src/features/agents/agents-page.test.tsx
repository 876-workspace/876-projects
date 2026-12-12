import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { AgentSession } from '@876/projects/contracts'
import { isLiveSession, toPresenceExecution } from './presence/adapter'
import { ReasoningChip } from './presence/agent-row'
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
  executionStatus: 'running',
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
it.each([
  ['no_progress', 'No progress reported'],
  ['telemetry_lost', 'Telemetry lost'],
] as const)(
  'shows %s without changing server liveness',
  (progressStatus, label) => {
    const now = Date.parse(session.startedAt) / 1000
    const current = { ...session, progressStatus }
    expect(toPresenceExecution(current, now).live).toBe(true)
    render(<AgentSessionRow session={current} now={now} onSelect={vi.fn()} />)
    // One status word on the card; telemetry states stay off the face.
    expect(screen.getByText('Working')).toBeInTheDocument()
    expect(screen.queryByText(label)).toBeNull()
  }
)
it('keeps lost, ended, and flat worker snapshots out of Live on both surfaces', () => {
  const now = Date.parse(session.startedAt) / 1000
  expect(isLiveSession(session, now)).toBe(true)
  expect(isLiveSession(session, now + 120)).toBe(true)
  expect(isLiveSession(session, now + 900)).toBe(false)
  expect(isLiveSession({ ...session, parentId: 'parent' }, now)).toBe(false)
  expect(isLiveSession({ ...session, rootId: 'parent' }, now)).toBe(false)
  expect(isLiveSession({ ...session, outcome: 'completed' }, now)).toBe(false)
})
it('includes a live child and excludes queued or stale processes', () => {
  const now = Date.parse(session.startedAt) / 1000
  const worker = {
    ...session,
    id: 'worker',
    rootId: session.id,
    parentId: session.id,
    identity: { ...session.identity, role: 'worker' as const },
  }
  const endedRoot = {
    ...session,
    executionStatus: 'failed',
    children: [worker],
  }
  expect(isLiveSession(endedRoot, now)).toBe(true)
  expect(
    isLiveSession(
      { ...endedRoot, children: [{ ...worker, executionStatus: 'queued' }] },
      now
    )
  ).toBe(false)
  expect(
    isLiveSession(
      { ...endedRoot, children: [{ ...worker, processStatus: 'exited' }] },
      now
    )
  ).toBe(false)
  expect(
    isLiveSession(
      {
        ...endedRoot,
        children: [
          {
            ...worker,
            processStatus: 'running',
            processHeartbeatAt: new Date((now - 181) * 1000).toISOString(),
          },
        ],
      },
      now
    )
  ).toBe(false)
})
it.each([
  ['none', 0],
  ['low', 1],
  ['xhigh', 1],
  ['max', 1],
])('renders %s as a ring with its word, never signal bars', (effort, arcs) => {
  render(<ReasoningChip effort={effort} />)
  const chip = screen.getByTestId('agent-reasoning')
  const ring = chip.querySelector('svg')!
  expect(ring.querySelectorAll('circle')).toHaveLength(1 + arcs)
  expect(chip.querySelector('rect')).toBeNull()
  expect(chip).toHaveAttribute(
    'aria-label',
    expect.stringContaining('Reasoning effort:')
  )
})
it('draws an unknown effort as a dashed ring that keeps its own label', () => {
  render(<ReasoningChip effort="future-level" />)
  const chip = screen.getByTestId('agent-reasoning')
  expect(chip).toHaveTextContent('Future Level')
  expect(chip.querySelector('circle')).toHaveAttribute(
    'stroke-dasharray',
    '2 2'
  )
})
it('renders the Live card with identity, progress and issue link', () => {
  render(
    <AgentSessionRow
      session={session}
      now={Date.parse(session.startedAt) / 1000}
      projectName="876 Projects"
      onSelect={vi.fn()}
    />
  )
  expect(screen.getByTestId('agent-title')).toHaveTextContent('Build Agents')
  expect(screen.queryByText(/unknown/i)).toBeNull()
  const model = screen.getByTestId('agent-model')
  expect(model).toHaveTextContent('GPT 6')
  expect(model).not.toHaveTextContent('Codex')
  expect(within(model).getByRole('img', { name: 'Codex' })).toHaveAttribute(
    'title',
    'Codex'
  )
  expect(screen.queryByTestId('agent-meta')).toBeNull()
  expect(screen.getByText('876 Projects')).toBeInTheDocument()
  expect(screen.getByText('Working')).toBeInTheDocument()
  expect(screen.getByText('2 of 4')).toBeInTheDocument()
  expect(screen.queryByTestId('stage-track')).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Build Agents' })).toHaveAttribute(
    'href',
    '/issues/APP-1'
  )
})
it('labels quiet and stalled sessions from server activity', () => {
  const start = Date.parse(session.startedAt) / 1000
  const { rerender } = render(
    <AgentSessionRow session={session} now={start + 300} onSelect={vi.fn()} />
  )
  expect(screen.getByText('Working')).toBeInTheDocument()
  expect(screen.getByTestId('last-sync')).toHaveTextContent('Synced 5m ago')
  rerender(
    <AgentSessionRow session={session} now={start + 3600} onSelect={vi.fn()} />
  )
  expect(screen.queryByText('No recent activity')).toBeNull()
  expect(screen.getByTestId('last-sync')).toHaveTextContent('Synced 1h ago')
})

it('shows a stuck Projects MCP call on the lead card until the call clears', () => {
  const turnAt = Date.parse(session.startedAt) / 1000
  const toolAt = turnAt + 120
  const toolTime = new Date(toolAt * 1000).toISOString()
  const runtimeSummary: NonNullable<AgentSession['runtimeSummary']> = {
    source: 'stream',
    observerHealth: 'healthy',
    openTurnStartedAt: session.startedAt,
    currentTool: {
      name: '876.projects_read',
      category: null,
      startedAt: toolTime,
    },
    filesTouched: { count: 0, recent: [] },
    tokens: null,
    lastActivityAt: toolTime,
    waiting: null,
    endClass: null,
  }
  const current = { ...session, lastActivityAt: toolTime, runtimeSummary }
  const onSelect = vi.fn()
  const { rerender } = render(
    <AgentSessionRow session={current} now={toolAt + 59} onSelect={onSelect} />
  )
  expect(screen.getByText('Working')).toBeInTheDocument()
  rerender(
    <AgentSessionRow session={current} now={toolAt + 60} onSelect={onSelect} />
  )
  expect(
    screen.getByText('Stuck: waiting on projects_read for 1 min')
  ).toBeInTheDocument()
  expect(screen.queryByText('Working')).toBeNull()
  expect(screen.queryByTestId('run-duration')).toBeNull()
  expect(screen.queryByTestId('last-sync')).toBeNull()

  rerender(
    <AgentSessionRow session={current} now={toolAt + 120} onSelect={onSelect} />
  )
  expect(
    screen.getByText('Stuck: waiting on projects_read for 2 min')
  ).toBeInTheDocument()

  rerender(
    <AgentSessionRow
      session={{
        ...current,
        runtimeSummary: { ...runtimeSummary, currentTool: null },
      }}
      now={toolAt + 121}
      onSelect={onSelect}
    />
  )
  expect(screen.queryByText(/^Stuck:/)).toBeNull()
  expect(screen.getByText('Working')).toBeInTheDocument()
  expect(screen.getByTestId('run-duration')).toBeInTheDocument()
  expect(screen.getByTestId('last-sync')).toBeInTheDocument()
})

it('summarizes subagents and expands the execution list and todos', () => {
  const child = {
    ...session,
    id: 'child',
    parentId: 'root',
    title: 'Worker',
    depth: 1,
    children: [{ ...session, id: 'nested', title: 'Nested', depth: 2 }],
  }
  const onSelect = vi.fn()
  render(
    <AgentSessionRow
      session={{
        ...session,
        tasks: [
          { id: 't1', title: 'Build rows', status: 'in_progress', position: 1 },
        ],
        children: [child],
      }}
      now={Date.parse(session.startedAt) / 1000}
      onSelect={onSelect}
    />
  )
  expect(screen.getByTestId('agent-rollup')).toHaveTextContent(/2 running/)
  expect(screen.queryByText('Todos')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  expect(screen.getByRole('region', { name: 'Plan map' })).toBeInTheDocument()
  expect(screen.getByText(/\(In progress\)/)).toHaveClass('sr-only')
  fireEvent.click(screen.getByRole('button', { name: 'Build rows' }))
  expect(onSelect).toHaveBeenCalledWith('child')
})
it('shows the linked worker and status alongside the orchestrator task', () => {
  const child = {
    ...session,
    id: 'child',
    parentId: 'root',
    depth: 1,
    title: 'Implement worker',
  }
  render(
    <AgentSessionRow
      session={{
        ...session,
        tasks: [
          {
            id: 'task',
            title: 'Implement phase',
            status: 'in_progress',
            position: 0,
            workerExecutions: [
              {
                id: 'child',
                issueId: 'issue',
                status: 'running',
                stage: null,
                stepId: null,
                briefId: null,
              },
            ],
            workerStatus: 'running',
          },
        ],
        children: [child],
      }}
      now={Date.parse(session.startedAt) / 1000}
      onSelect={vi.fn()}
    />
  )
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  const todos = screen.getByRole('region', { name: 'Plan map' })
  expect(within(todos).getByText('running')).toBeInTheDocument()
  expect(
    within(todos).getByRole('img', { name: 'GPT 6 · Codex' })
  ).toBeInTheDocument()
})
it('labels root and child todos with their separate owning assignments', () => {
  render(
    <AgentSessionRow
      session={{
        ...session,
        tasks: [
          {
            id: 'root-task',
            title: 'Coordinate work',
            status: 'in_progress',
            position: 0,
          },
        ],
        children: [
          {
            ...session,
            id: 'child',
            rootId: 'root',
            parentId: 'root',
            depth: 1,
            title: 'Verify lifecycle',
            tasks: [
              {
                id: 'child-task',
                title: 'Run checks',
                status: 'pending',
                position: 0,
              },
            ],
          },
        ],
      }}
      now={Date.parse(session.startedAt) / 1000}
      onSelect={vi.fn()}
    />
  )
  expect(screen.queryByText('Run checks')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  fireEvent.click(
    screen.getByRole('button', { name: 'Show details for Verify lifecycle' })
  )
  const rootTodos = screen.getByRole('region', { name: 'Plan map' })
  const childTodos = screen.getByRole('region', { name: 'Todos' })
  expect(within(rootTodos!).getByText('Coordinate work')).toBeInTheDocument()
  // Worker todos live in the worker's own region, never on the orchestrator spine.
  const spine = within(rootTodos).getAllByRole('list')[0]!
  expect(within(spine).queryByText('Run checks')).toBeNull()
  expect(rootTodos.contains(childTodos)).toBe(true)
  expect(within(childTodos!).getByText('Run checks')).toBeInTheDocument()
})
it('moves ended workers into the Earlier dropdown and out of Current', () => {
  const ended = {
    ...session,
    id: 'done',
    parentId: 'root',
    title: 'Finished worker',
    depth: 1,
    endedAt: '2026-10-24T00:00:30Z',
    outcome: 'completed' as const,
    taskCounts: { total: 0, done: 0 },
  }
  const live = {
    ...session,
    id: 'live',
    parentId: 'root',
    title: 'Live worker',
    currentTask: null,
  }
  render(
    <AgentSessionRow
      session={{ ...session, children: [ended, live] }}
      now={Date.parse(session.startedAt) / 1000}
      onSelect={vi.fn()}
    />
  )
  expect(screen.queryByText('Live worker')).toBeNull()
  expect(screen.queryByText('Finished worker')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  expect(screen.getByText('Live worker')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /1 earlier agent/ }))
  expect(screen.getByText('Finished worker')).toBeInTheDocument()
})
it('shows the delegated assignment and runtime details on a worker', () => {
  const child = {
    ...session,
    id: 'child',
    parentId: 'root',
    depth: 1,
    title: 'API worker',
    assignment: {
      task: { id: 'task', title: 'Build API' },
      brief: { id: 'brief', title: 'API brief' },
    },
    runtime: {
      provider: 'host',
      authority: 'external',
      accessMode: 'standard',
    },
  }
  render(
    <AgentSessionRow
      session={{ ...session, children: [child] }}
      now={Date.parse(session.startedAt) / 1000}
      onSelect={vi.fn()}
    />
  )
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  expect(screen.queryByText(/Brief: API brief/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /^Show details for/ }))
  const details = screen.getByTestId('row-details')
  expect(details).toHaveTextContent('Task: Build API')
  expect(details).toHaveTextContent('Brief: API brief')
  expect(details).toHaveTextContent(
    'Runtime: host (external) · Access: standard'
  )
})
it('shows an ended worker outcome without an in-flight progress bar', () => {
  const stopped = {
    ...session,
    id: 'stopped',
    parentId: 'root',
    depth: 1,
    title: 'Stopped worker',
    outcome: 'handed_off' as const,
    endedAt: '2026-10-24T00:00:30Z',
    taskCounts: { total: 2, done: 0 },
  }
  render(
    <AgentSessionRow
      session={{ ...session, children: [stopped] }}
      now={Date.parse(session.startedAt) / 1000}
      onSelect={vi.fn()}
    />
  )
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  fireEvent.click(screen.getByRole('button', { name: /^Show \d+ ended/ }))
  const row = screen.getByText('Stopped worker').closest('li')!
  expect(within(row).getByTestId('row-face')).toHaveTextContent(
    /^Stopped: taken over · ended/
  )
  expect(within(row).queryByRole('progressbar')).toBeNull()
})
it('shows pending access requests from the parent session only', () => {
  renderRow({
    ...session,
    accessRequests: [
      {
        id: 'a',
        executionId: 'child',
        issueId: 'issue-2',
        capability: 'issue.read',
        reason: 'Needs the sibling API issue',
        status: 'pending',
      },
      {
        id: 'b',
        executionId: 'child',
        issueId: 'issue-3',
        capability: 'issue.comment.write',
        reason: 'old',
        status: 'approved',
      },
    ],
  })
  const region = screen.getByRole('region', { name: 'Pending access requests' })
  expect(region).toHaveTextContent('1 access request waiting')
  expect(region).toHaveTextContent('issue.read: Needs the sibling API issue')
  expect(region).not.toHaveTextContent('issue.comment.write')
})
it('hides pending access requests from ended children and ignores expired requests', () => {
  const endedChild: AgentSession = {
    ...session,
    id: 'ended-child',
    parentId: session.id,
    depth: 1,
    state: 'ended',
    outcome: 'completed',
    endedAt: '2026-10-25T10:01:00Z',
  }
  renderRow({
    ...session,
    children: [endedChild],
    accessRequests: [
      {
        id: 'stale-pending',
        executionId: 'ended-child',
        issueId: 'issue-2',
        capability: 'issue.read',
        reason: 'Stale request from ended child',
        status: 'pending',
      },
      {
        id: 'expired-request',
        executionId: 'live-child',
        issueId: 'issue-3',
        capability: 'issue.comment.write',
        reason: 'Expired request',
        status: 'expired',
      },
    ],
  })
  expect(
    screen.queryByRole('region', { name: 'Pending access requests' })
  ).toBeNull()
})
it('never names a worker by a raw model id or general-purpose', () => {
  render(
    <AgentSessionRow
      session={{
        ...session,
        title: 'general-purpose',
        currentTask: null,
        identity: {
          ...session.identity,
          model: { value: 'claude-sonnet-5-5', source: 'reported' },
          harness: { value: 'claude-code', source: 'reported' },
          role: 'worker',
        },
      }}
      now={Date.parse(session.startedAt) / 1000}
      onSelect={vi.fn()}
    />
  )
  expect(screen.getByTestId('agent-title')).not.toHaveTextContent(
    'Untitled work'
  )
  const model = screen.getByTestId('agent-model')
  expect(model).toHaveTextContent('Claude Sonnet 5.5')
  expect(model).not.toHaveTextContent('Claude Code')
  expect(
    within(model).getByRole('img', { name: 'Claude Code' })
  ).toHaveAttribute('title', 'Claude Code')
  expect(screen.queryByTestId('agent-meta')).toBeNull()
})
it('names hook placeholder sessions after their current task', () => {
  render(
    <AgentSessionRow
      session={{
        ...session,
        title: 'claude-code session',
        currentTask: 'Fix the live card',
        identity: {
          ...session.identity,
          harness: { value: 'claude-code', source: 'observed' },
        },
      }}
      now={Date.parse(session.startedAt) / 1000}
      onSelect={vi.fn()}
    />
  )
  expect(screen.queryByText('claude-code session')).toBeNull()
  expect(screen.getAllByText('Fix the live card').length).toBeGreaterThan(0)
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
  fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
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
  fireEvent.click(screen.getByRole('button', { name: /^Open/ }))
  expect(await screen.findByText('Verify agents')).toBeInTheDocument()
  expect(screen.getAllByText('Working on the page')[0]).toBeInTheDocument()
  const trail = screen.getByTestId('agent-trail')
  expect(within(trail).getByText('Done')).toBeInTheDocument()
})

const START = Date.parse(session.startedAt) / 1000
const worker = (
  id: string,
  extra: Partial<AgentSession> = {}
): AgentSession => ({
  ...session,
  id,
  parentId: 'root',
  depth: 1,
  title: `Worker ${id}`,
  currentTask: null,
  ...extra,
})
const ended = (id: string, extra: Partial<AgentSession> = {}) =>
  worker(id, {
    endedAt: '2026-10-24T00:00:30Z',
    outcome: 'completed',
    ...extra,
  })
const report = (status = 'final') => ({
  id: 'r1',
  status,
  result: 'completed',
  title: 'Shipped the thing',
  submittedAt: '2026-10-24T00:00:30Z',
})
const renderRow = (root: AgentSession) =>
  render(<AgentSessionRow session={root} now={START} onSelect={vi.fn()} />)

it('renders a solo run as a compact card without a worker section', () => {
  const { container } = renderRow(session)
  expect(container.querySelector('article')).toHaveAttribute(
    'data-shape',
    'solo'
  )
  expect(screen.queryByTestId('agent-workers')).toBeNull()
  expect(screen.queryByTestId('agent-rollup')).toBeNull()
  expect(screen.queryByRole('region', { name: 'Current' })).toBeNull()
  expect(screen.getByText('2 of 4')).toBeInTheDocument()
})
it('does not show a progress bar for an ended root session', () => {
  renderRow({
    ...session,
    state: 'ended',
    outcome: 'handed_off',
    endedAt: '2026-10-24T00:00:30Z',
  })
  expect(screen.queryByRole('progressbar')).toBeNull()
  expect(screen.getByText('Stopped')).toBeInTheDocument()
})
it('keeps parallel workers as a flat list, not a timeline', () => {
  const { container } = renderRow({
    ...session,
    children: [worker('a'), worker('b')],
  })
  expect(container.querySelector('article')).toHaveAttribute(
    'data-shape',
    'orchestrated'
  )
  expect(screen.queryByTestId('agent-workers')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  expect(screen.getByRole('region', { name: 'Current' })).toBeInTheDocument()
  expect(screen.queryByTestId('worker-timeline')).toBeNull()
})
it('renders a nested worker chain as a vertical timeline', () => {
  const { container } = renderRow({
    ...session,
    children: [worker('a', { children: [worker('b', { depth: 2 })] })],
  })
  expect(container.querySelector('article')).toHaveAttribute(
    'data-shape',
    'chain'
  )
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  const timeline = screen.getByTestId('worker-timeline')
  expect(timeline.querySelectorAll('li')).toHaveLength(2)
  expect(screen.queryByRole('region', { name: 'Current' })).toBeNull()
})
it('renders workers that ran one after another as a timeline', () => {
  renderRow({
    ...session,
    children: [
      ended('a', {
        endedAt: '2026-10-24T00:00:10Z',
        taskCounts: { total: 1, done: 1 },
      }),
      worker('b', { startedAt: '2026-10-24T00:00:10Z' }),
    ],
  })
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  const steps = screen.getByTestId('worker-timeline').querySelectorAll('li')
  expect(steps).toHaveLength(2)
  // Live first, then done.
  expect(steps[0]).toHaveAttribute('data-state', 'live')
  expect(steps[1]).toHaveAttribute('data-state', 'ended')
  expect(screen.getByText('Worker a')).toBeInTheDocument()
  expect(screen.getByText('Worker b')).toBeInTheDocument()
})
it('collapses a quiet chain step into the disclosure the header promises', () => {
  renderRow({
    ...session,
    children: [
      ended('a', {
        endedAt: '2026-10-24T00:00:10Z',
        taskCounts: { total: 0, done: 0 },
      }),
      worker('b', { startedAt: '2026-10-24T00:00:10Z' }),
    ],
  })
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  expect(
    screen.getByTestId('worker-timeline').querySelectorAll('li[data-depth]')
  ).toHaveLength(1)
  expect(screen.queryByText('Worker a')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /1 earlier agent/ }))
  expect(screen.getByText('Worker a')).toBeInTheDocument()
})
const worked = { taskCounts: { total: 1, done: 1 } }
it('flags an ended worker that did real work but filed no report', () => {
  renderRow({
    ...session,
    children: [
      ended('a', { report: null, endedAt: '2026-10-24T00:00:10Z', ...worked }),
      worker('b', { startedAt: '2026-10-24T00:00:10Z' }),
    ],
  })
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  expect(screen.getByText('Done')).toBeInTheDocument()
  expect(screen.queryByText(/no final report/i)).toBeNull()
})
it('does not call a worker that did nothing "no final report"', () => {
  renderRow({
    ...session,
    children: [
      ended('a', { report: null, taskCounts: { total: 0, done: 0 } }),
      worker('b'),
    ],
  })
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  expect(screen.queryByText(/no final report/i)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /1 earlier agent/ }))
  expect(screen.getByText('Done')).toBeInTheDocument()
})
it('offers Review for a worker with a final report', () => {
  renderRow({
    ...session,
    children: [ended('a', { report: report(), ...worked }), worker('b')],
  })
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  fireEvent.click(screen.getByRole('button', { name: /^Show \d+ ended/ }))
  expect(screen.getByRole('button', { name: 'Review' })).toBeInTheDocument()
  expect(screen.queryByText(/no final report/i)).toBeNull()
})
it('treats a partial report as no final report', () => {
  renderRow({
    ...session,
    children: [
      ended('a', { report: report('partial'), ...worked }),
      worker('b'),
    ],
  })
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  fireEvent.click(screen.getByRole('button', { name: /^Show \d+ ended/ }))
  expect(screen.getByText('Done')).toBeInTheDocument()
  expect(screen.queryByText(/no final report/i)).toBeNull()
})
it('says why a failed worker stopped and what to do', () => {
  renderRow({
    ...session,
    children: [
      ended('a', {
        outcome: 'failed',
        endReason: { reason: 'usage-limit', detail: 'Usage limit reached.' },
        ...worked,
      }),
      worker('b'),
    ],
  })
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  fireEvent.click(screen.getByRole('button', { name: /^Show \d+ ended/ }))
  expect(screen.getByText('Stopped: out of quota')).toBeInTheDocument()
  fireEvent.click(
    screen.getAllByRole('button', { name: /^Show details for/ })[1]!
  )
  expect(screen.getByTestId('failure-reason')).toHaveTextContent(
    /Resume or retry/
  )
})
it('shows no report claim while the report is unknown', () => {
  renderRow({
    ...session,
    children: [
      ended('a', { endedAt: '2026-10-24T00:00:10Z' }),
      worker('b', { startedAt: '2026-10-24T00:00:10Z' }),
    ],
  })
  expect(screen.queryByText(/no final report/i)).toBeNull()
})
it('shows no free-text note on a waiting agent, only the state', () => {
  renderRow({ ...session, stage: 'waiting', note: 'Approve the migration' })
  expect(screen.queryByText(/Approve the migration/)).toBeNull()
  expect(screen.getByRole('status')).toHaveTextContent('Build rows')
  expect(screen.getAllByText('Waiting on you')[0]).toBeInTheDocument()
  expect(screen.queryByTestId('stage-track')).toBeNull()
})
it('replaces the legacy harness · key title with the work itself', () => {
  renderRow({
    ...session,
    title: 'claude-code · APP-1',
    currentTask: null,
    tasks: [
      { id: 'a', title: 'Ship it', status: 'done', position: 1 },
      { id: 'b', title: 'Fix the live card', status: 'pending', position: 2 },
    ],
  })
  expect(screen.getByTestId('agent-title')).toHaveTextContent(
    'Fix the live card'
  )
})

it('hides a reviewer session when review is excluded, always shows orchestrators, and shows the note', () => {
  const orchestratorSession: AgentSession = {
    ...session,
    id: 'orch_1',
    rootId: 'orch_1',
    parentId: null,
    title: 'Orchestrator Task',
    identity: {
      ...session.identity,
      role: 'orchestrator',
    },
  }
  const reviewerSession: AgentSession = {
    ...session,
    id: 'rev_1',
    rootId: 'rev_1',
    parentId: null,
    title: 'Reviewer Task',
    identity: {
      ...session.identity,
      role: 'reviewer',
    },
  }

  const { unmount } = render(
    <AgentsPage
      initialSessions={[orchestratorSession, reviewerSession]}
      generatedAt={START}
      liveViewInclude={['planning']}
    />
  )

  expect(screen.queryByText('Reviewer Task')).toBeNull()
  expect(screen.getByText('Orchestrator Task')).toBeInTheDocument()
  const noteLink = screen.getByRole('link', {
    name: 'Some sessions are hidden by your live view settings.',
  })
  expect(noteLink).toBeInTheDocument()
  expect(noteLink).toHaveAttribute('href', '/settings/personal-agents')
  unmount()

  render(
    <AgentsPage
      initialSessions={[orchestratorSession, reviewerSession]}
      generatedAt={START}
      liveViewInclude={['planning', 'review']}
    />
  )
  expect(screen.getByText('Reviewer Task')).toBeInTheDocument()
  expect(screen.getByText('Orchestrator Task')).toBeInTheDocument()
  expect(
    screen.queryByText('Some sessions are hidden by your live view settings.')
  ).toBeNull()
})
it('keeps the card face short: run duration on top, sync in the footer, details folded', () => {
  const start = Date.parse(session.startedAt) / 1000
  render(
    <AgentSessionRow
      session={{
        ...session,
        lastActivityAt: new Date(
          (start + 3 * 3600 + 1500) * 1000
        ).toISOString(),
        stageHistory: [{ stage: 'planning', at: session.startedAt }],
        runtime: {
          provider: 'claude',
          authority: 'observed',
          accessMode: null,
        },
      }}
      now={start + 3 * 3600 + 1530}
      onSelect={vi.fn()}
    />
  )
  expect(screen.getByTestId('run-duration')).toHaveTextContent('3h 25m')
  const footer = screen.getByTestId('card-footer')
  expect(within(footer).getByTestId('last-sync')).toHaveTextContent(
    'Synced 30s ago'
  )
  expect(within(footer).getByTestId('last-sync').title).toContain('Observed: ')
  expect(screen.queryByText('Observed')).toBeNull()
  expect(screen.queryByText('Planning')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /^Expand/ }))
  expect(screen.getByText('Planning')).toBeInTheDocument()
})
