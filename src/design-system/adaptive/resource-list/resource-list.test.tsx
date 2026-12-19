import { createElement as createActionIcon } from 'react'
import {
  ArrowDownFromLine as ConsoleActionArrowDownFromLine,
  Plus as ConsoleActionPlus,
} from '@/components/ui/icons'

// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PhoneRowDefinition } from '@/components/ui/phone-list'

import { ResourceList } from './resource-list'
import { usePublishListFooter, useResourceList } from './resource-list-context'
import type {
  ResourceListCopy,
  ResourceListFooterInfo,
  ResourceListLoad,
} from './types'
import { clearListRestore } from './use-list-restore'

const nav = vi.hoisted(() => ({ pathname: '/users', search: '' }))
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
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
            icon: createActionIcon(ConsoleActionArrowDownFromLine, { 'aria-hidden': true }),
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
      <SecondaryProbe />
    </ResourceList.Root>
  )
}

/** Lists the actions the Display sheet would show. */
function SecondaryProbe() {
  const { secondary } = useResourceList()
  return (
    <div data-testid="display-actions">
      {secondary.map((action) => action.label).join(',')}
    </div>
  )
}

beforeEach(() => {
  nav.pathname = '/users'
  nav.search = ''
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
  it('mounts only the desktop body on expanded, with the pager', () => {
    setWidth(1280)
    const load = vi.fn()
    render(
      <List
        load={load}
        footer={{
          mode: 'pager',
          firstId: 'u1',
          lastId: 'u20',
          hasMore: true,
          count: 20,
          limit: 20,
        }}
      />
    )
    expect(screen.getByTestId('desktop-table')).toBeInTheDocument()
    expect(document.querySelector('[data-slot="phone-record-list"]')).toBeNull()
    expect(load).not.toHaveBeenCalled()
    expect(screen.getByText('Rows per page')).toBeInTheDocument()
  })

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

  it('hands secondary actions to the Display sheet on compact only', () => {
    setWidth(390)
    const load = vi.fn(async () => ({
      data: { data: [], has_more: false },
      error: null,
    }))
    render(<List load={load} />)
    expect(screen.getByTestId('display-actions')).toHaveTextContent('Export')
    cleanup()
    setWidth(1280)
    render(<List load={load} />)
    expect(screen.getByTestId('display-actions')).toBeEmptyDOMElement()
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
    expect(await screen.findByRole('alert')).toHaveTextContent('Core is down.')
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
