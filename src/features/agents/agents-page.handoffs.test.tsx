import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type {
  AgentSession,
  OutsidePullRequest,
  WorkHandoff,
} from '@876/projects/contracts'
import { AgentsPage } from './agents-page'
import { handoff, NOW } from './handoffs/handoff-fixture'
import { toPresenceExecution } from './presence/adapter'

const field = { value: null, source: null }
const at = new Date((NOW - 5) * 1000).toISOString()
const session = (id: string, userId: string): AgentSession => ({
  id,
  rootId: id,
  parentId: null,
  depth: 0,
  userId,
  projectId: 'prj_1',
  issueId: 'issue',
  issueKey: 'APP-1',
  runId: `run_${id}`,
  goalId: null,
  title: `Session ${id}`,
  stage: 'implementing',
  executionStatus: 'running',
  state: 'active',
  outcome: null,
  summary: null,
  note: null,
  identity: {
    harness: { value: 'claude', source: 'observed' },
    harnessVersion: field,
    model: { value: 'model-1', source: 'reported' },
    reasoningEffort: field,
    role: 'orchestrator',
    typeName: null,
  },
  runtime: null,
  taskCounts: { done: 0, total: 0 },
  currentTask: null,
  startedAt: at,
  lastActivityAt: at,
  endedAt: null,
})

type Answer = { status: number; body?: unknown }
let answers: { sessions: Answer; handoffs: Answer }
const urls: string[] = []

beforeEach(() => {
  urls.length = 0
  vi.setSystemTime(NOW * 1000)
  answers = { sessions: { status: 200 }, handoffs: { status: 200 } }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      urls.push(input)
      const answer = input.startsWith('/api/work-handoffs')
        ? answers.handoffs
        : answers.sessions
      return {
        ok: answer.status === 200,
        status: answer.status,
        json: async () => answer.body,
      }
    })
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function show(
  sessions: AgentSession[],
  handoffs: WorkHandoff[] | null,
  { error = false, canManage = false } = {}
) {
  answers.sessions.body = { data: { sessions } }
  answers.handoffs.body = { data: { handoffs: handoffs ?? [] } }
  return render(
    <AgentsPage
      initialSessions={sessions}
      generatedAt={NOW}
      viewer={{ id: 'user_me' }}
      initialHandoffs={handoffs ? { handoffs, error, canManage } : undefined}
    />
  )
}
const group = () => screen.queryByTestId('handoff-group')

