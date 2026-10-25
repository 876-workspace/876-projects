import { beforeEach, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
const mocks = vi.hoisted(() => ({ dashboard: vi.fn(), sessions: vi.fn() }))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: async () => ({ orgId: 'org', userId: 'user' }),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    homeDashboard: { retrieve: mocks.dashboard },
    agentSessions: { list: mocks.sessions },
  },
}))
vi.mock('@/features/home/home-dashboard', () => ({
  HomeDashboard: () => <div>Dashboard</div>,
}))
import { HomeData } from './home-data.js'
beforeEach(() => {
  vi.clearAllMocks()
  mocks.dashboard.mockResolvedValue({ data: null, error: null })
  mocks.sessions.mockResolvedValue({ data: { sessions: [] }, error: null })
})
it.each([
  [true, true],
  [true, false],
  [false, true],
])(
  'loads session roots only when permitted and enabled (%s, %s)',
  async (canViewDelivery, agentsEnabled) => {
    render(await HomeData({ canViewDelivery, agentsEnabled }))
    if (canViewDelivery && agentsEnabled)
      expect(mocks.sessions).toHaveBeenCalledWith('org', {
        state: 'live',
        limit: 5,
      })
    else expect(mocks.sessions).not.toHaveBeenCalled()
  }
)
