import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import type { MetricResult } from '@876/projects/metrics'
import type { AgentSession, MyWork, MyWorkIssue } from '@876/projects/contracts'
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
  recentWork: { items: [] },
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
      vi.fn().mockResolvedValue({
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

  it('renders compact completed rows with two-line title, icon meta labels, and no changed paths', () => {
    const { container } = render(
      <HomeDashboard
        {...base}
        recentWork={{
          items: [
            {
              executionId: 'agex_1',
              reportId: 'rpt_1',
              issueIdentifier: 'CORE-11',
              issueSummary: 'Documents Core package contracts for callers.',
              projectKey: 'CORE',
              title: 'Document Core contracts',
              harness: { key: 'codex-cli', name: 'Codex' },
              model: { key: 'gpt-6-sol', name: 'GPT-6 Sol' },
              person: {
                userId: 'user_1',
                name: 'Ada Lovelace',
                avatar: null,
              },
              ownReport: true,
              changedPaths: ['packages/account/a.ts'],
              changedPathCount: 1,
              finishedAt: 900,
            },
            {
              executionId: 'agex_gemini',
              reportId: 'rpt_2',
              issueIdentifier: 'CORE-13',
              issueSummary: 'Verifies model logos across Gemini entries.',
              projectKey: 'CORE',
              title: 'Verify Gemini branding',
              harness: { key: 'antigravity', name: 'Antigravity' },
              model: { key: 'gemini-4-neon', name: 'Gemini 4 Neon' },
              person: null,
              ownReport: true,
              changedPaths: [],
              changedPathCount: 0,
              finishedAt: 875,
            },
            {
              executionId: 'agex_harness_only',
              reportId: 'rpt_3',
              issueIdentifier: 'CORE-14',
              issueSummary: null,
              projectKey: 'CORE',
              title: 'Fall back to harness icon when model is missing',
              harness: { key: 'antigravity', name: 'Antigravity' },
              model: null,
              person: null,
              ownReport: true,
              changedPaths: [],
              changedPathCount: 0,
              finishedAt: 860,
            },
            {
              executionId: 'agex_2',
              reportId: null,
              issueIdentifier: 'CORE-12',
              issueSummary: null,
              projectKey: 'CORE',
              title: 'Omit missing metadata',
              harness: null,
              model: null,
              person: null,
              ownReport: false,
              changedPaths: [],
              changedPathCount: 0,
              finishedAt: 850,
            },
            {
              executionId: 'agex_5',
              reportId: 'rpt_5',
              issueIdentifier: 'CORE-15',
              issueSummary: null,
              projectKey: 'CORE',
              title: 'Fifth completed item',
              harness: null,
              model: null,
              person: null,
              ownReport: true,
              changedPaths: [],
              changedPathCount: 0,
              finishedAt: 840,
            },
            {
              executionId: 'agex_6',
              reportId: 'rpt_6',
              issueIdentifier: 'CORE-16',
              issueSummary: null,
              projectKey: 'CORE',
              title: 'Sixth item exceeds the five-row cap',
              harness: null,
              model: null,
              person: null,
              ownReport: true,
              changedPaths: [],
              changedPathCount: 0,
              finishedAt: 830,
            },
          ],
        }}
      />
    )
    const section = screen
      .getByRole('heading', { name: 'Recently completed' })
      .closest('section')!
    expect(section.querySelectorAll('li')).toHaveLength(5)
    expect(screen.queryByText('Sixth item exceeds the five-row cap')).toBeNull()

    const titleEl = screen.getByText('Document Core contracts')
    expect(titleEl).toBeTruthy()
    expect(titleEl.className).toContain('line-clamp-2')
    expect(titleEl.className).not.toContain('truncate')
    expect(screen.queryByText('CORE-11 · Document Core contracts')).toBeNull()
    expect(screen.getByText('CORE-11')).toBeTruthy()
    expect(titleEl.closest('a')).toHaveAttribute('href', '/reports/runs/rpt_1')

    const summaryEl = screen.getByText(
      'Documents Core package contracts for callers.'
    )
    expect(summaryEl).toBeTruthy()
    expect(summaryEl.className).toContain('line-clamp-1')
    expect(summaryEl.className).not.toContain('line-clamp-2')
    expect(
      screen.getByText('Verifies model logos across Gemini entries.')
    ).toBeTruthy()

    const nullSummaryRow = screen
      .getByText('Omit missing metadata')
      .closest('li')!
    expect(nullSummaryRow.querySelector('.line-clamp-1')).toBeNull()
    expect(nullSummaryRow.querySelector('a')).toHaveAttribute(
      'href',
      '/agents?session=agex_2'
    )

    const firstRow = screen.getByText('Document Core contracts').closest('li')!
    const gptLink = screen.getByRole('link', { name: 'GPT-6 Sol' })
    expect(gptLink).toHaveAttribute('href', '/runs/ai-catalog/models/gpt-6-sol')
    const gptSlot = firstRow.querySelector('[data-slot="model-name"]')!
    expect(gptSlot.querySelector('img')).toHaveAttribute(
      'src',
      '/providers/openai.svg'
    )
    const codexIcon = screen.getByRole('img', { name: 'Codex' })
    expect(codexIcon).toHaveAttribute('title', 'Codex')
    expect(codexIcon.querySelector('img')).toHaveAttribute(
      'src',
      '/harnesses/codex-cli.svg'
    )
    expect(screen.getByText('1 file')).toBeTruthy()

    const geminiRow = screen.getByText('Verify Gemini branding').closest('li')!
    const geminiLink = screen.getByRole('link', { name: 'Gemini 4 Neon' })
    expect(geminiLink).toHaveAttribute(
      'href',
      '/runs/ai-catalog/models/gemini-4-neon'
    )
    const geminiSlot = geminiRow.querySelector('[data-slot="model-name"]')!
    expect(geminiSlot.querySelector('img')).toHaveAttribute(
      'src',
      '/models/gemini.svg'
    )
    expect(geminiRow.querySelector('[aria-label="Antigravity"]')).not.toBeNull()

    const harnessOnlyRow = screen
      .getByText('Fall back to harness icon when model is missing')
      .closest('li')!
    expect(harnessOnlyRow.querySelector('[aria-label="Antigravity"]')).toBeNull()
    expect(harnessOnlyRow).not.toHaveTextContent('Antigravity')

    const personAvatar = screen.getByRole('img', { name: 'Ada Lovelace' })
    expect(personAvatar).toHaveAttribute('title', 'Ada Lovelace')
    expect(screen.getByText('AL')).toBeTruthy()
    expect(screen.queryByText('Ada Lovelace')).toBeNull()
    const dots = [...firstRow.querySelectorAll('span[aria-hidden="true"]')].filter(
      (el) => el.textContent === '·'
    )
    expect(dots).toHaveLength(1)

    expect(screen.queryByText('packages/account/a.ts')).toBeNull()
    expect(screen.getByText('Omit missing metadata')).toBeTruthy()
    expect(screen.queryByText('Unknown worker')).toBeNull()
    expect(screen.queryByText('completed')).toBeNull()
    expect(screen.queryByText(/cancelled before start/i)).toBeNull()
    expect(container.querySelector('[data-slot="badge"]')).toBeNull()
  })

  it('shows the Issue summary clamped to one line and hides the line when null', () => {
    render(
      <HomeDashboard
        {...base}
        recentWork={{
          items: [
            {
              executionId: 'agex_with_summary',
              reportId: 'rpt_with_summary',
              issueIdentifier: 'PROJ-700',
              issueSummary:
                'Recently completed shows the Issue summary instead of the run report summary.',
              projectKey: 'PROJ',
              title: 'Show Issue summary in Recently completed',
              harness: null,
              model: null,
              person: null,
              ownReport: true,
              changedPaths: [],
              changedPathCount: 0,
              finishedAt: 950,
            },
            {
              executionId: 'agex_without_summary',
              reportId: 'rpt_without_summary',
              issueIdentifier: 'PROJ-701',
              issueSummary: null,
              projectKey: 'PROJ',
              title: 'Detect fleet AI plans',
              harness: null,
              model: null,
              person: null,
              ownReport: true,
              changedPaths: [],
              changedPathCount: 0,
              finishedAt: 900,
            },
          ],
        }}
      />
    )
    const summaryLine = screen.getByText(
      'Recently completed shows the Issue summary instead of the run report summary.'
    )
    expect(summaryLine).toBeTruthy()
    expect(summaryLine.className).toContain('line-clamp-1')
    expect(summaryLine.className).not.toContain('line-clamp-2')

    const emptyRow = screen.getByText('Detect fleet AI plans').closest('li')!
    expect(emptyRow.querySelector('.line-clamp-1')).toBeNull()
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
    expect(tile('Active agents')).toHaveTextContent('5 running · 2 queued')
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

  it('shows the existing empty state when the user belongs to no projects', () => {
    render(<HomeDashboard {...base} projects={[]} />)
    expect(screen.getByText('No active projects')).toBeTruthy()
    expect(
      screen.getByText('Projects you can access will appear here.')
    ).toBeTruthy()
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
