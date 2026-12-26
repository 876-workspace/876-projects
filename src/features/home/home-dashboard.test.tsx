import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import type { MetricResult } from '@876/projects/metrics'
import type {
  AgentSession,
  HomeDashboardProjectSummary,
  MyWork,
} from '@876/projects/contracts'
import type { MyWorkResult } from '@/types/issues'
import type { HeadlineMetrics } from '@/features/projects/headline-metrics'
import {
  ActiveProjects,
  AgentsSection,
  HomeHeadline,
  HomeRecentlyCompleted,
  MyWorkSection,
  type HomeHeadlineMetrics,
} from './home-dashboard.js'
import {
  LiveAgentsProvider,
  LiveAgentsSeed,
  type AgentsSeed,
} from './live-agents.js'

function ok(key: string, value: string): MetricResult {
  return {
    object: 'metric-result',
    status: 'ok',
    key,
    unit: 'count',
    temporal: 'snapshot',
    window: { kind: 'as-of', asOf: 1000, timezone: 'UTC' },
    comparisonWindow: null,
    granularity: null,
    groups: [
      { currency: null, value, previous: null, series: null, breakdown: null },
    ],
    computedAt: 1000,
    dataAsOf: 1000,
  }
}
function set(...results: MetricResult[]): HeadlineMetrics {
  return {
    byKey: Object.fromEntries(results.map((r) => [r.key, r])),
    error: null,
  }
}
const metrics: HomeHeadlineMetrics = {
  user: set(
    ok('issues-open', '7'),
    ok('issues-in-progress', '3'),
    ok('issues-blocked', '1'),
    ok('issues-overdue', '2'),
    ok('issues-due-soon', '4')
  ),
  organization: set(
    ok('executions-running', '5'),
    ok('workers-confirmed-running', '3'),
    ok('executions-queued', '2')
  ),
}
const none = { items: [], totalCount: 0, hasMore: false }
const allEmpty: MyWork['sectionStates'] = {
  assigned: 'empty',
  teamIssues: 'empty',
  assignedGoals: 'empty',
  created: 'empty',
  agentWork: 'empty',
  upcomingEvents: 'empty',
  dueReminders: 'empty',
  needsYou: 'empty',
  inProgress: 'empty',
  delegated: 'empty',
  due: 'empty',
  agenda: 'empty',
  completedToday: 'empty',
}
function work(overrides: Partial<MyWork> = {}): MyWorkResult {
  return {
    data: {
      object: 'my-work',
      userId: 'u',
      assigned: none,
      created: none,
      agentWork: none,
      upcomingEvents: [],
      dueReminders: [],
      scope: 'user',
      needsYou: { count: 0 },
      inProgress: none,
      delegated: none,
      due: none,
      agenda: none,
      completedToday: none,
      sectionStates: allEmpty,
      modules: { issues: true, calendar: true },
      sectionErrors: {},
      ...overrides,
    },
    error: null,
  }
}
const base = {
  initialSessions: [] as AgentSession[],
  initialStatus: 'ok' as 'ok' | 'error',
  metrics,
  myWork: work(),
  projects: [] as HomeDashboardProjectSummary[],
  recentlyCompleted: {
    scope: 'everyone' as const,
    scopes: [],
    windowSeconds: 86400 as const,
    counts: { issues: 0, goals: 0, releases: 0, agents: 0, people: 0 },
    rows: [],
  },
}

