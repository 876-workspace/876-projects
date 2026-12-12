import { beforeEach, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
const mocks = vi.hoisted(() => ({
  dashboard: vi.fn(),
  sessions: vi.fn(),
  myWork: vi.fn(),
  metrics: vi.fn(),
  views: vi.fn(),
  homeDashboard: vi.fn(),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: async () => ({ orgId: 'org', userId: 'user' }),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    homeDashboard: { retrieve: mocks.dashboard },
    agentSessions: { list: mocks.sessions },
    myWork: { retrieve: mocks.myWork },
    metrics: { query: mocks.metrics },
    savedViews: { list: mocks.views },
  },
}))
vi.mock('@/features/home/home-dashboard', () => ({
  HomeDashboard: (props: { recentlyCompleted: unknown }) => {
    mocks.homeDashboard(props)
    return <div>Dashboard</div>
  },
}))
import { HomeData } from './home-data.js'
beforeEach(() => {
  vi.clearAllMocks()
  mocks.dashboard.mockResolvedValue({ data: null, error: null })
  mocks.views.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.myWork.mockResolvedValue({ data: null, error: null })
  mocks.metrics.mockResolvedValue({
    data: null,
    error: { code: 'x', message: 'down' },
  })
  mocks.sessions.mockResolvedValue({ data: { sessions: [] }, error: null })
})
it.each([
  [true, true],
  [true, false],
  [false, true],
])(
  'loads session roots only when permitted and enabled (%s, %s)',
  async (canViewDelivery, agentsEnabled) => {
    render(
      await HomeData({
        canViewDelivery,
        agentsEnabled,
        canViewCompleted: true,
        searchParams: Promise.resolve({}),
      })
    )
    if (canViewDelivery && agentsEnabled)
      expect(mocks.sessions).toHaveBeenCalledWith('org', {
        state: 'live',
        limit: 5,
      })
    else expect(mocks.sessions).not.toHaveBeenCalled()
  }
)

it('loads one metric batch per scope, a failure window of today, and fails soft', async () => {
  render(
    await HomeData({
      canViewDelivery: true,
      agentsEnabled: true,
      canViewCompleted: true,
      searchParams: Promise.resolve({}),
    })
  )
  const scopes = mocks.metrics.mock.calls.map(([, query]) => query.scope.type)
  expect(scopes).toEqual(['user', 'organization', 'organization'])
  expect(mocks.metrics.mock.calls[2][1].metrics[0].window).toEqual({
    kind: 'period',
    period: 'today',
  })
})

it('shows the default Home when no dashboard is chosen or the read fails', async () => {
  mocks.views.mockResolvedValue({
    data: null,
    error: { code: 'x', message: 'down' },
  })
  render(
    await HomeData({
      canViewDelivery: true,
      agentsEnabled: true,
      canViewCompleted: true,
      searchParams: Promise.resolve({}),
    })
  )
  expect(mocks.dashboard).toHaveBeenCalled()
})

it('does not pass the completed feed to Home without permission', async () => {
  render(
    await HomeData({
      canViewDelivery: true,
      agentsEnabled: true,
      canViewCompleted: false,
      searchParams: Promise.resolve({}),
    })
  )
  expect(mocks.homeDashboard).toHaveBeenCalledWith(
    expect.objectContaining({ recentlyCompleted: null })
  )
})
