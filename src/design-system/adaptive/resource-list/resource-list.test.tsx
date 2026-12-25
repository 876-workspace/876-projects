import { createElement as createActionIcon } from 'react'
import {
  ArrowDownFromLine as ConsoleActionArrowDownFromLine,
  Plus as ConsoleActionPlus,
} from '@/components/ui/icons'

// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PhoneRowDefinition } from '@/components/ui/phone-list'

import { ResourceList } from './resource-list'
import { usePublishListFooter } from './resource-list-context'
import { PhoneActionsRegistry, usePhoneActions } from '../actions/phone-actions'
import type {
  ResourceListCopy,
  ResourceListFooterInfo,
  ResourceListLoad,
} from './types'
import { clearListRestore } from './use-list-restore'

const nav = vi.hoisted(() => ({
  pathname: '/users',
  search: '',
  replace: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({
    push: vi.fn(),
    replace: nav.replace,
    refresh: vi.fn(),
  }),
}))

type Row = { id: string; name: string }

const copy: ResourceListCopy = {
  section: 'Users',
  noun: 'users',
  empty: {
    title: 'No users yet',
    action: { label: 'Add user', href: '/users/new' },
  },
}

const row: PhoneRowDefinition<Row> = {
  key: (r) => r.id,
  href: (r) => `/users/${r.id}`,
  label: (r) => `View ${r.name}`,
  primary: (r) => r.name,
  secondary: () => [],
}

function rows(from: number, count: number): Row[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `u${from + i}`,
    name: `User ${from + i}`,
  }))
}

function setWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: width,
  })
}

function Desktop({ footer }: { footer?: ResourceListFooterInfo }) {
  usePublishListFooter(footer ?? null)
  return <table data-testid="desktop-table" />
}

function List({
  load,
  footer,
}: {
  load: (cursor?: string) => Promise<unknown>
  footer?: ResourceListFooterInfo
}) {
  return (
    <ResourceList.Root resource="console.users" copy={copy}>
      <ResourceList.Header
        title={<h1>Users</h1>}
        actions={[
          {
            id: 'users.add',
            label: 'Add',
            icon: createActionIcon(ConsoleActionPlus, { 'aria-hidden': true }),
            placement: 'primary',
            kind: 'link',
            href: '/users/new',
          },
          {
            id: 'users.export',
            label: 'Export',
            icon: createActionIcon(ConsoleActionArrowDownFromLine, {
              'aria-hidden': true,
            }),
            placement: 'secondary',
            kind: 'command',
            command: 'users.export',
          },
        ]}
      />
      <ResourceList.Body
        desktop={<Desktop footer={footer} />}
        phoneRow={row}
        load={load as ResourceListLoad<Row>}
        resetKey="all"
      />
      <ResourceList.Footer />
    </ResourceList.Root>
  )
}

/** Lists the actions published to the compact top bar. */
function PhoneActionsProbe() {
  const entry = usePhoneActions()
  return (
    <div data-testid="phone-actions">
      {entry?.actions.map((action) => action.label).join(',')}
    </div>
  )
}

beforeEach(() => {
  nav.pathname = '/users'
  nav.search = ''
  nav.replace.mockClear()
  clearListRestore()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    }
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  setWidth(1024)
})

