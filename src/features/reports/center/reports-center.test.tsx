import { fireEvent, render, screen, within } from '@testing-library/react'
import { projectsReportRegistry } from '@876/projects/reports'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  definitions: vi.fn(),
  actor: vi.fn(),
  savedViews: vi.fn(),
}))

vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: mocks.actor,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    reports: { definitions: mocks.definitions },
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
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

const { ReportsCenterData } = await import('./reports-center-data')

const access = {
  permissions: ['issues.view', 'projects.view'],
  modules: ['reports', 'issues', 'projects', 'time-tracking'],
}

async function renderCenter() {
  render(
    await ReportsCenterData({
      orgId: 'org_1',
      userId: 'usr_1',
      access: access as never,
    })
  )
}

const definition = (key: string) => projectsReportRegistry.get(key)!

beforeEach(() => {
  vi.clearAllMocks()
  mocks.actor.mockResolvedValue('mem_1')
  mocks.savedViews.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.definitions.mockResolvedValue({
    data: {
      object: 'list',
      data: [
        definition('issue-summary'),
        definition('project-health'),
        definition('time-summary'),
        definition('execution-summary'),
      ],
    },
    error: null,
  })
})

describe('Reports Center', () => {
  it('groups the available reports by category', async () => {
    await renderCenter()

    const work = screen.getByRole('region', { name: 'Work' })
    expect(work).toHaveTextContent('Issue summary')
    expect(work).toHaveTextContent(definition('issue-summary').description)
    expect(
      screen.getByRole('region', { name: 'Projects and Goals' })
    ).toHaveTextContent('Project health')
    expect(
      screen.getByRole('region', { name: 'Time and budget' })
    ).toHaveTextContent('Time summary')
    expect(screen.getByRole('link', { name: /Issue summary/ })).toHaveAttribute(
      'href',
      '/reports/issue-summary'
    )
    expect(screen.queryByRole('region', { name: 'Pinned' })).toBeNull()
  })

  it('hides reports the caller cannot run or the service did not list', async () => {
    await renderCenter()

    // Listed by the service, but the caller has no delivery module.
    expect(screen.queryByText('Agent session summary')).toBeNull()
    expect(screen.queryByRole('region', { name: 'AI delivery' })).toBeNull()
    // Not listed by the service.
    expect(screen.queryByText('Issue details')).toBeNull()
  })

  it('filters by search and says when nothing matches', async () => {
    await renderCenter()
    const search = screen.getByRole('searchbox', { name: 'Search reports' })

    fireEvent.change(search, { target: { value: 'billable' } })
    expect(screen.getByText('Time summary')).toBeInTheDocument()
    expect(screen.queryByText('Issue summary')).toBeNull()

    fireEvent.change(search, { target: { value: 'zzz' } })
    expect(screen.getByText('No reports match “zzz”')).toBeInTheDocument()
  })

  it('lists pins in order and saved reports with their query link', async () => {
    const row = (id: string, extra: object) => ({
      id,
      subjectType: 'report',
      name: id,
      description: null,
      filters: { key: 'issue-summary', scope: { type: 'organization' } },
      display: { view: 'chart', pinned: false },
      visibility: 'personal',
      ownerUserId: 'usr_1',
      ...extra,
    })
    mocks.savedViews.mockResolvedValue({
      data: {
        data: [
          row('pin_time', {
            filters: { key: 'time-summary' },
            display: {
              view: 'table',
              pinned: true,
              pinOf: { type: 'report' },
            },
          }),
          row('My backlog', { display: { view: 'chart', pinned: true } }),
          row('Team numbers', {
            ownerUserId: 'usr_2',
            visibility: 'shared',
          }),
        ],
      },
      error: null,
    })
    await renderCenter()

    const names = (region: string) =>
      within(screen.getByRole('region', { name: region }))
        .getAllByRole('link')
        .map((link) => link.querySelector('span')?.textContent)
    expect(names('Pinned')).toEqual(['Time summary', 'My backlog'])
    expect(names('Saved')).toEqual(['My backlog', 'Team numbers'])
    const saved = screen.getByRole('region', { name: 'Saved' })
    expect(
      within(saved).getByRole('link', { name: /Team numbers/ })
    ).toHaveAttribute('href', '/reports/issue-summary?saved=Team+numbers')
  })

  it('shows the failure with a retry', async () => {
    mocks.definitions.mockResolvedValue({
      data: null,
      error: { code: 'projects/failed', message: 'Service is down.' },
    })
    await renderCenter()

    expect(screen.getByRole('alert')).toHaveTextContent('Service is down.')
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument()
  })
})
