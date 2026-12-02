import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ budgetVariance: vi.fn(), actor: vi.fn() }))

vi.mock('@/lib/teams/actor', () => ({
  resolveTeamActorMembershipId: mocks.actor,
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: { reports: { budgetVariance: mocks.budgetVariance } },
}))

const { BudgetVarianceData } = await import('./budget-variance-data.js')

const PERIOD = { from: 1788220800, to: 1790812800 }

const REPORT = {
  object: 'projects.budget-variance-report' as const,
  period: PERIOD,
  data: [
    {
      projectId: 'prj_1',
      name: 'Apollo',
      currency: 'USD',
      budgetMinor: '100000',
      actualCostMinor: '125000',
      varianceMinor: '-25000',
      budgetMinutes: 600,
      actualMinutes: 750,
    },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.budgetVariance.mockResolvedValue({ data: REPORT, error: null })
  mocks.actor.mockResolvedValue('mem_1')
})

describe('BudgetVarianceData', () => {
  it('reads the variance over the period the page asked for', async () => {
    render(
      await BudgetVarianceData({
        orgId: 'org_1',
        userId: 'usr_1',
        period: PERIOD,
      })
    )

    expect(mocks.budgetVariance).toHaveBeenCalledWith('org_1', {
      from: PERIOD.from,
      to: PERIOD.to,
      actorMembershipId: 'mem_1',
    })
  })

  it('renders KPI summary, ranked cost by project, and variance table as money', async () => {
    render(
      await BudgetVarianceData({
        orgId: 'org_1',
        userId: 'usr_1',
        period: PERIOD,
      })
    )

    const summary = screen.getByRole('region', {
      name: 'Budget variance summary',
    })
    expect(within(summary).getByText('-US$250.00')).toBeInTheDocument()

    const table = screen.getByRole('table', {
      name: 'Budget variance by project',
    })
    expect(within(table).getByText('-US$250.00')).toBeInTheDocument()
  })

  it('banners a report it could not read and keeps the page mounted', async () => {
    mocks.budgetVariance.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/tenant-not-found',
        message: 'That organization does not exist.',
      },
    })

    render(
      await BudgetVarianceData({
        orgId: 'org_1',
        userId: 'usr_1',
        period: PERIOD,
      })
    )

    expect(
      screen.getByText('The budget variance report could not be loaded')
    ).toBeInTheDocument()
    expect(screen.queryByText('-US$250.00')).not.toBeInTheDocument()
  })
})
