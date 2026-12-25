// @vitest-environment jsdom
import { useSyncExternalStore } from 'react'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { EnvironmentProvider } from '@/design-system/adaptive/environment/environment-provider'

import { TableDemo } from './table-demo'

const nav = vi.hoisted(() => ({
  params: new URLSearchParams(),
  listeners: new Set<() => void>(),
  go(href: string) {
    nav.params = new URLSearchParams(href.split('?')[1] ?? '')
    for (const listener of nav.listeners) listener()
  },
}))
const router = { push: nav.go, replace: nav.go, refresh: vi.fn() }
vi.mock('next/navigation', () => ({
  usePathname: () => '/dev/adaptive',
  useRouter: () => router,
  useSearchParams: () =>
    useSyncExternalStore(
      (listener) => {
        nav.listeners.add(listener)
        return () => nav.listeners.delete(listener)
      },
      () => nav.params
    ),
}))

function open(query = '') {
  nav.params = new URLSearchParams(query)
  render(
    <EnvironmentProvider
      initial={{ size: 'expanded', input: 'pointer' } as never}
    >
      <TableDemo />
    </EnvironmentProvider>
  )
}
const headers = () =>
  screen.getAllByRole('columnheader').flatMap((header) => {
    const name = header.querySelector('[data-console-ds] .truncate')
    return name ? [name.textContent] : []
  })
async function columnMenu(name: string, item: string) {
  await userEvent.click(
    screen.getByRole('button', { name: `${name} column menu` })
  )
  await userEvent.click(await screen.findByRole('menuitem', { name: item }))
}

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
})
afterEach(cleanup)

it('sorts, moves and hides a column from its menu through the address', async () => {
  open()
  expect(headers().slice(0, 3)).toEqual(['ID', 'Status', 'Priority'])

  await columnMenu('Priority', 'Sort descending')
  await waitFor(() => expect(nav.params.get('sort')).toBe('-priority'))
  expect(
    screen.getByRole('columnheader', { name: /Priority/ })
  ).toHaveAttribute('aria-sort', 'descending')

  await columnMenu('Priority', 'Move left')
  await waitFor(() =>
    expect(headers().slice(0, 3)).toEqual(['ID', 'Priority', 'Status'])
  )

  await columnMenu('Status', 'Hide field')
  await waitFor(() => expect(headers()).not.toContain('Status'))
  expect(nav.params.get('columns')).not.toContain('status')
})

it('pins a column next to the first one', async () => {
  open()
  await columnMenu('Project', 'Pin to left')
  await waitFor(() => expect(headers().slice(0, 2)).toEqual(['ID', 'Project']))
  expect(screen.getByRole('columnheader', { name: /Project/ })).toHaveAttribute(
    'data-pinned',
    'true'
  )
})

it('never lets the last visible field go', async () => {
  open('columns=status')
  await userEvent.click(
    screen.getByRole('button', { name: /Status column menu/ })
  )
  expect(
    await screen.findByRole('menuitem', { name: /Move right/ })
  ).toBeVisible()
  expect(screen.queryByRole('menuitem', { name: 'Hide field' })).toBeNull()
  await userEvent.keyboard('{Escape}')

  await userEvent.click(screen.getByRole('button', { name: /^Table settings/ }))
  await userEvent.click(await screen.findByRole('button', { name: /^Fields/ }))
  expect(screen.getByRole('checkbox', { name: 'Status' })).toHaveAttribute(
    'aria-disabled',
    'true'
  )
  await userEvent.click(screen.getByRole('checkbox', { name: 'Priority' }))
  await waitFor(() => expect(headers()).toEqual(['Status', 'Priority']))
})

it('groups with the server’s counts and resets to the view', async () => {
  open()
  await userEvent.click(screen.getByRole('button', { name: 'Table settings' }))
  const panel = within(await screen.findByRole('dialog'))
  await userEvent.selectOptions(panel.getByLabelText('Group by'), 'priority')
  expect(
    await screen.findByRole('button', { name: /^Priority, High, 15$/ })
  ).toBeInTheDocument()
  await userEvent.click(panel.getByRole('button', { name: 'Reset to view' }))
  await waitFor(() => expect(nav.params.has('group')).toBe(false))
})
