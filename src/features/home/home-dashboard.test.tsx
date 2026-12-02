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
        recentWork={{ items: [], cancelledBeforeStart: 0 }}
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

  it('lists finished work by outcome and collapses cancelled-before-start workers', () => {
    render(
      <HomeDashboard
        canViewDelivery
        initialSessions={[]}
        initialNow={1000}
        summary={{ mine: 0, open: 0, dueSoon: 0 }}
        issues={[]}
        projects={[]}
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
    expect(screen.queryByText(/failed/)).toBeNull()
  })
})
