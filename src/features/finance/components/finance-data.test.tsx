import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  requireContext: vi.fn(),
  getSession: vi.fn(),
  resolveAccess: vi.fn(),
  listBillingProjects: vi.fn(),
  profitability: vi.fn(),
  createBillingClient: vi.fn(),
  capabilities: vi.fn(),
  listBudgets: vi.fn(),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: mocks.requireContext,
}))
vi.mock('@/lib/auth/session', () => ({
  getAuthSession: mocks.getSession,
}))
vi.mock('@/lib/auth/access-context', () => ({
  resolveAccessContext: mocks.resolveAccess,
  canAccess: () => true,
}))
vi.mock('@/lib/clients/billing', () => ({
  createBillingSessionClient: mocks.createBillingClient,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { budgets: { list: mocks.listBudgets } },
}))

const { FinanceData } = await import('./finance-data.js')

const BILLING_PROJECT = {
  object: 'billing-project',
  id: 'bpr_1',
  customerId: 'cus_1',
  name: 'Website rebuild',
  description: null,
  status: 'active',
  billingBasis: 'hourly',
  rateSource: 'project',
  currency: 'USD',
  fixedFeeMinor: null,
  hoursPerDayMinutes: 480,
  projectsProjectId: 'prj_1',
  budgetMinutes: null,
  budgetAmountMinor: null,
  startDate: null,
  endDate: null,
  createdAt: 1704067200,
  updatedAt: 1704067200,
}

const PROFITABILITY = {
  object: 'billing-project-profitability',
  projectId: 'bpr_1',
  currency: 'USD',
  revenueMinor: '120000',
  labourCostMinor: '80000',
  unbilledWipMinor: '10000',
  grossProfitMinor: '40000',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('NEXT_PUBLIC_BILLING_URL', 'https://billing.example.test')
  mocks.capabilities.mockResolvedValue({
    data: {
      projections: true,
      externalBilling: true,
      projectInvoiceDrafts: false,
    },
    error: null,
  })
  mocks.requireContext.mockResolvedValue({ orgId: 'org_1', userId: 'usr_1' })
  mocks.getSession.mockResolvedValue({
    user: { id: 'usr_1' },
    accessToken: 'tok_1',
  })
  mocks.resolveAccess.mockResolvedValue({ status: 'ok', context: {} })
  mocks.listBillingProjects.mockResolvedValue({
    data: { data: [BILLING_PROJECT] },
    error: null,
  })
  mocks.profitability.mockResolvedValue({ data: PROFITABILITY, error: null })
  mocks.createBillingClient.mockReturnValue({
    capabilities: mocks.capabilities,
    projects: {
      list: mocks.listBillingProjects,
      profitability: mocks.profitability,
    },
  })
  mocks.listBudgets.mockResolvedValue({
    data: { data: [] },
    error: null,
  })
})
afterEach(() => vi.unstubAllEnvs())

describe('FinanceData', () => {
  const period = { from: 1704067200, to: 1704671999 }

  it('reads money from the Billing projection linked by projectsProjectId', async () => {
    render(await FinanceData({ projectId: 'prj_1', period }))

    expect(mocks.listBillingProjects).toHaveBeenCalled()
    expect(mocks.profitability).toHaveBeenCalledWith('bpr_1')
    expect(screen.getByText('Billing projection')).toBeInTheDocument()
    expect(screen.getByText('USD 1200.00')).toBeInTheDocument()
  })

  it('hands invoicing to Invoice/Books instead of creating drafts', async () => {
    render(await FinanceData({ projectId: 'prj_1', period }))

    expect(
      screen.getByRole('button', { name: 'Create invoice in Invoice' })
    ).toBeInTheDocument()
    expect(
      screen.getAllByRole('link', { name: 'Open in Books' }).length
    ).toBeGreaterThan(0)
  })

  it('keeps hour budgets in Projects beside the projection', async () => {
    render(await FinanceData({ projectId: 'prj_1', period }))

    expect(mocks.listBudgets).toHaveBeenCalledWith('org_1', 'prj_1')
  })

  it('offers local drafts without querying projections or showing external actions', async () => {
    mocks.capabilities.mockResolvedValue({
      data: {
        projections: false,
        externalBilling: false,
        projectInvoiceDrafts: true,
      },
      error: null,
    })
    render(await FinanceData({ projectId: 'prj_1', period }))
    expect(mocks.listBillingProjects).not.toHaveBeenCalled()
    expect(
      screen.getByRole('button', { name: 'Create invoice draft' })
    ).toBeEnabled()
    expect(screen.queryByRole('link', { name: 'Open in Books' })).toBeNull()
    expect(
      screen.getByText(/billing projections are unavailable/i)
    ).toBeInTheDocument()
  })

  it('explains an unlinked project without money', async () => {
    mocks.listBillingProjects.mockResolvedValue({
      data: { data: [] },
      error: null,
    })

    render(await FinanceData({ projectId: 'prj_1', period }))

    expect(
      screen.getByText(/no billing project is linked/i)
    ).toBeInTheDocument()
    expect(mocks.profitability).not.toHaveBeenCalled()
  })
})