it('puts the group below my sessions and above those of others', () => {
  show([session('a', 'user_other'), session('b', 'user_me')], [handoff()])
  const order = [
    screen.getByRole('region', { name: 'Agents of Me' }),
    group()!,
    screen.getByRole('region', { name: 'Agents of Teammate' }),
  ]
  expect(
    within(order[1]!).getByRole('heading', { name: 'Working outside 876' })
  ).toBeInTheDocument()
  for (const [index, element] of order.slice(1).entries())
    expect(
      order[index]!.compareDocumentPosition(element) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
})

it('does not say that no agents are running beside a handoff', () => {
  show([], [handoff()])
  expect(group()).toHaveTextContent('Claude Duet · Example plan')
  expect(screen.queryByText('No agents running.')).toBeNull()
})

it('keeps the sessions when handoffs fail to load, with its own message', async () => {
  answers.handoffs.status = 503
  show([session('b', 'user_me')], [], { error: true })
  expect(within(group()!).getByRole('alert')).toHaveTextContent(
    'Work outside 876 could not be refreshed'
  )
  expect(screen.getByText('Session b')).toBeInTheDocument()
  expect(screen.queryByText('Agents could not be refreshed')).toBeNull()
})

it('keeps the handoffs when the sessions fail to load', async () => {
  answers.sessions.status = 503
  show([], [handoff()])
  expect(
    await screen.findByText('Agents could not be refreshed')
  ).toBeInTheDocument()
  expect(group()).toHaveTextContent('Example plan')
  expect(within(group()!).queryByRole('alert')).toBeNull()
})

it('applies the project filter to both lists and the harness filter to the handoff', async () => {
  show(
    [],
    [
      handoff({ id: 'one', title: 'First plan' }),
      handoff({
        id: 'two',
        title: 'Second plan',
        harness: 'codex-cloud',
        harnessName: 'Codex cloud',
        projectId: 'prj_2',
      }),
    ]
  )
  await userEvent.setup().click(screen.getByRole('button', { name: /^Filter/ }))
  fireEvent.change(await screen.findByLabelText('Harness'), {
    target: { value: 'codex-cloud' },
  })
  expect(screen.queryByText(/First plan/)).toBeNull()
  expect(screen.getAllByText(/Second plan/).length).toBeGreaterThan(0)
  fireEvent.change(screen.getByLabelText('Harness'), { target: { value: '' } })
  fireEvent.change(screen.getByLabelText('Project'), {
    target: { value: 'prj_1' },
  })
  expect(screen.getAllByText(/First plan/).length).toBeGreaterThan(0)
  expect(screen.queryByText(/Second plan/)).toBeNull()
  await waitFor(() =>
    expect(urls).toContain('/api/work-handoffs?projectId=prj_1')
  )
  expect(
    urls.some((url) => /agent-sessions\?.*projectId=prj_1/.test(url))
  ).toBe(true)
})

it('keeps a handoff with no recorded creator under Mine', async () => {
  show(
    [],
    [
      handoff({ id: 'unknown', title: 'Unrecorded plan' }),
      handoff({
        id: 'other',
        title: 'Teammate plan',
        createdByUserId: 'user_other',
      }),
    ]
  )
  expect(group()).toHaveTextContent('Teammate plan')
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Display' }))
  await user.click(await screen.findByRole('button', { name: 'Mine' }))
  expect(group()).toHaveTextContent('Unrecorded plan')
  expect(screen.queryByText(/Teammate plan/)).toBeNull()
})

it('shows the menu only to people who can manage delivery', () => {
  show([], [handoff()])
  expect(screen.queryByRole('button', { name: /^Actions/ })).toBeNull()
  cleanup()
  show([], [handoff()], { canManage: true })
  expect(
    screen.getByRole('button', { name: 'Actions for Example plan' })
  ).toBeInTheDocument()
})

it('asks for no handoffs on a page that does not show them', async () => {
  show([session('b', 'user_me')], null)
  await waitFor(() => expect(urls.length).toBeGreaterThan(0))
  expect(group()).toBeNull()
  expect(urls.some((url) => url.includes('work-handoffs'))).toBe(false)
})

it("never shows a cloud agent's own session as live", () => {
  const cloud = {
    ...session('cloud', 'user_me'),
    runtime: { provider: 'handoff' },
  } as AgentSession
  expect(toPresenceExecution(session('local', 'user_me'), NOW).live).toBe(true)
  expect(toPresenceExecution(cloud, NOW).live).toBe(false)
  const { harnessName } = toPresenceExecution(
    {
      ...cloud,
      identity: {
        ...cloud.identity,
        harness: { value: 'claude-duet', source: 'reported' },
      },
    },
    NOW
  )
  expect(harnessName).toBe('Claude Duet')
})

const outsidePull = (
  extra: Partial<OutsidePullRequest> = {}
): OutsidePullRequest => ({
  object: 'projects.outside-pull-request',
  title: 'Fix search',
  url: 'https://github.com/example/repository/pull/453',
  repository: 'example/repository',
  number: 453,
  agent: 'grok-bot',
  agentName: 'Grok Bot',
  model: null,
  agentSource: 'mark',
  issueKeys: ['APP-9'],
  draft: false,
  checksState: 'PASSING',
  reviewState: 'NONE',
  openedAt: NOW - 600,
  lastActivityAt: NOW - 120,
  handoffId: null,
  handoffPosition: null,
  ...extra,
})

function showOutside(
  pullRequests: OutsidePullRequest[],
  handoffs: WorkHandoff[] = []
) {
  answers.sessions.body = { data: { sessions: [] } }
  return render(
    <AgentsPage
      initialSessions={[]}
      generatedAt={NOW}
      viewer={{ id: 'user_me' }}
      initialHandoffs={{ handoffs, error: false, canManage: false }}
      initialOutside={{ pullRequests, error: false, canIdentify: false }}
    />
  )
}

it('lists an outside pull request with its agent, Issue, need and time', () => {
  showOutside([outsidePull()])
  const row = screen.getByTestId('outside-pull-request')
  expect(row).toHaveTextContent('Grok Bot · Fix search')
  expect(row).toHaveTextContent('Needs review')
  expect(row).toHaveTextContent('2 min ago')
  expect(within(row).getByRole('link', { name: 'APP-9' })).toHaveAttribute(
    'href',
    '/issues/APP-9'
  )
  expect(screen.queryByText('No agents running.')).toBeNull()
})

it.each([
  [{ draft: true, checksState: 'FAILING' as const }, 'Draft'],
  [{ checksState: 'FAILING' as const }, 'Checks failing'],
])('says what comes first: %o', (extra, text) => {
  showOutside([outsidePull(extra)])
  const row = screen.getByTestId('outside-pull-request')
  expect(row).toHaveTextContent(text)
  expect(row).not.toHaveTextContent('Needs review')
})

it('shows a pull request of an open handoff on that handoff only', async () => {
  const held = handoff()
  const position = held.items[0]!.position
  showOutside(
    [outsidePull({ handoffId: held.id, handoffPosition: position })],
    [{ ...held, items: [{ ...held.items[0]!, pullRequestUrl: null }] }]
  )
  expect(screen.queryByTestId('outside-pull-request')).toBeNull()
  await userEvent.click(
    screen.getByRole('button', { name: /Claude Duet · Example plan/ })
  )
  expect(
    screen.getByRole('link', { name: 'Pull request #453' })
  ).toBeInTheDocument()
})
