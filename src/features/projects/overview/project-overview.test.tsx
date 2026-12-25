/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import type { Project, StatusUpdate } from '@876/projects/contracts'
import { decodeViewState, issueViews } from '@876/projects/views'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  patch: vi.fn(),
  postUpdate: vi.fn(),
  publishUpdate: vi.fn(),
  deleteUpdate: vi.fn(),
  drilldown: vi.fn(),
  listComments: vi.fn(),
  refresh: vi.fn(),
  setLabels: vi.fn(),
  labelsList: vi.fn(),
  segments: [] as string[],
  query: '',
}))

vi.mock('./project-client.js', () => ({
  projectOverviewClient: {
    patch: mocks.patch,
    postUpdate: mocks.postUpdate,
    publishUpdate: mocks.publishUpdate,
    deleteUpdate: mocks.deleteUpdate,
    drilldown: mocks.drilldown,
    listComments: mocks.listComments,
    setLabels: mocks.setLabels,
    movePin: vi.fn(),
    removePin: vi.fn(),
    pinLink: vi.fn(),
    pinRecord: vi.fn(),
  },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  usePathname: () => '/projects/prj_1',
  useParams: () => ({ projectId: 'prj_1' }),
  useSelectedLayoutSegments: () => mocks.segments,
  useSearchParams: () => new URLSearchParams(mocks.query),
}))
vi.mock('@/components/ui/components/sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}))
vi.mock('@/lib/client', () => ({ labelsClient: { list: mocks.labelsList } }))
vi.mock('@/components/ui/components/markdown', () => ({
  Markdown: ({ content }: { content: string }) => <div>{content}</div>,
}))

const { ProjectOverview } = await import('./project-overview.js')
const { ProjectHeader } = await import('./project-header.js')

const NOW = 1_800_000_000
const PROJECT = {
  id: 'prj_1',
  key: 'ALP',
  name: 'Alpha',
  description: 'First project',
  status: 'active',
  health: 'on-track',
  priority: 'medium',
  leadUserId: 'u1',
  leadMembershipId: null,
  startDate: null,
  targetDate: null,
  startDatePrecision: 'day',
  targetDatePrecision: 'day',
  revision: 3,
  memberCount: 2,
  customFields: [],
} as unknown as Project

const PROGRESS = {
  object: 'projects.project-progress',
  schemaVersion: 1,
  projectId: 'prj_1',
  generatedAt: NOW,
  work: {
    total: 4,
    completed: 1,
    started: 1,
    notStarted: 2,
    canceled: 0,
    countRatio: 0.25,
    estimate: { total: 0, completed: 0, unestimated: 4, ratio: null },
  },
  runs: { active: 1, completed: 0, failed: 0 },
  verification: {
    verified: 0,
    pending: 0,
    failed: 0,
    checks: { verified: 0, pending: 0, failed: 0, skipped: 0 },
    criteria: { verified: 0, pending: 0, failed: 0 },
  },
  documentation: { current: 0, pending: 0 },
}

const update = (over: Partial<StatusUpdate>): StatusUpdate =>
  ({
    id: 'upd_1',
    health: 'on-track',
    body: 'Shipping on schedule',
    contentFormat: 'markdown',
    source: 'manual',
    actor: null,
    authorUserId: 'u1',
    authorExecutionId: null,
    progress: null,
    publishedAt: NOW - 3600,
    editedAt: null,
    createdAt: NOW - 3600,
    ...over,
  }) as StatusUpdate

function renderOverview(
  props: Partial<React.ComponentProps<typeof ProjectOverview>> = {}
) {
  return render(
    <ProjectOverview
      project={PROJECT}
      canEdit
      memberLabels={{ u1: 'Ada', u2: 'Grace' }}
      teams={[]}
      labels={[]}
      updates={[]}
      drafts={[]}
      pins={[]}
      progress={PROGRESS as never}
      history={null}
      recentActivity={[]}
      activeIssues={[]}
      now={NOW}
      {...props}
    />
  )
}

const renderHeader = () =>
  render(
    <ProjectHeader
      project={PROJECT}
      canEdit
      memberLabels={{ u1: 'Ada', u2: 'Grace' }}
    />
  )

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('inline edit and revision conflicts', () => {
  it('sends expectedRevision with the edit', async () => {
    mocks.patch.mockResolvedValue({
      data: { ...PROJECT, revision: 4 },
      error: null,
    })
    renderHeader()
    fireEvent.click(screen.getByRole('button', { name: 'Edit name' }))
    const input = screen.getByRole('textbox', { name: 'Project name' })
    fireEvent.change(input, { target: { value: 'Alpha 2' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() =>
      expect(mocks.patch).toHaveBeenCalledWith('prj_1', {
        name: 'Alpha 2',
        expectedRevision: 3,
      })
    )
  })

  it('keeps the draft on 409, shows what changed, and retries on the new revision', async () => {
    mocks.patch.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/project-revision-conflict', message: 'stale' },
    })
    const view = renderHeader()
    fireEvent.click(screen.getByRole('button', { name: 'Edit name' }))
    const input = screen.getByRole('textbox', { name: 'Project name' })
    fireEvent.change(input, { target: { value: 'My draft' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    const alert = await screen.findByText(/changed while you were editing/)
    expect(alert).toBeInTheDocument()
    expect(screen.getByText(/your draft/)).toHaveTextContent(
      'Name: your draft My draft, now Alpha'
    )
    expect(screen.getByRole('textbox', { name: 'Project name' })).toHaveValue(
      'My draft'
    )
    expect(mocks.refresh).toHaveBeenCalled()

    // The server refresh delivers the new revision and name.
    view.rerender(
      <ProjectHeader
        project={{ ...PROJECT, name: 'Renamed elsewhere', revision: 5 }}
        canEdit
        memberLabels={{ u1: 'Ada' }}
      />
    )
    expect(screen.getByRole('textbox', { name: 'Project name' })).toHaveValue(
      'My draft'
    )
    mocks.patch.mockResolvedValueOnce({
      data: { ...PROJECT, revision: 6 },
      error: null,
    })
    fireEvent.click(screen.getByRole('button', { name: 'Retry my change' }))
    await waitFor(() =>
      expect(mocks.patch).toHaveBeenLastCalledWith('prj_1', {
        name: 'My draft',
        expectedRevision: 5,
      })
    )
  })
})

describe('permission gating', () => {
  it('renders no edit controls without canEdit', () => {
    renderOverview({
      canEdit: false,
      updates: [update({})],
      drafts: [update({ id: 'd1', source: 'agent-draft', publishedAt: null })],
    })
    expect(screen.queryByRole('button', { name: 'Edit name' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Status' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Change health' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Post update' })).toBeNull()
    expect(screen.queryByText('Publish')).toBeNull()
    expect(screen.queryByText('Agent drafts (1)')).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Complete Project anyway' })
    ).toBeNull()
  })
})

describe('the Customize action', () => {
  it.each([
    ['on the overview', [], '', true],
    ['not while the layout is being edited', [], 'customize=1', false],
    ['not on another tab', ['issues'], '', false],
  ])('is offered %s', async (_, segments, query, expected) => {
    mocks.segments = segments
    mocks.query = query
    window.innerWidth = 1280
    renderHeader()
    const more = screen.queryByRole('button', { name: 'More actions' })
    if (more) {
      await userEvent.setup().click(more)
      await screen.findByRole('menu')
    }
    expect(screen.queryByText('Customize') !== null).toBe(expected)
    mocks.segments = []
    mocks.query = ''
  })
})

function okResult(key: string, value: string, previous: string | null = null) {
  return {
    object: 'metric-result',
    status: 'ok',
    key,
    unit: 'count',
    temporal: 'snapshot',
    window: { kind: 'as-of', asOf: NOW, timezone: 'UTC' },
    comparisonWindow: previous
      ? { kind: 'period', period: 'last-30-days' }
      : null,
    granularity: null,
    groups: [
      { currency: null, value, previous, series: null, breakdown: null },
    ],
    computedAt: NOW,
    dataAsOf: NOW,
  }
}

function metricsOf(values: Record<string, string>) {
  return {
    status: 'ok' as const,
    results: Object.entries(values).map(([key, value]) =>
      okResult(key, value, key === 'issues-completed' ? '5' : null)
    ),
  } as never
}

const ALL_METRICS = {
  'issues-open': '12',
  'issues-in-progress': '4',
  'issues-blocked': '3',
  'issues-overdue': '2',
  'issues-completed': '10',
}

describe('headline grid', () => {
  it('shows each count and links it to the Issues list for the Project', () => {
    renderOverview({ metrics: metricsOf(ALL_METRICS) })
    const grid = screen.getByLabelText('Headline numbers')
    const target = (name: RegExp) => {
      const href = within(grid)
        .getByRole('link', { name })
        .getAttribute('href')!
      const url = new URL(href, 'https://p.test')
      expect(url.pathname).toBe('/projects/prj_1/issues')
      return decodeViewState(url.searchParams, issueViews).state
    }
    const only = (condition: object) => ({
      logic: 'and',
      conditions: [condition],
    })
    expect(target(/^Open: 12/)).toEqual({ view: 'system:active' })
    expect(target(/^In progress: 4/)).toEqual({ view: 'system:started' })
    expect(target(/^Completed in 30 days: 10/)).toEqual({
      view: 'system:completed',
    })
    expect(target(/^Blocked: 3/)).toEqual({
      view: 'system:active',
      filter: only({ field: 'blocked', operator: 'is', value: true }),
    })
    expect(target(/^Overdue: 2/)).toEqual({
      view: 'system:active',
      filter: only({
        field: 'dueDate',
        operator: 'before',
        value: expect.any(String),
      }),
    })
    expect(within(grid).getByText(/\+100% vs/)).toBeInTheDocument()
  })

  it('shows the unavailable state, never 0, when a metric or the batch fails', () => {
    const view = renderOverview({
      metrics: {
        status: 'ok',
        results: [
          okResult('issues-open', '12'),
          {
            object: 'metric-result',
            status: 'unavailable',
            key: 'issues-blocked',
            error: { code: 'metrics/forbidden', message: 'Forbidden' },
          },
        ],
      } as never,
    })
    const grid = screen.getByLabelText('Headline numbers')
    expect(within(grid).getByText("You don't have access")).toBeInTheDocument()
    expect(within(grid).queryByText('0')).toBeNull()
    view.unmount()
    renderOverview({ metrics: { status: 'error', message: 'down' } })
    const failed = screen.getByLabelText('Headline numbers')
    expect(
      within(failed).getAllByText('The numbers could not be loaded')
    ).toHaveLength(5)
    expect(within(failed).queryByText('0')).toBeNull()
  })
})

describe('needs attention', () => {
  it('lists blocked Issues and failed Runs as links', () => {
    renderOverview({
      metrics: metricsOf(ALL_METRICS),
      progress: {
        ...PROGRESS,
        runs: { active: 0, completed: 1, failed: 2 },
      } as never,
    })
    const panel = screen.getByRole('region', { name: 'Needs attention' })
    expect(
      within(panel).getByRole('link', { name: /3 blocked Issues/ })
    ).toBeInTheDocument()
    expect(
      within(panel).getByRole('link', { name: /2 failed Runs/ })
    ).toHaveAttribute('href', '/projects/prj_1/runs')
  })
})

describe('active work', () => {
  const issues = Array.from({ length: 7 }, (_, index) => ({
    id: `i${index}`,
    identifier: `ALP-${index + 1}`,
    title: `Task ${index + 1}`,
    assignee: index === 0 ? 'Ada' : null,
  }))

  it('shows key, title and assignee, capped at 5 with See all', () => {
    renderOverview({ activeIssues: issues })
    const panel = screen.getByRole('region', { name: 'Active work' })
    expect(within(panel).getAllByRole('listitem')).toHaveLength(5)
    expect(within(panel).getByText(/ALP-1 Task 1/)).toBeInTheDocument()
    expect(within(panel).getByText('Ada')).toBeInTheDocument()
    expect(
      within(panel).getByRole('link', { name: 'See all 7' })
    ).toBeInTheDocument()
  })
})

describe('health through the composer', () => {
  it('opens the Update composer preselected and saves nothing until posting', async () => {
    mocks.postUpdate.mockResolvedValue({ data: update({}), error: null })
    renderOverview()
    fireEvent.change(screen.getByRole('combobox', { name: 'Change health' }), {
      target: { value: 'at-risk' },
    })
    expect(mocks.patch).not.toHaveBeenCalled()
    const form = screen.getByRole('form', { name: 'Post an update' })
    expect(within(form).getByRole('radio', { name: 'At risk' })).toBeChecked()
    fireEvent.change(within(form).getByRole('textbox'), {
      target: { value: 'Vendor slipped' },
    })
    fireEvent.click(within(form).getByRole('button', { name: 'Post update' }))
    await waitFor(() =>
      expect(mocks.postUpdate).toHaveBeenCalledWith('prj_1', {
        health: 'at-risk',
        body: 'Vendor slipped',
        contentFormat: 'markdown',
      })
    )
    expect(mocks.patch).not.toHaveBeenCalled()
  })

  it('shows no-signal as "No update yet" and marks stale updates in words', () => {
    const { unmount } = renderOverview({
      project: { ...PROJECT, health: 'no-signal' } as Project,
    })
    expect(screen.getAllByText('No update yet').length).toBeGreaterThan(0)
    unmount()
    renderOverview({
      updates: [
        update({
          publishedAt: NOW - 30 * 86_400,
          createdAt: NOW - 30 * 86_400,
        }),
      ],
    })
    expect(screen.getByText(/Stale: updated 30 days ago/)).toBeInTheDocument()
  })
})

describe('updates, provenance and drafts', () => {
  it('asks for confirmation before deleting an update', async () => {
    mocks.deleteUpdate.mockResolvedValue({ data: {}, error: null })
    renderOverview({ updates: [update({ editedAt: NOW - 10 })] })
    expect(screen.getByText(/Edited/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(mocks.deleteUpdate).not.toHaveBeenCalled()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Delete update' })
    )
    await waitFor(() =>
      expect(mocks.deleteUpdate).toHaveBeenCalledWith('prj_1', 'upd_1')
    )
  })
})

describe('progress', () => {
  it('shows the projected range separately from the planned target and read time', () => {
    const day = 86400
    const today = 20000 * day
    renderOverview({
      now: today + 900,
      project: { ...PROJECT, status: 'active', targetDate: today + 5 * day },
      history: {
        object: 'projects.project-progress-history',
        schemaVersion: 1,
        projectId: 'prj_1',
        basis: 'work-progress',
        generatedAt: today + 300,
        points: Array.from({ length: 30 }, (_, index) => ({
          date: today - (29 - index) * day,
          scope: 20,
          completed: Math.floor(index / 2),
        })),
      },
    })
    expect(screen.getByText(/^Planned target:/)).toBeVisible()
    expect(screen.getByText('Projected finish:')).toBeVisible()
    expect(
      screen.getByText('The projected range is after the planned target.')
    ).toBeVisible()
    expect(screen.getByText(/Last refreshed.*UTC/)).toBeVisible()
  })
  it('shows contract counts and handles empty progress', () => {
    const { unmount } = renderOverview()
    expect(screen.getByRole('meter', { name: 'Completed' })).toHaveAttribute(
      'aria-valuenow',
      '25'
    )
    expect(screen.queryByText(/Project complete/i)).toBeNull()
    unmount()
    renderOverview({
      progress: {
        ...PROGRESS,
        work: {
          ...PROGRESS.work,
          total: 0,
          completed: 0,
          started: 0,
          notStarted: 0,
          countRatio: null,
        },
      } as never,
    })
    expect(screen.queryByRole('meter')).toBeNull()
    expect(screen.getByText('Nothing to measure yet')).toBeInTheDocument()
    expect(screen.queryByText('0%')).toBeNull()
  })

  it('opens a drilldown listing the underlying records', async () => {
    mocks.drilldown.mockResolvedValue({
      data: {
        count: 1,
        hasMore: false,
        items: [
          {
            kind: 'issue',
            id: 'ALP-1',
            label: 'ALP-1 Fix it',
            status: 'done',
            issueId: null,
            runId: null,
          },
        ],
      },
      error: null,
    })
    renderOverview()
    fireEvent.click(screen.getByRole('button', { name: 'Completed' }))
    expect(
      await screen.findByRole('link', { name: 'ALP-1 Fix it' })
    ).toHaveAttribute('href', '/issues/ALP-1')
    expect(mocks.drilldown).toHaveBeenCalledWith('prj_1', 'work', 'completed')
  })
})

describe('tiles', () => {
  it('keeps the other tiles when one fails', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderOverview({ activeIssues: null as never })
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Active work could not be loaded'
    )
    expect(
      screen.getByRole('region', { name: 'Needs attention' })
    ).toBeInTheDocument()
    expect(screen.getByRole('meter', { name: 'Completed' })).toBeInTheDocument()
    vi.restoreAllMocks()
  })
})

describe('resources', () => {
  it('does not offer pin forms to readers', () => {
    renderOverview({ canEdit: false })
    expect(
      screen.queryByRole('button', { name: 'Add resource' })
    ).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Link URL')).not.toBeInTheDocument()
  })
})

describe('readiness', () => {
  it('never completes on its own and confirms "Complete Project anyway"', async () => {
    mocks.patch.mockResolvedValue({
      data: { ...PROJECT, status: 'completed', revision: 4 },
      error: null,
    })
    renderOverview()
    expect(mocks.patch).not.toHaveBeenCalled()
    fireEvent.click(
      screen.getByRole('button', { name: 'Complete Project anyway' })
    )
    expect(mocks.patch).not.toHaveBeenCalled()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Complete Project' })
    )
    await waitFor(() =>
      expect(mocks.patch).toHaveBeenCalledWith('prj_1', {
        status: 'completed',
        expectedRevision: 3,
      })
    )
  })
})

describe('teams, members and label revisions', () => {
  it('sends expectedRevision when saving project labels and displays conflict error', async () => {
    mocks.labelsList.mockResolvedValue({
      data: {
        data: [
          { id: 'lbl_1', name: 'Frontend', color: 'blue' },
          { id: 'lbl_2', name: 'Backend', color: 'green' },
        ],
      },
      error: null,
    })
    mocks.setLabels.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/project-revision-conflict',
        message: 'Expected revision 3 but the current revision is 4.',
      },
    })

    renderOverview()

    fireEvent.click(screen.getByRole('button', { name: 'Edit labels' }))
    const checkbox = await screen.findByRole('checkbox', { name: 'Frontend' })
    fireEvent.click(checkbox)

    fireEvent.click(screen.getByRole('button', { name: 'Save labels' }))

    await waitFor(() => {
      expect(mocks.setLabels).toHaveBeenCalledWith('prj_1', ['lbl_1'], 3)
    })

    expect(
      await screen.findByText(
        'Expected revision 3 but the current revision is 4.'
      )
    ).toBeInTheDocument()
  })
})
