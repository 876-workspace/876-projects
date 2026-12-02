import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { DataTablePagination } from './data-table-pagination'
import { resolveDataTableLimit } from '@/components/ui/lib/data-table-limit'

const navigation = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  pathname: '/users',
  searchParams: new URLSearchParams(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: navigation.push,
    replace: navigation.replace,
  }),
  usePathname: () => navigation.pathname,
  useSearchParams: () => navigation.searchParams,
}))

describe('resolveDataTableLimit', () => {
  it('accepts every supported page size', () => {
    expect(resolveDataTableLimit('10')).toBe(10)
    expect(resolveDataTableLimit('20')).toBe(20)
    expect(resolveDataTableLimit('50')).toBe(50)
    expect(resolveDataTableLimit('100')).toBe(100)
  })

  it('falls back to the default for an unsupported or missing value', () => {
    expect(resolveDataTableLimit('7')).toBe(20)
    expect(resolveDataTableLimit(undefined)).toBe(20)
    expect(resolveDataTableLimit('not-a-number')).toBe(20)
  })
})

describe('DataTablePagination', () => {
  beforeEach(() => {
    navigation.push.mockClear()
    navigation.replace.mockClear()
    navigation.searchParams = new URLSearchParams()
  })

  it('disables Previous and Next at the bounds of a single page', () => {
    render(
      <DataTablePagination
        firstId={null}
        lastId={null}
        hasMore={false}
        count={3}
      />
    )

    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled()
  })

  it('links Next to the forward cursor when another page exists', () => {
    render(
      <DataTablePagination
        firstId="user_1"
        lastId="user_25"
        hasMore
        count={25}
      />
    )

    expect(screen.getByRole('button', { name: 'Next' })).toHaveAttribute(
      'href',
      '/users?after=user_25'
    )
  })

  it('links Previous to the backward cursor once one is present', () => {
    navigation.searchParams = new URLSearchParams({ after: 'user_25' })
    render(
      <DataTablePagination
        firstId="user_26"
        lastId="user_50"
        hasMore={false}
        count={25}
      />
    )

    expect(screen.getByRole('button', { name: 'Previous' })).toHaveAttribute(
      'href',
      '/users?before=user_26'
    )
  })

  it('changing the page size sets limit and clears both cursors', async () => {
    navigation.searchParams = new URLSearchParams({ after: 'user_25' })
    const user = userEvent.setup()
    render(
      <DataTablePagination
        firstId="user_26"
        lastId="user_50"
        hasMore={false}
        count={25}
        limit={20}
      />
    )

    await user.click(screen.getByRole('combobox'))
    await user.click(await screen.findByRole('option', { name: '50' }))

    expect(navigation.replace).toHaveBeenCalledWith('/users?limit=50')
  })

  it('renders nothing when hidden', () => {
    const { container } = render(
      <DataTablePagination
        firstId={null}
        lastId={null}
        hasMore={false}
        count={0}
        hidden
      />
    )

    expect(container).toBeEmptyDOMElement()
  })
})
