/** @vitest-environment jsdom */

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  status: null as string | null,
  membershipId: null as string | null,
}))

vi.mock('next/navigation', () => ({
  useParams: () =>
    mocks.membershipId ? { membershipId: mocks.membershipId } : {},
  useSearchParams: () =>
    new URLSearchParams(mocks.status ? `status=${mocks.status}` : ''),
  usePathname: () => '/settings/users',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

import { UsersShell } from './users-shell.js'

function renderShell(preferredStatus?: string) {
  return render(
    <UsersShell list={<div>list</div>} preferredStatus={preferredStatus}>
      <div>detail</div>
    </UsersShell>
  )
}

function activeViewLabel(): string {
  return (
    screen.getByRole('button', { name: 'Change users view' }).textContent ?? ''
  )
}

beforeEach(() => {
  mocks.status = null
  mocks.membershipId = null
})

afterEach(cleanup)

describe('UsersShell status view heading', () => {
  it('defaults to Active when the status param is absent', () => {
    renderShell()

    expect(activeViewLabel()).toBe('Active users')
  })

  it('uses preferredStatus when status param is absent and lets explicit status win', () => {
    const view = renderShell('suspended')
    expect(activeViewLabel()).toBe('Suspended users')

    mocks.status = 'all'
    view.rerender(
      <UsersShell list={<div>list</div>} preferredStatus="suspended">
        <div>detail</div>
      </UsersShell>
    )
    expect(activeViewLabel()).toBe('All users')
  })

  it('keeps the explicit all opt-out', () => {
    mocks.status = 'all'

    renderShell()

    expect(activeViewLabel()).toBe('All users')
  })

  it('keeps a known status', () => {
    mocks.status = 'suspended'

    renderShell()

    expect(activeViewLabel()).toBe('Suspended users')
  })

  it('falls back to Active for an unknown status', () => {
    mocks.status = 'bogus'

    renderShell()

    expect(activeViewLabel()).toBe('Active users')
  })
})

describe('UsersShell list/detail split', () => {
  it('shows only the list when no member is selected', () => {
    renderShell()

    expect(screen.getByText('list')).toBeInTheDocument()
    expect(screen.queryByText('detail')).toBeNull()
  })

  it('shows list and detail when a member is selected', () => {
    mocks.membershipId = 'mem_1'
    renderShell()

    expect(screen.getByText('list')).toBeInTheDocument()
    expect(screen.getByText('detail')).toBeInTheDocument()
  })
})
