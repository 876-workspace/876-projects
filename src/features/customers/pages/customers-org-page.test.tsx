/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HostedPageProps } from '@/app-host/extension-types'

const mocks = vi.hoisted(() => ({
  defaultViewRef: undefined as string | undefined,
  loadCustomers: vi.fn(),
  loadEngagements: vi.fn(),
  loadProjectOptions: vi.fn(),
}))

vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: async () => ({ orgId: 'org_1', userId: 'user_1' }),
}))

vi.mock('@/lib/personalization/view-preference-store', () => ({
  readPersonalViews: async () => ({
    data: {
      views: {
        'customers.status': { defaultViewRef: mocks.defaultViewRef ?? null, favoriteViewRefs: [] },
        'engagements.status': { defaultViewRef: mocks.defaultViewRef ?? null, favoriteViewRefs: [] },
      },
      revision: 1,
    },
    error: null,
  }),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/x/customers',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('../data/loaders.js', () => ({
  customerErrorMessage: (err: unknown) => String(err),
  loadCustomers: mocks.loadCustomers,
  loadEngagements: mocks.loadEngagements,
  loadProjectOptions: mocks.loadProjectOptions,
}))

import CustomersOrgPage from './customers-org-page.js'

function baseProps(
  path: string[],
  searchParams: Record<string, string | string[] | undefined> = {}
): HostedPageProps & { enabledModules: readonly string[] } {
  return {
    organizationId: 'org_1',
    userId: 'usr_1',
    actorMembershipId: 'mem_1',
    client: {} as HostedPageProps['client'],
    path,
    searchParams,
    enabledModules: ['customers'],
  }
}

beforeEach(() => {
  mocks.defaultViewRef = undefined
  mocks.loadCustomers.mockReset()
  mocks.loadEngagements.mockReset()
  mocks.loadProjectOptions.mockReset()
  mocks.loadCustomers.mockResolvedValue({ status: 'ok', data: [] })
  mocks.loadEngagements.mockResolvedValue({ status: 'ok', data: [] })
  mocks.loadProjectOptions.mockResolvedValue([])
})

afterEach(cleanup)

describe('CustomersOrgPage status defaults', () => {
  it('shows setup instead of a broken or empty directory when Billing has no customer capability', async () => {
    mocks.loadCustomers.mockResolvedValue({
      status: 'error', code: 'projects/customers-billing-not-configured', message: 'not configured',
    })
    render(await CustomersOrgPage(baseProps([])))
    expect(screen.getByRole('heading', { name: 'Customers' })).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('The Billing customer directory is not configured')
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Retry loading customers' })).toBeNull()
  })

  it('lets users retry a temporary Billing outage without showing the upstream error', async () => {
    mocks.loadCustomers.mockResolvedValue({
      status: 'error', code: 'projects/billing-unavailable', message: 'upstream request diagnostic',
    })
    render(await CustomersOrgPage(baseProps([], { q: 'Acme & Co', status: 'archived' })))
    expect(screen.getByRole('status')).toHaveTextContent('Billing is temporarily unavailable')
    expect(screen.queryByText('upstream request diagnostic')).toBeNull()
    expect(screen.getByRole('link', { name: 'Retry loading customers' }))
      .toHaveAttribute('href', '/x/customers?q=Acme+%26+Co&status=archived')
  })

  it('defaults Customers to Active and lets an explicit status override default and saved preference', async () => {
    const view = render(await CustomersOrgPage(baseProps([])))

    expect(mocks.loadCustomers).toHaveBeenLastCalledWith(expect.anything(), {
      status: 'ACTIVE',
    })
    expect(
      screen.getByRole('heading', { name: 'Active customers' })
    ).toBeVisible()
    fireEvent.click(
      screen.getByRole('button', { name: 'Change customers view' })
    )
    expect(
      screen.getByRole('menuitem', { name: 'All customers' })
    ).toHaveAttribute('href', '/x/customers?status=all')

    mocks.defaultViewRef = 'system:archived'
    view.rerender(await CustomersOrgPage(baseProps([])))
    expect(mocks.loadCustomers).toHaveBeenLastCalledWith(expect.anything(), {
      status: 'ARCHIVED',
    })

    view.rerender(await CustomersOrgPage(baseProps([], { status: 'all' })))
    expect(mocks.loadCustomers).toHaveBeenLastCalledWith(expect.anything(), {})
    expect(screen.getByRole('heading', { name: 'All customers' })).toBeVisible()
  })

  it('defaults Engagements to Active and lets an explicit status override default and saved preference', async () => {
    const view = render(await CustomersOrgPage(baseProps(['engagements'])))

    expect(mocks.loadEngagements).toHaveBeenLastCalledWith(expect.anything(), {
      status: 'active',
    })
    expect(
      screen.getByRole('heading', { name: 'Active engagements' })
    ).toBeVisible()
    fireEvent.click(
      screen.getByRole('button', { name: 'Change engagements view' })
    )
    expect(
      screen.getByRole('menuitem', { name: 'All engagements' })
    ).toHaveAttribute('href', '/x/customers/engagements?status=all')

    mocks.defaultViewRef = 'system:closed'
    view.rerender(await CustomersOrgPage(baseProps(['engagements'])))
    expect(mocks.loadEngagements).toHaveBeenLastCalledWith(expect.anything(), {
      status: 'closed',
    })

    view.rerender(
      await CustomersOrgPage(baseProps(['engagements'], { status: 'all' }))
    )
    expect(mocks.loadEngagements).toHaveBeenLastCalledWith(
      expect.anything(),
      {}
    )
    expect(
      screen.getByRole('heading', { name: 'All engagements' })
    ).toBeVisible()
  })
})
