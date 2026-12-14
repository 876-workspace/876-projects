/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  defaultViewRef: undefined as string | undefined,
  listTeams: vi.fn(),
}))

vi.mock('@/lib/personalization/view-preference-store', () => ({
  readPersonalViews: async () => ({
    data: {
      views: {
        'teams.status': { defaultViewRef: mocks.defaultViewRef ?? null, favoriteViewRefs: [] },
      },
      revision: 1,
    },
    error: null,
  }),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/settings/teams',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppPermission: vi.fn().mockResolvedValue({ permissions: [] }),
  requireProjectsContext: vi
    .fn()
    .mockResolvedValue({ orgId: 'org_1', userId: 'user_1' }),
}))

vi.mock('@/lib/auth/access-context', () => ({
  canAccess: () => false,
}))

vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: vi.fn().mockResolvedValue('mem_1'),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    teams: {
      list: mocks.listTeams,
    },
  },
}))

vi.mock('./_components/team-create-form.js', () => ({
  TeamCreateForm: () => <div>Create team</div>,
}))

import TeamsSettingsPage from './page.js'

const TEAMS = [
  {
    id: 'team_1',
    name: 'Platform',
    key: 'PLAT',
    slug: 'platform',
    status: 'active',
  },
  {
    id: 'team_2',
    name: 'Legacy',
    key: 'LEG',
    slug: 'legacy',
    status: 'retired',
  },
]

beforeEach(() => {
  mocks.defaultViewRef = undefined
  mocks.listTeams.mockReset()
  mocks.listTeams.mockResolvedValue({ data: { data: TEAMS }, error: null })
})

afterEach(cleanup)

describe('TeamsSettingsPage status views', () => {
  it('defaults to Active teams and excludes retired teams from the query and list', async () => {
    render(await TeamsSettingsPage({ searchParams: Promise.resolve({}) }))

    expect(mocks.listTeams).toHaveBeenCalledWith(
      'org_1',
      {},
      { actorMembershipId: 'mem_1' }
    )
    expect(screen.getByRole('heading', { name: 'Active teams' })).toBeVisible()
    expect(screen.getByText('Platform')).toBeInTheDocument()
    expect(screen.queryByText('Legacy')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Change teams view' }))
    expect(
      screen.getByRole('menuitem', { name: 'Retired teams' })
    ).toHaveAttribute('href', '/settings/teams?status=retired')
    expect(screen.getByRole('menuitem', { name: 'All teams' })).toHaveAttribute(
      'href',
      '/settings/teams?status=all'
    )
  })

  it('lets an explicit URL status override default and saved preference', async () => {
    mocks.defaultViewRef = 'system:retired'
    const view = render(
      await TeamsSettingsPage({ searchParams: Promise.resolve({}) })
    )
    expect(mocks.listTeams).toHaveBeenLastCalledWith(
      'org_1',
      { includeRetired: true },
      { actorMembershipId: 'mem_1' }
    )
    expect(screen.getByRole('heading', { name: 'Retired teams' })).toBeVisible()
    expect(screen.queryByText('Platform')).toBeNull()
    expect(screen.getByText('Legacy')).toBeInTheDocument()

    view.rerender(
      await TeamsSettingsPage({
        searchParams: Promise.resolve({ status: 'all' }),
      })
    )
    expect(screen.getByRole('heading', { name: 'All teams' })).toBeVisible()
    expect(screen.getByText('Platform')).toBeInTheDocument()
    expect(screen.getByText('Legacy')).toBeInTheDocument()
  })
})
