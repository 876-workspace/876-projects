import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireAccess: vi.fn(),
  sessions: vi.fn(),
  usage: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  unstable_rethrow: vi.fn(),
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: mocks.requireAccess,
  requireProjectsContext: async () => ({ orgId: 'org_test', userId: 'user_test' }),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    agentSessions: { list: mocks.sessions },
    projects: { list: async () => ({ data: { data: [] } }) },
    delivery: {
      usage: { summary: mocks.usage },
      fleet: { retrieve: async () => ({ data: null }) },
    },
  },
}))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: async () => ({ labels: {} }),
}))
vi.mock('@/features/delivery/components/runs-grid-model', () => ({
  buildRunsUsageQuery: () => ({}),
  buildRunUsageByRunId: () => ({}),
}))
vi.mock('@/features/delivery/components/runs-workspace', () => ({
  RunsWorkspace: ({ children, initialError }: { children: React.ReactNode; initialError: boolean }) =>
    <div>{initialError ? 'Sessions unavailable' : 'Sessions ready'}{children}</div>,
}))
vi.mock('@/features/delivery/components/lifecycle-health-data', () => ({
  LifecycleHealthData: () => <span>Lifecycle health data</span>,
}))
vi.mock('@/features/reviews/quality-summary-data', () => ({
  QualitySummaryData: () => <span>Quality data</span>,
}))

import RunsPage from './page'

afterEach(cleanup)

describe('Runs section isolation', () => {
  it('still renders diagnostics when the sessions or usage request rejects', async () => {
    mocks.sessions.mockRejectedValue(new Error('private sessions failure'))
    mocks.usage.mockRejectedValue(new Error('usage unavailable'))
    render(await RunsPage())
    expect(mocks.requireAccess).toHaveBeenCalledWith({ module: 'delivery', permission: 'delivery.view' })
    expect(screen.getByText('Sessions unavailable')).toBeVisible()
    expect(screen.getByText('Lifecycle health data')).toBeVisible()
    expect(screen.getByText('Quality data')).toBeVisible()
    expect(screen.queryByText('private sessions failure')).not.toBeInTheDocument()
  })
})
