import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { projectsReportRegistry } from '@876/projects/reports'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { reportResult } from '@/test/report-results'

const mocks = vi.hoisted(() => ({
  run: vi.fn(),
  definitions: vi.fn(),
  projects: vi.fn(),
  goals: vi.fn(),
  teams: vi.fn(),
  metrics: vi.fn(),
  actor: vi.fn(),
  savedViews: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: mocks.actor,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    reports: { run: mocks.run, definitions: mocks.definitions },
    projects: { list: mocks.projects },
    goals: { listAll: mocks.goals },
    teams: { list: mocks.teams },
    metrics: { query: mocks.metrics },
    savedViews: { list: mocks.savedViews },
  },
}))
vi.mock('@/lib/auth/access-context', () => ({
  canAccess: (access: { permissions: string[] }, permission: string) =>
    access.permissions.includes(permission),
  canAccessModule: (access: { modules: string[] }, module: string) =>
    access.modules.includes(module),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mocks.push,
    replace: vi.fn(),
    refresh: mocks.refresh,
  }),
}))

const { ReportViewerData } = await import('./report-viewer-data')
const { ReportViewerSkeleton } = await import('./report-viewer-skeleton')

const definition = projectsReportRegistry.get('issue-details')!
const access = {
  permissions: ['issues.view'],
  modules: ['reports', 'issues'],
}

const result = reportResult(
  [
    {
      id: 'iss_1',
      identifier: 'PROJ-1',
      title: 'First Issue',
      project: 'prj_1',
      'project-name': 'Alpha',
      estimate: 3,
    },
  ],
  {
    columns: definition.columns,
    totals: [{ currency: null, cells: { estimate: 3 } }],
  }
)

async function renderViewer(
  searchParams: Record<string, string> = {},
  allowed: unknown = access
) {
  return render(
    await ReportViewerData({
      orgId: 'org_1',
      userId: 'usr_1',
      access: allowed as never,
      definition,
      searchParams,
    })
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.actor.mockResolvedValue('mem_1')
  mocks.savedViews.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.definitions.mockResolvedValue({
    data: { object: 'list', data: [definition] },
    error: null,
  })
  mocks.projects.mockResolvedValue({
    data: { data: [{ id: 'prj_1', name: 'Alpha' }] },
    error: null,
  })
  mocks.goals.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.teams.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.run.mockResolvedValue({ data: result, error: null })
  mocks.metrics.mockResolvedValue({
    data: { object: 'list', data: [] },
    error: null,
  })
})

const URL_STATE = {
  scope: 'project',
  scopeId: 'prj_1',
  period: 'last-7-days',
  columns: 'identifier,title,estimate',
  sort: 'title:asc',
  filters: JSON.stringify({ field: 'priority', op: 'eq', value: 'high' }),
}

describe('Report viewer', () => {
  it('builds the run request from the URL', async () => {
    await renderViewer(URL_STATE)

    expect(mocks.run).toHaveBeenCalledWith(
      'org_1',
      {
        key: 'issue-details',
        scope: { type: 'project', id: 'prj_1' },
        period: { key: 'last-7-days' },
        sort: [{ field: 'title', direction: 'asc' }],
        filters: { field: 'priority', op: 'eq', value: 'high' },
        limit: 500,
      },
      { actorMembershipId: 'mem_1' }
    )
  })

  it('renders the chosen columns, totals and drill-down links', async () => {
    await renderViewer(URL_STATE)

    const table = screen.getByRole('table')
    expect(within(table).getByRole('link', { name: 'PROJ-1' })).toHaveAttribute(
      'href',
      '/issues/PROJ-1'
    )
    expect(within(table).queryByText('Alpha')).toBeNull()
    const footer = table.querySelector('tfoot')!
    expect(footer).toHaveTextContent('Total')
    expect(footer).toHaveTextContent('3')
  })

  it('exports with the same query', async () => {
    await renderViewer(URL_STATE)

    const href = screen
      .getByRole('link', { name: 'Export CSV' })
      .getAttribute('href')!
    const url = new URL(href, 'http://localhost')
    expect(url.pathname).toBe('/api/reports/export')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      key: 'issue-details',
      ...URL_STATE,
    })
  })

  it('keeps a column choice in the URL', async () => {
    await renderViewer()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Columns' }))
    const popover = await screen.findByRole('dialog', { hidden: true })
    const boxes = within(popover).getAllByRole('checkbox', { hidden: true })
    await user.click(
      boxes.find((box) => box.getAttribute('aria-label') === 'Title')!
    )

    const href = mocks.push.mock.calls[0]![0] as string
    const columns = new URL(href, 'http://localhost').searchParams.get(
      'columns'
    )!
    expect(columns.split(',')).toContain('identifier')
    expect(columns.split(',')).not.toContain('title')
  })

  it('runs the previous period when comparing', async () => {
    mocks.run.mockResolvedValue({
      data: {
        ...result,
        context: {
          ...result.context,
          period: { key: 'last-7-days', from: 700_000, to: 1_304_800 },
        },
        report: { ...result.report, generatedAt: 2_000_000 },
      },
      error: null,
    })
    await renderViewer({ period: 'last-7-days', compare: 'previous' })

    expect(mocks.run).toHaveBeenCalledTimes(2)
    expect(mocks.run.mock.calls[1]![1].period).toMatchObject({
      key: 'custom',
      to: 700_000,
    })
    expect(screen.getByText('Previous 3')).toBeInTheDocument()
  })

  it('says when no records match', async () => {
    mocks.run.mockResolvedValue({
      data: reportResult([], { columns: definition.columns }),
      error: null,
    })
    await renderViewer()

    expect(
      screen.getByText('No Issues match these filters')
    ).toBeInTheDocument()
  })

  it('shows an error with a retry', async () => {
    mocks.run.mockResolvedValue({
      data: null,
      error: { code: 'projects/failed', message: 'Service is down.' },
    })
    await renderViewer()

    expect(screen.getByRole('alert')).toHaveTextContent('Service is down.')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('says why a report is unavailable and does not run it', async () => {
    await renderViewer({}, { permissions: [], modules: access.modules })

    expect(screen.getByRole('status')).toHaveTextContent('issues.view')
    expect(mocks.run).not.toHaveBeenCalled()
  })

  it("refuses another person's user scope", async () => {
    await renderViewer({ scope: 'user', scopeId: 'usr_2' })

    expect(screen.getByRole('status')).toHaveTextContent('another person')
    expect(mocks.run).not.toHaveBeenCalled()
  })

  it('offers a reset for a link that is not a valid query', async () => {
    await renderViewer({ columns: 'nope' })

    expect(
      screen.getByRole('link', { name: 'Reset the report' })
    ).toHaveAttribute('href', '/reports/issue-details')
  })

  it('shows a loading skeleton', () => {
    render(<ReportViewerSkeleton />)

    expect(
      screen.getByRole('status', { name: 'Loading report' })
    ).toBeInTheDocument()
  })
})

