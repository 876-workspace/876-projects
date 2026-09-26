/** @vitest-environment jsdom */

import type { ReactNode } from 'react'
import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  status: null as string | null,
  headings: [] as Array<{ value?: string; defaultValue?: string }>,
}))

vi.mock('next/navigation', () => ({
  useSelectedLayoutSegments: () => [],
  useSearchParams: () =>
    new URLSearchParams(mocks.status ? `status=${mocks.status}` : ''),
  usePathname: () => '/settings/users',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('@876/ui/list-detail-shell', () => ({
  useListDetailRoute: () => ({ open: false }),
  ListDetailShell: ({
    toolbar,
    list,
  }: {
    toolbar: ReactNode
    list: ReactNode
  }) => (
    <div>
      {toolbar}
      {list}
    </div>
  ),
}))

vi.mock('@876/ui/status-filter-heading', () => ({
  StatusFilterHeading: (props: { value?: string; defaultValue?: string }) => {
    mocks.headings.push(props)
    return <span data-testid="status-heading" />
  },
}))

import { UsersShell } from './users-shell'

function renderShell() {
  return render(
    <UsersShell list={<div>list</div>}>
      <div>detail</div>
    </UsersShell>
  )
}

beforeEach(() => {
  mocks.headings.length = 0
  mocks.status = null
})

describe('UsersShell status filter', () => {
  it('defaults to Active when the status param is absent', () => {
    renderShell()

    expect(mocks.headings).toHaveLength(1)
    expect(mocks.headings[0]).toMatchObject({
      value: 'active',
      defaultValue: 'active',
    })
  })

  it('keeps the explicit all opt-out', () => {
    mocks.status = 'all'

    renderShell()

    expect(mocks.headings[0]).toMatchObject({
      value: 'all',
      defaultValue: 'active',
    })
  })

  it('keeps a known status', () => {
    mocks.status = 'suspended'

    renderShell()

    expect(mocks.headings[0]).toMatchObject({ value: 'suspended' })
  })

  it('falls back to Active for an unknown status', () => {
    mocks.status = 'bogus'

    renderShell()

    expect(mocks.headings[0]).toMatchObject({ value: 'active' })
  })
})
