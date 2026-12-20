import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ListViewPreferenceProvider,
  ListViewSwitcher,
  useStoredListView,
} from './list-view-switcher'
import { resolveListView } from '@/components/ui/lib/list-view'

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
    window.localStorage.clear()
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('exposes exactly one pressed control matching the current value', () => {
    render(<ListViewSwitcher value="list" />)

    expect(screen.getByRole('button', { name: 'Table view' })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
    expect(screen.getByRole('button', { name: 'List view' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByRole('button', { name: 'Cards view' })).toHaveAttribute(
      'aria-pressed',
      'false'
    )
  })

  it('links cards to ?view=cards and preserves other params', () => {
    navigation.searchParams = new URLSearchParams({ q: 'ada' })
    render(<ListViewSwitcher value="table" />)

    expect(screen.getByRole('button', { name: 'Cards view' })).toHaveAttribute(
      'href',
      '/users?q=ada&view=cards'
    )
  })

  it('links table to the bare path instead of writing the default param', () => {
    navigation.searchParams = new URLSearchParams({ view: 'cards' })
    render(<ListViewSwitcher value="cards" />)

    expect(screen.getByRole('button', { name: 'Table view' })).toHaveAttribute(
      'href',
      '/users'
    )
  })

  it('only renders the caller-provided view options', () => {
    render(<ListViewSwitcher value="table" options={['table', 'list']} />)

    expect(
      screen.queryByRole('button', { name: 'Cards view' })
    ).not.toBeInTheDocument()
  })

  it('switches between list and grid via stored view preference without writing URL params', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: { defaultViewRef: 'system:grid', favoriteViewRefs: [] },
      }),
    })
    vi.stubGlobal('fetch', fetchMock)
    const pushState = vi.spyOn(window.history, 'pushState')
    const replaceState = vi.spyOn(window.history, 'replaceState')

    function Harness() {
      const [view, setView] = useStoredListView(
        'runs.layout',
        ['list', 'grid'],
        'list'
      )
      return (
        <div>
          <ListViewSwitcher
            value={view}
            options={['list', 'grid']}
            onValueChange={setView}
          />
          <span data-testid="active-view">{view}</span>
        </div>
      )
    }

    render(
      <ListViewPreferenceProvider
        resource="runs.layout"
        options={['list', 'grid']}
        defaultView="list"
      >
        <Harness />
      </ListViewPreferenceProvider>
    )

    expect(screen.getByTestId('active-view')).toHaveTextContent('list')
    fireEvent.click(screen.getByRole('button', { name: 'Grid view' }))
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/view-preferences/runs.layout',
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({
            operation: 'set-default',
            viewRef: 'system:grid',
          }),
        })
      )
    )
    expect(screen.getByTestId('active-view')).toHaveTextContent('grid')
    expect(navigation.replace).not.toHaveBeenCalled()
    expect(pushState).not.toHaveBeenCalled()
    expect(replaceState).not.toHaveBeenCalled()
  })
})
