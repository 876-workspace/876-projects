import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'

import { StatusFilterHeading } from './status-filter-heading.js'

const mocks = vi.hoisted(() => ({
  pathname: '/users',
  searchParams: new URLSearchParams(),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
  useSearchParams: () => mocks.searchParams,
}))

const OPTIONS = [
  { value: 'all', label: 'All users' },
  { value: 'active', label: 'Active users' },
]

async function hrefOf(
  label: string,
  basePath?: string,
  options: {
    value?: string
    defaultValue?: string
  } = {}
) {
  const user = userEvent.setup()
  render(
    <StatusFilterHeading
      label="Users"
      value={options.value ?? 'all'}
      options={OPTIONS}
      basePath={basePath}
      defaultValue={options.defaultValue}
    />
  )
  await user.click(screen.getByRole('button'))
  const href = (await screen.findByRole('menuitem', { name: label }))
    .closest('a')
    ?.getAttribute('href')
  cleanup()
  return href
}

describe('StatusFilterHeading', () => {
  beforeEach(() => {
    mocks.pathname = '/users'
    mocks.searchParams = new URLSearchParams()
  })

  it('links to the current pathname by default', async () => {
    mocks.pathname = '/users/alejandra'

    expect(await hrefOf('Active users')).toBe('/users/alejandra?status=active')
  })

  it('links to basePath when one is given, so an open record returns to the list', async () => {
    mocks.pathname = '/users/alejandra'

    expect(await hrefOf('Active users', '/users')).toBe('/users?status=active')
  })

  it('drops pagination cursors and keeps other params', async () => {
    mocks.searchParams = new URLSearchParams('q=ale&after=user_9&before=user_1')

    expect(await hrefOf('Active users', '/users')).toBe(
      '/users?q=ale&status=active'
    )
  })

  it('removes the param for the all option', async () => {
    mocks.searchParams = new URLSearchParams('status=active')

    expect(await hrefOf('All users', '/users')).toBe('/users')
  })

  describe('defaultValue', () => {
    it('removes the param when the chosen option is the default', async () => {
      mocks.searchParams = new URLSearchParams('status=all')

      expect(
        await hrefOf('Active users', '/users', { defaultValue: 'active' })
      ).toBe('/users')
    })

    it('writes the non-default option explicitly, so All becomes ?status=all', async () => {
      mocks.searchParams = new URLSearchParams('')

      expect(
        await hrefOf('All users', '/users', {
          defaultValue: 'active',
          value: 'active',
        })
      ).toBe('/users?status=all')
    })

    it('keeps other params while writing the non-default option', async () => {
      mocks.searchParams = new URLSearchParams('q=ale&after=user_9')

      expect(
        await hrefOf('All users', '/users', {
          defaultValue: 'active',
          value: 'active',
        })
      ).toBe('/users?q=ale&status=all')
    })
  })
})
