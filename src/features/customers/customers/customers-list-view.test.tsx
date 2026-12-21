/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CustomerSummaryDto } from '@876/projects/customers'

vi.mock('next/navigation', () => ({
  usePathname: () => '/x/customers',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

import { CustomersListView } from './customers-list-view.js'

afterEach(cleanup)

const CUSTOMER = {
  id: 'cust_1',
  name: 'Acme Holdings',
  organizationName: 'Acme Corp',
  email: 'ops@acme.test',
  customerType: 'BUSINESS',
  customerKind: 'ENTERPRISE',
  status: 'ACTIVE',
  primaryContact: {
    id: 'cnt_1',
    firstName: 'Grace',
    lastName: 'Hopper',
    email: 'grace@acme.test',
  },
  projectLinkCount: 2,
  engagementCount: 3,
  activeEngagementCount: 1,
} as unknown as CustomerSummaryDto

describe('CustomersListView', () => {
  it('renders desktop columns and phone roles with customer links', () => {
    const { container } = render(<CustomersListView customers={[CUSTOMER]} />)

    const table = screen.getByRole('table')
    expect(
      within(table).getByRole('link', { name: 'Acme Holdings' })
    ).toHaveAttribute('href', '/x/customers/cust_1')
    expect(within(table).getByText('ACTIVE')).toBeInTheDocument()

    const phoneRow = container.querySelector(
      '[data-slot="data-table-rows"] li.ds-mrow'
    )!
    expect(
      within(phoneRow.querySelector('.ds-mrow-lead') as HTMLElement).getByRole(
        'link',
        { name: 'Acme Holdings' }
      )
    ).toHaveAttribute('href', '/x/customers/cust_1')
    expect(phoneRow.querySelector('.ds-mrow-trailing')).toHaveTextContent(
      'ACTIVE'
    )
    expect(phoneRow.querySelector('.ds-mrow-meta')).toHaveTextContent(
      'BUSINESS · ENTERPRISE'
    )
  })

  it('renders the empty state when there are no customers', () => {
    render(<CustomersListView customers={[]} />)
    expect(screen.getByTestId('customers-empty')).toHaveTextContent(
      'No customers found.'
    )
  })
})
