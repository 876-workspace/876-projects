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
import { ResourceToolbar } from './resource-toolbar'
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

describe('ResourceToolbar with ViewHeading and consolidated ListFilterMenu', () => {
  const FIELDS: readonly UrlFilterField[] = [
    {
      kind: 'select',
      paramKey: 'status',
      label: 'State',
      defaultValue: 'all',
      options: [
        { value: 'all', label: 'All' },
        { value: 'todo', label: 'To do' },
        { value: 'done', label: 'Done' },
      ],
    },
    {
      kind: 'checkbox',
      paramKey: 'overdue',
      label: 'Overdue',
    },
  ]

  it('renders a left-aligned ViewHeading, a single Filter button, and left-aligned active chips underneath', () => {
    mocks.search = 'status=todo&overdue=true&cursor=abc'
    const { chips, clearHref } = buildActiveFilterChips(
      '/issues',
      { status: 'todo', overdue: 'true', cursor: 'abc' },
      FIELDS
    )

    const { container } = render(
      <ResourceToolbar
        titleView={
          <ViewHeading
            label="Issues"
            paramKey="view"
            basePath="/issues"
            defaultValue="all"
            value="all"
            views={[
              { value: 'all', label: 'All Issues', href: '/issues' },
              { value: 'mine', label: 'My Issues', href: '/issues?view=mine' },
            ]}
          />
        }
        controls={<UrlFilterMenu basePath="/issues" fields={FIELDS} />}
        primaryLabel="New issue"
        primaryHref="/issues/new"
        filters={<ActiveFilterChips chips={chips} clearHref={clearHref} />}
      />
    )

    expect(
      screen.getByRole('heading', { level: 1, name: 'Issues' })
    ).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Filter/ })).toHaveLength(1)
    expect(
      container.querySelector('[data-slot="list-filters"]')
    ).toHaveClass('justify-start')

    expect(
      screen.getByRole('link', { name: 'Remove state filter' })
    ).toHaveAttribute('href', '/issues?overdue=true')
    expect(
      screen.getByRole('link', { name: 'Remove overdue filter' })
    ).toHaveAttribute('href', '/issues?status=todo')
    expect(screen.getByRole('link', { name: 'Clear all' })).toHaveAttribute(
      'href',
      '/issues'
    )
  })

  it('opens the Filter menu and updates URL query parameters while stripping cursors', () => {
    mocks.search = 'after=cur_1'

    render(
      <ResourceToolbar
        title="Issues"
        controls={<UrlFilterMenu basePath="/issues" fields={FIELDS} />}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
    fireEvent.change(screen.getByLabelText('State'), {
      target: { value: 'done' },
    })

    expect(mocks.push).toHaveBeenCalledWith('/issues?status=done')
  })
})
