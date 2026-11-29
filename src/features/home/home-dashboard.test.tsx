import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'
import { HomeDashboard } from './home-dashboard.js'
vi.mock('@/features/agents/polling/use-live-snapshot', () => ({
  useLiveSnapshot: (data: unknown) => ({
    data,
    now: 1000,
    failed: false,
    authRequired: false,
  }),
}))
describe('Home dashboard', () => {
  it('links to Agents and renders empty sections', () => {
    render(
      <HomeDashboard
        canViewDelivery
        initialSessions={[]}
        initialNow={1000}
        summary={{ mine: 0, open: 0, dueSoon: 0 }}
        issues={[]}
        projects={[]}
        reports={[]}
      />
    )
    expect(screen.getByRole('heading', { name: 'Agents' })).toBeTruthy()
    expect(screen.getByText('No agents running.')).toBeTruthy()
    expect(
      screen
        .getAllByRole('link', { name: 'See all' })
        .map((link) => link.getAttribute('href'))
    ).toContain('/agents')
  })
})
