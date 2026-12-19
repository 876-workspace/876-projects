/** @vitest-environment jsdom */
import { createElement as createActionIcon } from 'react'
import {
  Pencil as ConsoleActionPencil,
  Trash as ConsoleActionTrash,
} from '@/components/ui/icons'


import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { PhoneShellHarness } from '@/test/phone-shell-harness'

import type { PageAction } from '../actions/types'
import { MAX_QUICK_ACTIONS } from './quick-actions'
import { RecordDetail } from './record-detail'

vi.mock('next/navigation', () => ({
  usePathname: () => '/users/raheem',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

afterEach(cleanup)

const LONG_NAME = 'Alexandria Montgomery-Fitzgerald Okonkwo'

const RECORD_ACTIONS: PageAction[] = [
  {
    id: 'rec.edit',
    kind: 'link',
    href: '/users/raheem/edit',
    label: 'Edit',
    icon: createActionIcon(ConsoleActionPencil, { 'aria-hidden': true }),
    placement: 'primary',
  },
  {
    id: 'rec.delete',
    kind: 'command',
    command: 'refresh',
    label: 'Delete',
    icon: createActionIcon(ConsoleActionTrash, { 'aria-hidden': true }),
    placement: 'overflow',
    tone: 'destructive',
    group: 'danger',
  },
]

function link(id: string, label: string, href: string): PageAction {
  return { id, kind: 'link', href, label, placement: 'secondary' }
}

function Record({
  status = null,
  quick = [],
}: {
  status?: { label: string; tone?: 'negative' } | null
  quick?: PageAction[]
}) {
  return (
    <PhoneShellHarness config="record">
      <RecordDetail.Root>
        <RecordDetail.Header
          media={<span data-testid="avatar" />}
          title={LONG_NAME}
          status={status}
          meta={['@raheem', 'Joined Dec 1, 2026']}
          actions={RECORD_ACTIONS}
        />
        <RecordDetail.QuickActions actions={quick} />
        <RecordDetail.Tabs
          tabs={[
            { label: 'Overview', href: '/users/raheem' },
            { label: 'Sessions', href: '/users/raheem/sessions' },
          ]}
        />
        <RecordDetail.Content>Body</RecordDetail.Content>
      </RecordDetail.Root>
    </PhoneShellHarness>
  )
}

describe('RecordDetail', () => {
  it('renders the hero: one h1 with the name, the meta facts and no status when normal', () => {
    window.innerWidth = 390
    const { container } = render(<Record />)
    const hero = container.querySelector('[data-slot="record-hero"]')!
    expect(
      within(hero as HTMLElement).getByRole('heading', { level: 1 })
    ).toHaveTextContent(LONG_NAME)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(
      container.querySelector('[data-slot="record-hero-status"]')
    ).toBeNull()
    expect(
      [...container.querySelectorAll('.ds-record-hero-fact')].map(
        (n) => n.textContent
      )
    ).toEqual(['@raheem', 'Joined Dec 1, 2026'])
    expect(
      screen.getByText('Body').closest('[data-slot="record-content"]')
    ).not.toBeNull()
  })

  it('shows a status pill only when the record is not normal', () => {
    window.innerWidth = 390
    const { container } = render(
      <Record status={{ label: 'Banned', tone: 'negative' }} />
    )
    expect(
      container.querySelector('[data-slot="record-hero-status"]')
    ).toHaveTextContent('Banned')
  })

  it('sends the record actions to the top bar capsule on compact, not into the page', () => {
    window.innerWidth = 390
    const { container } = render(<Record />)
    const capsule = document.querySelector('[data-slot="topbar-actions"]')
    expect(capsule).not.toBeNull()
    expect(
      within(
        container.querySelector('[data-slot="record-header"]') as HTMLElement
      ).queryByRole('link', { name: 'Edit' })
    ).toBeNull()
  })

  it('shows at most four quick actions on compact and never a destructive one', () => {
    window.innerWidth = 390
    const quick: PageAction[] = [
      { ...link('q.delete', 'Delete', '/x/delete'), tone: 'destructive' },
      link('q.a', 'Email', 'mailto:a@example.test'),
      link('q.b', 'Sessions', '/users/raheem/sessions'),
      link('q.c', 'Organizations', '/users/raheem/org'),
      link('q.d', 'Addresses', '/users/raheem/addresses'),
      link('q.e', 'Contacts', '/users/raheem/contacts'),
    ]
    render(<Record quick={quick} />)
    const group = screen.getByRole('group', { name: 'Quick actions' })
    const items = within(group).getAllByRole('link')
    expect(items).toHaveLength(MAX_QUICK_ACTIONS)
    expect(items.map((item) => item.textContent)).toEqual([
      'Email',
      'Sessions',
      'Organizations',
      'Addresses',
    ])
    expect(items[0]).toHaveAttribute('href', 'mailto:a@example.test')
  })

  it('hides quick actions on medium and expanded, where the header shows its buttons', () => {
    window.innerWidth = 1280
    const { container } = render(
      <Record quick={[link('q.a', 'Email', 'mailto:a@example.test')]} />
    )
    expect(screen.queryByRole('group', { name: 'Quick actions' })).toBeNull()
    expect(
      within(
        container.querySelector('[data-slot="record-header"]') as HTMLElement
      ).getByRole('link', { name: 'Edit' })
    ).toBeInTheDocument()
  })

  it('wraps the tabs in the sticky strip, not stuck until scrolled', () => {
    window.innerWidth = 390
    const { container } = render(<Record />)
    const tabs = container.querySelector('[data-slot="record-tabs"]')
    expect(tabs).toHaveAttribute('data-stuck', 'false')
    expect(
      container.querySelector('[data-slot="record-tabs-sentinel"]')
    ).not.toBeNull()
  })
})
