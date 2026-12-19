/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

import {
  ActiveFilterChips,
  UrlFilterMenu,
  type UrlFilterField,
} from '@/components/patterns/list-filter-menu'
import { buildActiveFilterChips } from '@/components/patterns/filter-chips'
import { PageHeader } from '@/design-system/adaptive/page-header/page-header'
import { PageTitle } from '@/design-system/layout/page'
import { ViewHeading } from './view-heading'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  pathname: '/issues',
  search: '',
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mocks.push,
    replace: mocks.replace,
    refresh: mocks.refresh,
  }),
  usePathname: () => mocks.pathname,
  useSearchParams: () => new URLSearchParams(mocks.search),
}))

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: ReactNode
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.pathname = '/issues'
  mocks.search = ''
})

afterEach(cleanup)

describe('PageHeader with ViewHeading and consolidated ListFilterMenu', () => {
  const FIELDS: readonly UrlFilterField[] = [
    { kind: 'checkbox', paramKey: 'overdue', label: 'Overdue' },
  ]

  it('keeps status selection in the heading and preserves other filters in view links', () => {
    mocks.search =
      'status=completed&overdue=true&cursor=abc&page=2&starting_after=p1'
    const { chips, clearHref } = buildActiveFilterChips(
      '/issues',
      new URLSearchParams(mocks.search),
      FIELDS
    )
    render(
      <PageHeader.Root>
        <PageHeader.Title>
          <ViewHeading
            titleDropdown
            label="Issues"
            resource="issues.status"
            views={[
              { value: 'active', label: 'Active issues' },
              { value: 'completed', label: 'Completed issues' },
              { value: 'all', label: 'All issues' },
            ]}
          />
        </PageHeader.Title>
        <PageHeader.Controls>
          <UrlFilterMenu basePath="/issues" fields={FIELDS} />
          <ActiveFilterChips chips={chips} clearHref={clearHref} />
        </PageHeader.Controls>
      </PageHeader.Root>
    )
    expect(
      screen.getByRole('heading', { name: 'Completed issues' })
    ).toBeVisible()
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.getAllByRole('button', { name: /^Filter/ })).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Change issues view' }))
    expect(
      screen.getByRole('menuitem', { name: 'All issues' })
    ).toHaveAttribute('href', '/issues?status=all&overdue=true')
  })

  it('opens the Filter menu and updates URL query parameters while stripping cursors', () => {
    mocks.search = 'after=cur_1'

    render(
      <PageHeader.Root>
        <PageHeader.Title>
          <PageTitle>Issues</PageTitle>
        </PageHeader.Title>
        <PageHeader.Controls>
          <UrlFilterMenu basePath="/issues" fields={FIELDS} />
        </PageHeader.Controls>
      </PageHeader.Root>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    fireEvent.click(screen.getByLabelText('Overdue'))

    expect(mocks.push).toHaveBeenCalledWith('/issues?overdue=true')
  })
})
