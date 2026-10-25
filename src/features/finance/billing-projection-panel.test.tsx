import '@testing-library/jest-dom/vitest'
import type {
  BillingProject,
  BillingProjectProfitability,
} from '@876/projects/shared/billing/types/index'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { BillingProjectionPanel } from './billing-projection-panel.js'

function project(): BillingProject {
  return {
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
    requiresCustomerApproval: false,
    createdAt: 1704067200,
    updatedAt: 1704067200,
  }
}

function profitability(): BillingProjectProfitability {
  return {
    object: 'billing-project-profitability',
    projectId: 'bpr_1',
    currency: 'USD',
    revenueMinor: '120000',
    labourCostMinor: '80000',
    unbilledWipMinor: '10000',
    grossProfitMinor: '40000',
  }
}

const HREFS = { invoiceHref: '/invoices/new?project=bpr_1', booksHref: '/books/bpr_1' }

describe('BillingProjectionPanel', () => {
  it('reads money from the Billing projection, not Projects drafts', () => {
    render(
      <BillingProjectionPanel
        project={project()}
        profitability={profitability()}
        {...HREFS}
      />
    )

    expect(screen.getByText('Billing projection')).toBeInTheDocument()
    expect(screen.getByText('Website rebuild')).toBeInTheDocument()
    expect(screen.getByText('USD 1200.00')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /create draft/i })
    ).toBeNull()
  })

  it('links out to Invoice and Books instead of creating drafts', () => {
    render(
      <BillingProjectionPanel
        project={project()}
        profitability={null}
        {...HREFS}
      />
    )

    expect(
      screen.getByRole('link', { name: /create invoice in invoice/i })
    ).toHaveAttribute('href', '/invoices/new?project=bpr_1')
    expect(
      screen.getByRole('link', { name: /open in books/i })
    ).toHaveAttribute('href', '/books/bpr_1')
  })

  it('explains an unlinked project without money', () => {
    render(<BillingProjectionPanel project={null} {...HREFS} />)

    expect(screen.getByText(/no billing project is linked/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /open invoice/i })).toBeInTheDocument()
  })

  it('keeps hour budgets out of the money panel', () => {
    render(
      <BillingProjectionPanel
        project={project()}
        profitability={profitability()}
        {...HREFS}
      />
    )

    expect(screen.getByText(/hour budgets stay in projects/i)).toBeInTheDocument()
  })
})