/** The default Home's sections, wired the way the tiles wire them. */
function HomeDashboard(props: typeof base) {
  const seed: AgentsSeed = {
    sessions: props.initialSessions,
    generatedAt: 1000,
    status: props.initialStatus,
  }
  return (
    <LiveAgentsProvider>
      <LiveAgentsSeed seed={seed} />
      <HomeHeadline metrics={props.metrics} />
      <AgentsSection canViewDelivery seed={seed} projects={props.projects} />
      <MyWorkSection myWork={props.myWork} />
      <ActiveProjects seed={seed} projects={props.projects} />
      <HomeRecentlyCompleted initial={props.recentlyCompleted} seed={seed} />
    </LiveAgentsProvider>
  )
}
const live = vi.hoisted(() => ({
  refresh: vi.fn(),
  fetchSnapshot: null as
    null | ((request: { signal: AbortSignal }) => Promise<unknown>),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: live.refresh }),
}))
vi.mock('@/features/agents/polling/use-live-snapshot', () => ({
  useLiveSnapshot: (
    data: unknown,
    _now: unknown,
    _status: unknown,
    _enabled: unknown,
    fetchSnapshot: typeof live.fetchSnapshot
  ) => {
    live.fetchSnapshot = fetchSnapshot
    return {
      data,
      now: 1000,
      failed: false,
      authRequired: false,
    }
  },
}))
describe('Home dashboard', () => {
  // Regression: PROJ-1381, Home loaded itself again every minute
  it('does not reload Home when the agent card gets a good answer', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ data: { sessions: [] } }),
      })
    )
    render(<HomeDashboard {...base} />)
    await expect(
      live.fetchSnapshot!({ signal: new AbortController().signal })
    ).resolves.toMatchObject({ kind: 'ok' })
    expect(live.refresh).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('links the Recently completed card to closed issues, not run reports', () => {
    render(<HomeDashboard {...base} />)
    expect(
      screen.getByText('Nothing completed in the last 24 hours')
    ).toBeTruthy()
    expect(screen.getByText('Nothing completed yet')).toBeTruthy()
    expect(
      screen
        .getByRole('link', { name: 'View completed activity' })
        .getAttribute('href')
    ).toBe('/issues?view=system%3Acompleted')
  })

  it('shows an unavailable metric as unavailable, not zero', () => {
    render(
      <HomeDashboard
        {...base}
        metrics={{
          ...metrics,
          user: { byKey: {}, error: 'Metrics could not be loaded' },
        }}
      />
    )
    for (const name of ['My open work', 'Needs attention', 'Due this week']) {
      const tile = screen.getByRole('region', { name })
      expect(tile).toHaveTextContent('Unavailable')
      expect(tile).not.toHaveTextContent('Metrics could not be loaded')
      expect(tile).not.toHaveTextContent(/\b0\b/)
    }
  })

  it('keeps outage detail off the page and shows one quiet state per region', () => {
    const outage =
      '876 Projects API at https://876-projects-api.eight76.workers.dev is unavailable (500). Check the hosting/database, or point eight76 at another server with `eight76 login --url <url>`.'
    const failed = (key: string): MetricResult => ({
      object: 'metric-result',
      status: 'unavailable',
      key,
      error: { code: 'metrics/failed', message: outage },
    })
    const { container } = render(
      <HomeDashboard
        {...base}
        initialStatus="error"
        metrics={{
          user: set(
            ok('issues-open', '97'),
            ok('issues-in-progress', '94'),
            ok('issues-blocked', '0'),
            failed('issues-overdue'),
            failed('issues-due-soon')
          ),
          organization: { byKey: {}, error: outage },
        }}
        myWork={
          {
            data: null,
            error: { code: 'projects/api-unavailable', message: outage },
          } as unknown as MyWorkResult
        }
      />
    )
    const text = container.textContent ?? ''
    expect(text).not.toMatch(/https?:\/\//)
    expect(text).not.toMatch(/eight76/i)
    expect(text).not.toContain('(500)')
    expect(screen.queryByRole('alert')).toBeNull()
    const due = screen.getByRole('region', { name: 'Due this week' })
    expect(due).toHaveTextContent('Unavailable')
    expect(due).not.toHaveTextContent(/\b0\b/)
    expect(
      screen.getByRole('region', { name: 'Active agents' })
    ).toHaveTextContent('Unavailable')
    expect(screen.getByText('My work is unavailable.')).toBeTruthy()
  })

  it('never says nothing is assigned when the section failed', () => {
    render(
      <HomeDashboard
        {...base}
        myWork={work({
          sectionErrors: { assigned: { code: 'x', message: 'Boom' } },
        })}
      />
    )
    expect(screen.queryByText(/Nothing assigned/)).toBeNull()
    expect(screen.getByText('Assigned work is unavailable.')).toBeTruthy()
    expect(screen.queryByText('Boom')).toBeNull()
  })

  it('orders member projects by active runs then recent updates, caps at five, and hides non-member projects with active runs', () => {
    const projectSummary = (id: string, name: string, updatedAt: number) => ({
      id,
      key: id.toUpperCase(),
      name,
      status: 'active' as const,
      targetDate: null,
      updatedAt,
    })
    const emptyIdentityField = { value: null, source: null } as const
    const liveSession = (
      id: string,
      projectId: string,
      runId: string
    ): AgentSession => ({
      id,
      rootId: id,
      parentId: null,
      depth: 0,
      projectId,
      issueId: 'iss_1',
      issueKey: 'PROJ-1',
      runId,
      goalId: null,
      title: `Run ${runId}`,
      stage: 'implementing',
      executionStatus: 'running',
      state: 'active',
      outcome: null,
      summary: null,
      note: null,
      identity: {
        harness: { value: 'codex-cli', source: 'observed' },
        harnessVersion: emptyIdentityField,
        model: { value: 'gpt-6-sol', source: 'reported' },
        reasoningEffort: emptyIdentityField,
        role: 'implementer',
        typeName: null,
      },
      taskCounts: { total: 0, done: 0 },
      currentTask: null,
      tasks: [],
      startedAt: new Date(900 * 1000).toISOString(),
      lastActivityAt: new Date(990 * 1000).toISOString(),
      endedAt: null,
    })

    render(
      <HomeDashboard
        {...base}
        projects={[
          projectSummary('p1', 'Alpha', 100),
          projectSummary('p2', 'Beta', 200),
          projectSummary('p3', 'Gamma', 300),
          projectSummary('p4', 'Delta', 400),
          projectSummary('p5', 'Epsilon', 500),
          projectSummary('p6', 'Zeta', 600),
        ]}
        initialSessions={[
          liveSession('s1', 'p_non_member', 'r1'),
          liveSession('s2', 'p_non_member', 'r2'),
          liveSession('s3', 'p_non_member', 'r3'),
          liveSession('s4', 'p1', 'r4'),
          liveSession('s5', 'p1', 'r5'),
          liveSession('s6', 'p3', 'r6'),
        ]}
      />
    )

    const projectsSection = screen
      .getByRole('heading', { name: 'Projects' })
      .closest('section')!
    const projectLinks = Array.from(projectsSection.querySelectorAll('li a'))
    expect(projectLinks).toHaveLength(5)
    expect(projectLinks.map((link) => link.getAttribute('href'))).toEqual([
      '/projects/p1',
      '/projects/p3',
      '/projects/p6',
      '/projects/p5',
      '/projects/p4',
    ])
    expect(projectsSection).not.toHaveTextContent('p_non_member')
    expect(projectsSection).not.toHaveTextContent('Beta')
  })
})
