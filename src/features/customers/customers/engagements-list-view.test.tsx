/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EngagementDto } from '@876/projects/customers'

vi.mock('next/navigation', () => ({
  usePathname: () => '/x/customers/engagements',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

import { EngagementsListView } from './engagements-list-view.js'

afterEach(cleanup)

const ENGAGEMENT = {
  id: 'eng_1',
  key: 'ENG-12',
  name: 'Platform Migration',
  billingCustomerId: 'cust_1',
  customer: { id: 'cust_1', name: 'Acme Holdings' },
  type: 'retainer',
  status: 'active',
  targetEndAt: 1_760_000_000,
  warrantyEndsAt: null,
  projects: [{ id: 'prj_1' }],
} as unknown as EngagementDto

describe('EngagementsListView', () => {
  it('renders desktop columns and phone roles with engagement links', () => {
    const { container } = render(
      <EngagementsListView
        engagements={[ENGAGEMENT]}
        customers={[]}
        projects={[]}
        defaultOwnerUserId="usr_1"
        onCreateEngagement={vi.fn()}
      />
    )

    const table = screen.getByRole('table')
    expect(
      within(table).getByRole('link', { name: 'ENG-12 — Platform Migration' })
    ).toHaveAttribute('href', '/x/customers/engagements/eng_1')

    const phoneRow = container.querySelector(
      '[data-slot="data-table-rows"] li.ds-mrow'
    )!
    expect(
      within(phoneRow.querySelector('.ds-mrow-lead') as HTMLElement).getByRole(
        'link',
        { name: 'ENG-12 — Platform Migration' }
      )
    ).toHaveAttribute('href', '/x/customers/engagements/eng_1')
    expect(phoneRow.querySelector('.ds-mrow-trailing')).toHaveTextContent(
      /Active/i
    )
    expect(phoneRow.querySelector('.ds-mrow-meta')).toHaveTextContent(
      'Acme Holdings'
    )
  })

  it('renders the empty state when there are no engagements', () => {
    render(
      <EngagementsListView
        engagements={[]}
        customers={[]}
        projects={[]}
        defaultOwnerUserId="usr_1"
        onCreateEngagement={vi.fn()}
      />
    )
    expect(screen.getByTestId('engagements-empty')).toHaveTextContent(
      'No engagements found.'
    )
  })
})
