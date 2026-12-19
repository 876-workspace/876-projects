/** @vitest-environment jsdom */
import { createElement as createActionIcon } from 'react'
import {
  ArrowDownFromLine as ConsoleActionArrowDownFromLine,
  ArrowUpFromLine as ConsoleActionArrowUpFromLine,
  Plus as ConsoleActionPlus,
  Share2 as ConsoleActionShare2,
  Trash as ConsoleActionTrash,
} from '@/components/ui/icons'

import '@testing-library/jest-dom/vitest'
import * as React from 'react'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  createGoalAction,
  createIssueAction,
  openSearchAction,
} from '../actions/projects-common-actions'

import { PhoneActionsRegistry, usePhoneActions } from '../actions/phone-actions'
import type { PageAction } from '../actions/types'
import { PageChromeProvider } from '../shell/page-chrome'
import { PhoneTopBar } from '../shell/phone-top-bar'
import { PageHeader } from './page-header'

vi.mock('next/navigation', () => ({
  usePathname: () => '/fixtures',
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

afterEach(cleanup)

const ACTIONS: PageAction[] = [
  {
    id: 'fixtures.add',
    kind: 'link',
    href: '/fixtures/new',
    label: 'Add',
    icon: createActionIcon(ConsoleActionPlus, { 'aria-hidden': true }),
    placement: 'primary',
  },
  {
    id: 'fixtures.share',
    kind: 'command',
    command: 'refresh',
    label: 'Share',
    icon: createActionIcon(ConsoleActionShare2, { 'aria-hidden': true }),
    placement: 'secondary',
  },
  {
    id: 'fixtures.export',
    kind: 'command',
    command: 'refresh',
    label: 'Export',
    icon: createActionIcon(ConsoleActionArrowDownFromLine, {
      'aria-hidden': true,
    }),
    placement: 'overflow',
    group: 'transfer',
  },
  {
    id: 'fixtures.import',
    kind: 'command',
    command: 'refresh',
    label: 'Import',
    icon: createActionIcon(ConsoleActionArrowUpFromLine, {
      'aria-hidden': true,
    }),
    placement: 'overflow',
    group: 'transfer',
    disabled: true,
    disabledReason: 'Coming soon',
  },
  {
    id: 'fixtures.delete',
    kind: 'command',
    command: 'refresh',
    label: 'Delete',
    icon: createActionIcon(ConsoleActionTrash, { 'aria-hidden': true }),
    placement: 'overflow',
    tone: 'destructive',
    group: 'danger',
  },
]

function Header({ actions = ACTIONS }: { actions?: PageAction[] }) {
  return (
    <PageHeader.Root>
      <PageHeader.Title>
        <h1>Fixtures</h1>
      </PageHeader.Title>
      <PageHeader.Actions actions={actions} />
      <PageHeader.Controls>
        <input aria-label="Search" />
      </PageHeader.Controls>
    </PageHeader.Root>
  )
}

function Published() {
  const entry = usePhoneActions()
  return (
    <output data-testid="published">
      {entry?.actions.map((action) => action.id).join(',') ?? 'none'}
    </output>
  )
}

describe('PageHeader', () => {
  it('shows the secondary, the primary and the menu on desktop', async () => {
    window.innerWidth = 1280
    const user = userEvent.setup()
    render(
      <PhoneActionsRegistry>
        <Header />
        <Published />
      </PhoneActionsRegistry>
    )
    const actions = document.querySelector<HTMLElement>(
      '[data-slot="page-header-actions"]'
    )!
    const names = Array.from(
      actions.querySelectorAll<HTMLElement>('a, button')
    ).map(
      (element) => element.textContent || element.getAttribute('aria-label')
    )
    expect(names).toEqual(['Share', 'Add', 'More actions'])
    expect(screen.getByRole('link', { name: 'Add' })).toHaveAttribute(
      'href',
      '/fixtures/new'
    )
    expect(screen.getByTestId('published')).toHaveTextContent('none')

    await user.click(screen.getByRole('button', { name: 'More actions' }))
    const menu = await screen.findByRole('menu')
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.getAttribute('data-action-id'))
    ).toEqual(['fixtures.export', 'fixtures.import', 'fixtures.delete'])
    expect(
      menu.querySelectorAll('[data-slot="overlay-menu-separator"]')
    ).toHaveLength(1)
    expect(
      within(menu).getByRole('menuitem', { name: /Import/ })
    ).toHaveTextContent('Coming soon')
    expect(
      within(menu).getByRole('menuitem', { name: 'Delete' })
    ).toHaveAttribute('data-destructive')
  })

  it('renders nothing in the page on compact and publishes to the top bar actions capsule', async () => {
    window.innerWidth = 390
    render(
      <PhoneActionsRegistry>
        <PageChromeProvider>
          <Header />
          <Published />
          <PhoneTopBar defaults={{ config: 'root-list', back: null }} />
        </PageChromeProvider>
      </PhoneActionsRegistry>
    )
    expect(
      document.querySelector('[data-slot="page-header-actions"]')
    ).toBeNull()
    expect(
      document.querySelector('[data-slot="page-actions-anchor"]')
    ).not.toBeNull()
    expect(screen.getByTestId('published')).toHaveTextContent(
      'fixtures.add,fixtures.share,fixtures.export,fixtures.import,fixtures.delete'
    )
    const capsule = document.querySelector<HTMLElement>(
      '[data-slot="topbar-actions"]'
    )!
    const buttons = Array.from(
      capsule.querySelectorAll<HTMLElement>('a, button')
    )
    expect(
      buttons.map((element) => element.getAttribute('aria-label'))
    ).toEqual(['More actions', 'Add'])
  })

  it('stops publishing when the header unmounts', () => {
    window.innerWidth = 390
    const view = render(
      <PhoneActionsRegistry>
        <Header />
        <Published />
      </PhoneActionsRegistry>
    )
    view.rerender(
      <PhoneActionsRegistry>
        <Published />
      </PhoneActionsRegistry>
    )
    expect(screen.getByTestId('published')).toHaveTextContent('none')
  })

  it('renders no actions row without actions', () => {
    window.innerWidth = 1280
    render(<Header actions={[]} />)
    expect(
      document.querySelector('[data-slot="page-header-actions"]')
    ).toBeNull()
  })
})

describe('list headers on desktop', () => {
  function labelsAndTargets(actions: PageAction[]) {
    window.innerWidth = 1280
    render(<Header actions={actions} />)
    const row = document.querySelector<HTMLElement>(
      '[data-slot="page-header-actions"]'
    )!
    return Array.from(row.querySelectorAll<HTMLElement>('a, button')).map(
      (element) =>
        `${element.textContent || element.getAttribute('aria-label')} ${
          element.getAttribute('href') ?? ''
        }`.trim()
    )
  }

  it('keeps the Issues actions', () => {
    expect(
      labelsAndTargets([
        createIssueAction('issues'),
        openSearchAction('issues'),
      ])
    ).toEqual(['Search', 'New issue /issues/new'])
  })

  it('keeps the Goals actions', () => {
    expect(labelsAndTargets([createGoalAction('goals')])).toEqual([
      'New goal /goals/new',
    ])
  })
})
