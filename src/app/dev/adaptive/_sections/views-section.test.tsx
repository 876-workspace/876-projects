// @vitest-environment jsdom
import { useSyncExternalStore } from 'react'
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { encodeFilterParam } from '@876/projects/views'

import { EnvironmentProvider } from '@/design-system/adaptive/environment/environment-provider'

import { ViewsSection } from './views-section'

const nav = vi.hoisted(() => ({
  params: new URLSearchParams(),
  listeners: new Set<() => void>(),
  go(href: string) {
    nav.params = new URLSearchParams(href.split('?')[1] ?? '')
    for (const listener of nav.listeners) listener()
  },
}))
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
const router = { push: nav.go, replace: nav.go, refresh: vi.fn() }

const urgent = encodeFilterParam({
  logic: 'and',
  conditions: [{ field: 'priority', operator: 'is-any-of', value: ['urgent'] }],
})

function open(params: Record<string, string> = {}) {
  nav.params = new URLSearchParams({ section: 'views', ...params })
  render(
    <EnvironmentProvider
      initial={{ size: 'expanded', input: 'pointer' } as never}
    >
      <ViewsSection />
    </EnvironmentProvider>
  )
}
const status = () =>
  document.querySelector<HTMLElement>('[data-slot="view-heading-status"]')

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
})
afterEach(cleanup)

it('offers nobody Save on a shared view they may not edit', () => {
  open({ view: 'saved:shared', filter: urgent })
  const actions = within(status()!).getAllByRole('button')
  expect(actions.map((button) => button.textContent)).toEqual([
    'Save as new',
    'Discard',
  ])
})

it('still lists standard views when saved views cannot be read', async () => {
  open({ saved: 'off', filter: urgent })
  await userEvent.click(screen.getByRole('button', { name: /change view/ }))
  expect(
    screen.getByText('Saved views are unavailable right now.')
  ).toBeInTheDocument()
  expect(
    screen.getByRole('group', { name: 'Standard views' })
  ).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'New view' })).toBeNull()
  expect(within(status()!).getByRole('button')).toHaveTextContent('Clear')
})

it('creates a view from the current filters and opens it', async () => {
  open({ filter: urgent })
  await userEvent.click(screen.getByRole('button', { name: 'Save as view' }))
  await userEvent.type(screen.getByLabelText('View name'), 'My urgent work')
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(nav.params.get('view')).toMatch(/^saved:new_/))
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'My urgent work'
  )
  expect(nav.params.has('filter')).toBe(false)
  expect(status()).toBeNull()
})

it('keeps the edits when someone else saved the view first', async () => {
  open({ view: 'saved:contested', filter: urgent })
  await userEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'This view changed since you opened it.'
  )
  expect(nav.params.get('filter')).toBe(urgent)
  expect(screen.getByRole('button', { name: 'Reload latest' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Save as new' })).toBeEnabled()
})

it('names searched records in the applied filters', async () => {
  open({
    filter: encodeFilterParam({
      logic: 'and',
      conditions: [
        { field: 'project', operator: 'has-any', value: ['project_3'] },
      ],
    }),
  })
  expect(
    await screen.findByRole('button', { name: /^Project .*Project 3$/ })
  ).toBeInTheDocument()
  await act(async () => {})
})
