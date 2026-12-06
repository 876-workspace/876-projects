import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import type { MetricResult } from '@876/projects/metrics'
import type { MyWork, MyWorkIssue } from '@876/projects/contracts'
import type { MyWorkResult } from '@/types/issues'
import type { HeadlineMetrics } from '@/features/projects/headline-metrics'
import { HomeDashboard, type HomeHeadlineMetrics } from './home-dashboard.js'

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
  organizationToday: set(ok('executions-failed', '1')),
}
const none = { items: [], totalCount: 0, hasMore: false }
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
      modules: { issues: true, calendar: true },
      sectionErrors: {},
      ...overrides,
    },
    error: null,
  }
}
function issue(id: string): MyWorkIssue {
  return {
    object: 'projects.my-work-issue',
    id,
    projectId: 'p',
    projectKey: 'APL',
    identifier: id.toUpperCase(),
    title: `Title ${id}`,
    status: 'Doing',
    statusCategory: 'started',
    priority: 'none',
    dueDate: null,
    plannedStartDate: null,
    plannedFinishDate: null,
    updatedAt: 1,
  }
}
const base = {
  canViewDelivery: true,
  initialSessions: [],
  initialNow: 1000,
  metrics,
  myWork: work(),
  projects: [],
  recentWork: { items: [], cancelledBeforeStart: 0 },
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
  it('refreshes the headline when the agent snapshot succeeds', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue({
          ok: true,
          status: 200,
          json: async () => ({ data: { sessions: [] } }),
        })
    )
    render(<HomeDashboard {...base} />)
    await live.fetchSnapshot!({ signal: new AbortController().signal })
    expect(live.refresh).toHaveBeenCalledOnce()
    vi.unstubAllGlobals()
  })
  it('links to Agents and renders empty sections', () => {
    render(<HomeDashboard {...base} />)
    expect(screen.getByRole('heading', { name: 'Agents' })).toBeTruthy()
    expect(screen.getByText('No agents running.')).toBeTruthy()
    expect(
      screen
        .getAllByRole('link', { name: 'See all' })
        .map((link) => link.getAttribute('href'))
    ).toContain('/agents')
  })

  it('lists finished work by outcome and collapses cancelled-before-start workers', () => {
    render(
      <HomeDashboard
        {...base}
        recentWork={{
          cancelledBeforeStart: 5,
          items: [
            {
              executionId: 'agex_1',
              reportId: 'rpt_1',
              issueIdentifier: 'CORE-11',
              projectKey: 'CORE',
              title: 'Document Core contracts',
              outcome: 'killed',
              outcomeDetail: 'memory',
              worker: 'codex-cli · gpt-6-sol',
              ownReport: true,
              summary: '',
              changedPaths: ['packages/account/a.ts'],
              changedPathCount: 1,
              finishedAt: 900,
            },
          ],
        }}
      />
    )
    expect(screen.getByText('CORE-11 · Document Core contracts')).toBeTruthy()
    expect(screen.getByText('killed for memory')).toBeTruthy()
    expect(screen.getByText(/1 changed path$/)).toBeTruthy()
    expect(screen.getByText('5 cancelled before start')).toBeTruthy()
    expect(screen.queryByText('failed')).toBeNull()
  })

  it('shows headline values from the metrics', () => {
    render(<HomeDashboard {...base} />)
    const tile = (name: string) => screen.getByRole('region', { name })
    expect(tile('My open work')).toHaveTextContent('7')
    expect(tile('My open work')).toHaveTextContent('3 in progress')
    expect(tile('Needs attention')).toHaveTextContent('3')
    expect(tile('Needs attention')).toHaveTextContent('1 blocked, 2 overdue')
    expect(tile('Due this week')).toHaveTextContent('4')
    expect(tile('Active agents')).toHaveTextContent('5')
    expect(tile('Active agents')).toHaveTextContent(
      '5 running · 2 queued · 1 failed today'
    )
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
    expect(
      screen.getByRole('region', { name: 'My open work' })
    ).toHaveTextContent('Metrics could not be loaded')
    expect(
      screen.getByRole('region', { name: 'Needs attention' })
    ).toHaveTextContent('Metrics could not be loaded')
  })

  it('lists assigned work then agent work and links the header to My Work', () => {
    const assigned = [issue('a-1'), issue('a-2')]
    render(
      <HomeDashboard
        {...base}
        myWork={work({
          assigned: { items: assigned, totalCount: 2, hasMore: false },
          agentWork: {
            items: [
              {
                ...issue('g-1'),
                execution: { id: 'x', status: 'running', startedAt: null },
              },
            ],
            totalCount: 1,
            hasMore: false,
          },
        })}
      />
    )
    expect(screen.getByText('Title a-1')).toBeTruthy()
    expect(screen.getByText('Title g-1')).toBeTruthy()
    expect(
      screen
        .getAllByRole('link', { name: 'See all' })
        .map((link) => link.getAttribute('href'))
    ).toContain('/my-work')
  })

  it('points to My Work when only agents have work', () => {
    render(
      <HomeDashboard
        {...base}
        myWork={work({
          created: { items: [issue('c-1')], totalCount: 1, hasMore: false },
        })}
      />
    )
    expect(
      screen.getByText(
        "Nothing assigned to you. Your agents' work is on My Work."
      )
    ).toBeTruthy()
  })

  it('says plainly when nothing is assigned', () => {
    render(<HomeDashboard {...base} />)
    expect(screen.getByText('Nothing assigned to you.')).toBeTruthy()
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
    expect(screen.getByRole('alert')).toHaveTextContent('Boom')
  })
})
