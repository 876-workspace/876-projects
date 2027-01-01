/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { liveList, liveOrchestrator } from '@/test/live-records'
import { ActiveProjects, AgentsSection } from './home-dashboard'
import { LiveAgentsProvider, LiveAgentsSeed } from './live-agents'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))
vi.mock('@sentry/nextjs', () => ({
  addBreadcrumb: vi.fn(),
  captureMessage: vi.fn(),
  metrics: { count: vi.fn(), distribution: vi.fn() },
}))

const requests: string[] = []
let sessionStatus = 200

const identity = { value: null, source: null }
const session = {
  id: 'a',
  rootId: 'a',
  parentId: null,
  depth: 0,
  projectId: 'project',
  runId: 'run',
  issueKey: 'PROJ-1',
  title: 'Session a',
  summary: 'What is inside the card',
  stage: 'implementing',
  executionStatus: 'running',
  state: 'active',
  outcome: null,
  identity: {
    harness: identity,
    harnessVersion: identity,
    model: identity,
    reasoningEffort: identity,
    role: 'orchestrator',
    typeName: null,
  },
  taskCounts: { done: 0, total: 0 },
  currentTask: null,
  startedAt: new Date().toISOString(),
  lastActivityAt: new Date().toISOString(),
  endedAt: null,
}

beforeEach(() => {
  requests.length = 0
  sessionStatus = 200
  vi.stubGlobal('fetch', async (path: string) => {
    requests.push(path)
    return path.startsWith('/api/agent-sessions')
      ? Response.json({ data: session }, { status: sessionStatus })
      : Response.json({ data: liveList([]) })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function home() {
  const seed = {
    orchestrators: liveList([
      liveOrchestrator('a'),
      liveOrchestrator('b', { run: 'other' }),
    ]),
    generatedAt: Math.floor(Date.now() / 1000),
    status: 'ok' as const,
  }
  render(
    <LiveAgentsProvider>
      <LiveAgentsSeed seed={seed} />
      <AgentsSection canViewDelivery seed={seed} projects={[]} />
      <ActiveProjects seed={seed} projects={[]} />
    </LiveAgentsProvider>
  )
}
const sessionReads = () =>
  requests.filter((path) => path.startsWith('/api/agent-sessions'))
const toggle = () =>
  fireEvent.click(
    screen.getByRole('button', { name: /^(Expand|Collapse) Session a$/ })
  )

it('reads no session tree until a card is opened, then only that one, once', async () => {
  home()
  await waitFor(() =>
    expect(requests).toContain('/api/live/changes?since=lc_1&scope=team')
  )
  expect(sessionReads()).toEqual([])

  toggle()
  expect(screen.getByText('Loading details…')).toBeInTheDocument()
  expect(await screen.findByText('What is inside the card')).toBeInTheDocument()

  toggle()
  toggle()
  expect(sessionReads()).toEqual(['/api/agent-sessions/a'])
})

it('says that the details failed and reads them again on Retry', async () => {
  sessionStatus = 500
  home()
  toggle()
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Agent details could not be loaded.'
  )

  sessionStatus = 200
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

  expect(await screen.findByText('What is inside the card')).toBeInTheDocument()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(sessionReads()).toHaveLength(2)
})