describe('ResourceList', () => {
  it('mounts only the phone rows on compact, with no table', async () => {
    setWidth(390)
    const load = vi.fn(async () => ({
      data: { data: rows(1, 3), has_more: false },
      error: null,
    }))
    render(<List load={load} />)
    expect(await screen.findByText('User 1')).toBeInTheDocument()
    expect(screen.queryByTestId('desktop-table')).toBeNull()
    expect(document.querySelector('table')).toBeNull()
    expect(screen.getByRole('link', { name: 'View User 1' })).toHaveAttribute(
      'href',
      '/users/u1'
    )
    expect(await screen.findByText('All 3 users loaded')).toHaveAttribute(
      'role',
      'status'
    )
    expect(screen.queryByText('Rows per page')).toBeNull()
  })

  it('publishes secondary actions to the phone top bar on compact', () => {
    setWidth(390)
    const load = vi.fn(async () => ({
      data: { data: [], has_more: false },
      error: null,
    }))
    render(
      <PhoneActionsRegistry>
        <List load={load} />
        <PhoneActionsProbe />
      </PhoneActionsRegistry>
    )
    expect(screen.getByTestId('phone-actions')).toHaveTextContent('Add,Export')
    cleanup()
    setWidth(1280)
    render(
      <PhoneActionsRegistry>
        <List load={load} />
        <PhoneActionsProbe />
      </PhoneActionsRegistry>
    )
    expect(screen.getByTestId('phone-actions')).toBeEmptyDOMElement()
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument()
  })

  it('shows the empty state when the phone list has no rows', async () => {
    setWidth(390)
    render(
      <List
        load={vi.fn(async () => ({
          data: { data: [], has_more: false },
          error: null,
        }))}
      />
    )
    const title = await screen.findByText('No users yet')
    expect(title.closest('[role="status"]')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add user' })).toHaveAttribute(
      'href',
      '/users/new'
    )
  })

  it('shows the error state with Try again on a failed first page', async () => {
    setWidth(390)
    const user = userEvent.setup()
    const load = vi
      .fn()
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'Core is down.' },
      })
      .mockResolvedValueOnce({
        data: { data: rows(1, 2), has_more: false },
        error: null,
      })
    render(<List load={load} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Core is down.'
    )
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('User 2')).toBeInTheDocument()
  })

  it('shows the access state when Core refuses the viewer', async () => {
    setWidth(390)
    render(
      <List
        load={vi.fn(async () => ({
          data: null,
          error: { message: 'No.', code: 'auth/forbidden' },
        }))}
      />
    )
    expect(
      await screen.findByText("You don't have access to Users")
    ).toBeInTheDocument()
  })

  it('restores the rows kept when a row was opened', async () => {
    setWidth(390)
    const user = userEvent.setup()
    const load = vi.fn(async () => ({
      data: { data: rows(1, 3), has_more: true },
      error: null,
    }))
    const first = render(<List load={load} />)
    const link = await screen.findByRole('link', { name: 'View User 2' })
    link.addEventListener('click', (event) => event.preventDefault())
    await user.click(link)
    first.unmount()

    load.mockClear()
    render(<List load={load} />)
    expect(screen.getByText('User 3')).toBeInTheDocument()
    await act(async () => {})
    expect(load).not.toHaveBeenCalled()
  })

  it('starts over when the list comes back on another URL', async () => {
    setWidth(390)
    const user = userEvent.setup()
    const load = vi.fn(async () => ({
      data: { data: rows(1, 3), has_more: false },
      error: null,
    }))
    const first = render(<List load={load} />)
    const link = await screen.findByRole('link', { name: 'View User 1' })
    link.addEventListener('click', (event) => event.preventDefault())
    await user.click(link)
    first.unmount()

    nav.search = 'q=ada'
    load.mockClear()
    render(<List load={load} />)
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1))
  })
})

function SearchList() {
  return (
    <ResourceList.Root resource="console.users" copy={copy}>
      <ResourceList.Header title={<h1>Users</h1>}>
        <ResourceList.Controls>
          <ResourceList.Search
            basePath="/users"
            placeholder="Search users by name, email or username…"
          />
          <button type="button">Subbar</button>
        </ResourceList.Controls>
      </ResourceList.Header>
      <input aria-label="Other field" />
    </ResourceList.Root>
  )
}

describe('ResourceList.Search', () => {
  it('writes ?q= after the debounce', () => {
    setWidth(1280)
    vi.useFakeTimers()
    try {
      render(<SearchList />)
      const input = screen.getByPlaceholderText('Search users')
      fireEvent.change(input, { target: { value: 'ada' } })
      expect(nav.replace).not.toHaveBeenCalled()
      act(() => {
        vi.advanceTimersByTime(300)
      })
      expect(nav.replace).toHaveBeenCalledWith('/users?q=ada')
    } finally {
      vi.useRealTimers()
    }
  })

  it('focuses the field on /, unless focus is in another input', async () => {
    setWidth(1280)
    const user = userEvent.setup()
    render(<SearchList />)
    const input = screen.getByPlaceholderText('Search users')
    await user.keyboard('/')
    expect(input).toHaveFocus()
    expect(input).toHaveValue('')

    const other = screen.getByLabelText('Other field')
    await user.click(other)
    await user.keyboard('/')
    expect(other).toHaveFocus()
    expect(other).toHaveValue('/')
    expect(input).toHaveValue('')
  })

  it('clears the field and blurs it on Escape', async () => {
    setWidth(1280)
    nav.search = 'q=ada'
    const user = userEvent.setup()
    render(<SearchList />)
    const input = screen.getByPlaceholderText('Search users')
    expect(input).toHaveValue('ada')
    await user.click(input)
    await user.keyboard('{Escape}')
    expect(input).toHaveValue('')
    expect(input).not.toHaveFocus()
    expect(nav.replace).toHaveBeenCalledWith('/users')
  })
})
