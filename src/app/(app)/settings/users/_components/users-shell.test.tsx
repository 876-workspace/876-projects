/** @vitest-environment jsdom */

import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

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

function renderShell() {
  return render(
    <UsersShell list={<div>list</div>}>
      <div>detail</div>
    </UsersShell>
  )
}

function statusValue(): string {
  return (screen.getByLabelText('Filter by status') as HTMLSelectElement).value
}

beforeEach(() => {
  mocks.status = null
  mocks.membershipId = null
})

describe('UsersShell status filter', () => {
  it('defaults to Active when the status param is absent', () => {
    renderShell()

    expect(statusValue()).toBe('active')
  })

  it('keeps the explicit all opt-out', () => {
    mocks.status = 'all'

    renderShell()

    expect(statusValue()).toBe('all')
  })

  it('keeps a known status', () => {
    mocks.status = 'suspended'

    renderShell()

    expect(statusValue()).toBe('suspended')
  })

  it('falls back to Active for an unknown status', () => {
    mocks.status = 'bogus'

    renderShell()

    expect(statusValue()).toBe('active')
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
