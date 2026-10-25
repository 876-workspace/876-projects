import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ListViewSwitcher } from './list-view-switcher.js'
import { resolveListView } from '../lib/list-view.js'

const navigation = vi.hoisted(() => ({
  replace: vi.fn(),
  pathname: '/users',
  searchParams: new URLSearchParams(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: navigation.replace }),
  usePathname: () => navigation.pathname,
  useSearchParams: () => navigation.searchParams,
}))

describe('resolveListView', () => {
  it('defaults to table when the param is absent or unsupported', () => {
    expect(resolveListView(undefined)).toBe('table')
    expect(resolveListView('grid')).toBe('table')
  })

  it('accepts a supported view', () => {
    expect(resolveListView('list')).toBe('list')
    expect(resolveListView('cards')).toBe('cards')
  })

  it('rejects a view outside the caller-provided option set', () => {
    expect(resolveListView('cards', ['table', 'list'])).toBe('table')
  })
})

describe('ListViewSwitcher', () => {
  beforeEach(() => {
    navigation.replace.mockClear()
    navigation.searchParams = new URLSearchParams()
  })

  it('exposes exactly one pressed control matching the current value', () => {
    render(<ListViewSwitcher value="list" />)

    expect(
      screen.getByRole('button', { name: 'Table view' })
    ).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'List view' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(
      screen.getByRole('button', { name: 'Cards view' })
    ).toHaveAttribute('aria-pressed', 'false')
  })

  it('links cards to ?view=cards and preserves other params', () => {
    navigation.searchParams = new URLSearchParams({ q: 'ada' })
    render(<ListViewSwitcher value="table" />)

    expect(
      screen.getByRole('button', { name: 'Cards view' })
    ).toHaveAttribute('href', '/users?q=ada&view=cards')
  })

  it('links table to the bare path instead of writing the default param', () => {
    navigation.searchParams = new URLSearchParams({ view: 'cards' })
    render(<ListViewSwitcher value="cards" />)

    expect(
      screen.getByRole('button', { name: 'Table view' })
    ).toHaveAttribute('href', '/users')
  })

  it('only renders the caller-provided view options', () => {
    render(<ListViewSwitcher value="table" options={['table', 'list']} />)

    expect(
      screen.queryByRole('button', { name: 'Cards view' })
    ).not.toBeInTheDocument()
  })
})