describe('a saved report', () => {
  const row = {
    id: 'view_1',
    subjectType: 'report',
    name: 'Open work',
    description: null,
    filters: {
      key: 'issue-details',
      scope: { type: 'organization' },
      period: { key: 'last-30-days' },
    },
    display: { view: 'table', pinned: false },
    visibility: 'personal',
    ownerUserId: 'usr_1',
  }
  const open = { period: 'last-30-days', saved: 'view_1' }

  beforeEach(() => {
    mocks.savedViews.mockResolvedValue({ data: { data: [row] }, error: null })
  })

  it('reruns its query against current data each time it opens', async () => {
    const first = await renderViewer(open)
    expect(screen.getByText('First Issue')).toBeInTheDocument()
    first.unmount()

    mocks.run.mockResolvedValue({
      data: reportResult(
        [{ id: 'iss_2', identifier: 'PROJ-2', title: 'Newer Issue' }],
        { columns: definition.columns }
      ),
      error: null,
    })
    await renderViewer(open)

    expect(screen.getByText('Newer Issue')).toBeInTheDocument()
    expect(screen.queryByText('First Issue')).toBeNull()
    const queries = mocks.run.mock.calls.map((call) => call[1])
    expect(queries).toHaveLength(2)
    // The relative period is sent, never the dates or rows of an earlier run.
    expect(queries[1]).toMatchObject({
      key: 'issue-details',
      period: { key: 'last-30-days' },
    })
    expect(queries[1]).not.toHaveProperty('saved')
  })

  it('names itself and offers its owner Update and Save as new', async () => {
    await renderViewer(open)

    expect(
      screen.getByRole('heading', { name: 'Open work' })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Update' })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Save as new' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Pin Open work' })
    ).toHaveAttribute('aria-pressed', 'false')
  })

  it('offers only a copy of someone else’s report', async () => {
    mocks.savedViews.mockResolvedValue({
      data: {
        data: [{ ...row, ownerUserId: 'usr_2', visibility: 'shared' }],
      },
      error: null,
    })
    await renderViewer(open)

    expect(screen.queryByRole('button', { name: 'Update' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Save as new' })
    ).toBeInTheDocument()
  })

  it('saves the query on screen under a name', async () => {
    const send = vi.fn(async () =>
      Response.json({ data: { id: 'view_2' }, error: null }, { status: 201 })
    )
    vi.stubGlobal('fetch', send)
    await renderViewer({ period: 'last-30-days' })

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Name'), {
      target: { value: 'Recent work' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save report' }))

    await vi.waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith(
        '/reports/issue-details?period=last-30-days&saved=view_2',
        { scroll: false }
      )
    )
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/reports/saved')
    expect(JSON.parse(String(init.body))).toEqual({
      name: 'Recent work',
      description: null,
      visibility: 'personal',
      view: 'table',
      spec: {
        key: 'issue-details',
        scope: { type: 'organization' },
        period: { key: 'last-30-days' },
      },
    })
    vi.unstubAllGlobals()
  })

  it('says which saved choices were left out', async () => {
    mocks.savedViews.mockResolvedValue({
      data: { data: [{ ...row, invalidParts: ['column "salary"'] }] },
      error: null,
    })
    await renderViewer(open)

    expect(screen.getByText('column "salary"')).toBeInTheDocument()
  })
})
