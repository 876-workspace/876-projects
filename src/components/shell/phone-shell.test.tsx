/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import type { ReactNode } from 'react'
import {
  PROJECTS_NAVIGATION,
  PROJECTS_PERMISSION_CATALOG,
} from '@876/projects/product'
import {
  resolveNavigation,
  type NavGroupDefinition,
} from '@876/projects/shared/core/access/index'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { usePathname, push } = vi.hoisted(() => ({
  usePathname: vi.fn(),
  push: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname,
  useRouter: () => ({ push, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

import { ActionCommandsProvider } from '@/design-system/adaptive/actions/action-commands'
import { PhoneActionsRegistry } from '@/design-system/adaptive/actions/phone-actions'
import { PageChromeProvider } from '@/design-system/adaptive/shell/page-chrome'

import {
  activityGroup,
  dockLabel,
  PhoneShell,
  splitDockEntries,
} from './phone-shell.js'
import { ShellChromeProvider, type ShellChrome } from './shell-chrome.js'

const navigation: NavGroupDefinition[] = [
  {
    key: 'work',
    entries: [
      { key: 'dashboard', title: 'Home', href: '/', icon: 'dashboard' },
      { key: 'my-work', title: 'My Work', href: '/my-work', icon: 'my-work' },
      { key: 'time', title: 'Time', href: '/time', icon: 'time' },
    ],
  },
  {
    key: 'plan',
    entries: [
      {
        key: 'projects',
        title: 'Projects',
        href: '/projects',
        icon: 'projects',
      },
      { key: 'docs', title: 'Docs', href: '/docs', icon: 'forms' },
      { key: 'goals', title: 'Goals', href: '/goals', icon: 'goals' },
    ],
  },
  {
    key: 'track',
    entries: [
      { key: 'delivery', title: 'Runs', href: '/runs', icon: 'delivery' },
      { key: 'issues', title: 'Issues', href: '/issues', icon: 'issues' },
      { key: 'board', title: 'Board', href: '/board', icon: 'board' },
    ],
  },
  {
    key: 'insights',
    entries: [
      { key: 'reports', title: 'Reports', href: '/reports', icon: 'reports' },
    ],
  },
  {
    key: 'settings',
    entries: [
      {
        key: 'settings',
        title: 'Settings',
        href: '/settings',
        icon: 'settings',
      },
    ],
  },
]

const CHROME: ShellChrome = {
  user: { name: 'Alex Example', email: 'alex@example.org', avatar: null },
  userRole: 'owner',
  currentOrg: { id: 'org_1', name: '876 Workspace', slug: '876' },
  orgs: [{ id: 'org_1', name: '876 Workspace', slug: '876' }],
  apps: [],
  uiFeatures: {
    searchBar: true,
    themeSwitcher: true,
    globalAdd: false,
    appSwitcher: false,
    orgSwitcher: false,
  },
  notificationCount: 4,
  triageCount: 1,
}

function Providers({
  chrome = null,
  children,
}: {
  chrome?: ShellChrome | null
  children: ReactNode
}) {
  const tree = (
    <ActionCommandsProvider>
      <PhoneActionsRegistry>
        <PageChromeProvider>{children}</PageChromeProvider>
      </PhoneActionsRegistry>
    </ActionCommandsProvider>
  )
  return chrome ? (
    <ShellChromeProvider value={chrome}>{tree}</ShellChromeProvider>
  ) : (
    tree
  )
}

function renderShell(
  pathname: string,
  props: Partial<Parameters<typeof PhoneShell>[0]> & {
    chrome?: ShellChrome | null
  } = {}
) {
  const { chrome = null, ...rest } = props
  usePathname.mockReturnValue(pathname)
  return render(
    <Providers chrome={chrome}>
      <PhoneShell navigation={navigation} {...rest} />
    </Providers>
  )
}

function dockNav() {
  return screen.getByRole('navigation', {
    name: 'Projects navigation',
    hidden: true,
  })
}

function tabNames(): string[] {
  return within(dockNav())
    .getAllByRole('link', { hidden: true })
    .map((link) => link.textContent ?? '')
}

async function openMore() {
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'More', hidden: true }))
  return {
    user,
    more: await screen.findByRole('navigation', {
      name: 'More destinations',
    }),
  }
}

describe('splitDockEntries', () => {
  it('pins Home, My Work, Projects, and Issues and leaves the rest for More', () => {
    const { tabs, remaining } = splitDockEntries(navigation)

    expect(tabs.map((entry) => entry.title)).toEqual([
      'Home',
      'My Work',
      'Projects',
      'Issues',
    ])
    expect(
      remaining.flatMap((group) => group.entries.map((entry) => entry.title))
    ).toEqual(['Time', 'Docs', 'Goals', 'Runs', 'Board', 'Reports', 'Settings'])
    expect(remaining.map((group) => group.label)).toEqual([
      'Work',
      'Plan',
      'Track',
      'Insights',
      'Settings',
    ])
  })

  it('fills up to four tabs in navigation order when a preferred entry is absent', () => {
    const restricted = navigation.map((group) => ({
      ...group,
      entries: group.entries.filter(
        (entry) => entry.key !== 'my-work' && entry.key !== 'issues'
      ),
    }))
    const { tabs } = splitDockEntries(restricted)

    expect(tabs.map((entry) => entry.title)).toEqual([
      'Home',
      'Projects',
      'Time',
      'Docs',
    ])
  })

  it('keeps PROJECTS_NAVIGATION phone tabs and More items unchanged without a primary group', () => {
    const { tabs, remaining } = splitDockEntries(PROJECTS_NAVIGATION)

    expect(tabs.map((entry) => entry.key)).toEqual([
      'dashboard',
      'my-work',
      'projects',
      'issues',
    ])

    const remainingKeys = remaining.flatMap((group) =>
      group.entries.map((entry) => entry.key)
    )
    expect(remainingKeys).toEqual(
      expect.arrayContaining([
        'time',
        'delivery-library',
        'board',
        'labels',
        'members',
      ])
    )
    expect(remaining.map((group) => group.key)).not.toContain('primary')
  })
})

describe('dockLabel', () => {
  const entry = (key: string, title: string) => ({
    key,
    title,
    href: '/x',
    icon: 'settings',
  })

  it('uses short labels for known keys', () => {
    expect(dockLabel(entry('dashboard', 'Dashboard'))).toBe('Home')
    expect(dockLabel(entry('delivery', 'Delivery Runs'))).toBe('Runs')
  })

  it('keeps short titles and shortens long unknown titles cleanly', () => {
    expect(dockLabel(entry('docs', 'Docs'))).toBe('Docs')
    expect(dockLabel(entry('custom', 'Engineering Operations'))).toBe(
      'Engineeri'
    )
  })
})

describe('activityGroup', () => {
  it('adds Triage and Notifications with their counts when navigation lacks them', () => {
    const group = activityGroup({
      navigation,
      pathname: '/triage',
      notificationCount: 2,
      triageCount: 3,
    })
    expect(group?.entries.map((entry) => [entry.title, entry.current])).toEqual(
      [
        ['Triage (3)', true],
        ['Notifications (2)', false],
      ]
    )
  })

  it('leaves out Triage when no team has it on, and the group when nothing is left', () => {
    const withNotifications: NavGroupDefinition[] = [
      ...navigation,
      {
        key: 'inbox',
        entries: [
          {
            key: 'notifications',
            title: 'Notifications',
            href: '/notifications',
            icon: 'notifications',
          },
        ],
      },
    ]
    expect(
      activityGroup({
        navigation: withNotifications,
        pathname: '/',
        notificationCount: 0,
        triageCount: null,
      })
    ).toBeNull()
  })
})

describe('PhoneShell', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.innerWidth = 390
  })
  afterEach(cleanup)

  it('shows four main tabs, More and a separate round Search button in the dock bar', () => {
    renderShell('/projects', { showSearch: true })

    const nav = dockNav()
    expect(nav).toHaveClass('ds-dock')
    expect(nav.parentElement).toHaveClass('ds-dock-bar')
    expect(tabNames()).toEqual(['Home', 'My Work', 'Projects', 'Issues'])
    expect(
      screen.getByRole('button', { name: 'More', hidden: true })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Search', hidden: true })
    ).toBeInTheDocument()
  })

  it('draws the one top bar with a back to Settings inside Settings', () => {
    renderShell('/settings/notifications')

    expect(tabNames()).toEqual(['Home', 'My Work', 'Projects', 'Issues'])
    expect(
      screen.getByRole('button', { name: 'More', hidden: true })
    ).toHaveAttribute('data-active', 'true')
    expect(
      screen.getByRole('link', { name: 'Back to Settings', hidden: true })
    ).toHaveAttribute('href', '/settings')
    expect(document.querySelector('[data-slot="topbar"]')).toHaveAttribute(
      'data-topbar',
      'pushed-page'
    )
  })

  it('marks the active tab and gives a record a back to its list', () => {
    renderShell('/issues/PROJ-185')

    expect(
      within(dockNav()).getByRole('link', { name: 'Issues', hidden: true })
    ).toHaveAttribute('aria-current', 'page')
    expect(
      within(dockNav()).getByRole('link', { name: 'Home', hidden: true })
    ).not.toHaveAttribute('aria-current')
    expect(
      screen.getByRole('link', { name: 'Back to Issues', hidden: true })
    ).toHaveAttribute('href', '/issues')
  })

  it('renders count badges for waiting items and hides zeroes', () => {
    renderShell('/', { badges: { issues: 5, projects: 0 } })

    expect(within(dockNav()).getAllByLabelText('5 waiting')).toHaveLength(1)
    expect(within(dockNav()).queryByLabelText('0 waiting')).toBeNull()
  })

  it('puts the create actions in the top bar when global add is on', () => {
    renderShell('/', {
      globalAdd: true,
      createActions: [
        { label: 'Issue', href: '/issues/new' },
        { label: 'Project', href: '/projects/new' },
      ],
    })

    expect(
      screen.getByRole('link', { name: 'New issue', hidden: true })
    ).toHaveAttribute('href', '/issues/new')
    expect(
      screen.getByRole('button', { name: 'More actions', hidden: true })
    ).toBeInTheDocument()
  })

  it('shows no create action when global add is off', () => {
    renderShell('/', {
      createActions: [{ label: 'Issue', href: '/issues/new' }],
    })
    expect(
      screen.queryByRole('link', { name: 'New issue', hidden: true })
    ).toBeNull()
  })

  it('puts the status in the top bar on lists and leaves it off records', () => {
    const status = <span data-testid="usage">ring</span>
    renderShell('/issues', { status })
    expect(
      screen.getByTestId('usage').closest('[data-slot="topbar-status"]')
    ).not.toBeNull()
    cleanup()
    renderShell('/issues/PROJ-1', { status })
    expect(screen.queryByTestId('usage')).toBeNull()
  })

  it('lists the remaining destinations, Activity and the account row in More', async () => {
    renderShell('/reports', { chrome: CHROME })
    const { more } = await openMore()

    expect(within(more).getByRole('link', { name: 'Reports' })).toHaveAttribute(
      'aria-current',
      'page'
    )
    expect(
      within(more).getByRole('link', { name: 'Settings' })
    ).not.toHaveAttribute('aria-current')
    expect(within(more).getByRole('link', { name: /Triage/ })).toHaveAttribute(
      'href',
      '/triage'
    )
    expect(
      within(more).getByRole('link', { name: /Notifications/ })
    ).toHaveAttribute('href', '/notifications')
    expect(
      within(more).getByRole('button', { name: 'Open account' })
    ).toBeVisible()
  })

  it('opens the account sheet from More', async () => {
    renderShell('/', { chrome: CHROME })
    const { user, more } = await openMore()

    await user.click(within(more).getByRole('button', { name: 'Open account' }))

    expect(
      await screen.findByRole('dialog', { name: 'Alex Example' })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeVisible()
  })

  it('searches destinations and navigates on select', async () => {
    const user = userEvent.setup()
    renderShell('/', { showSearch: true })

    await user.click(
      screen.getByRole('button', { name: 'Search', hidden: true })
    )
    const dialog = await screen.findByRole('dialog')
    const input = within(dialog).getByRole('searchbox', {
      name: 'Search Projects',
    })
    await user.type(input, 'Reports')
    await user.click(within(dialog).getByRole('button', { name: 'Reports' }))

    expect(push).toHaveBeenCalledWith('/reports')
  })

  it('closes More when a destination is chosen and tolerates unknown icon keys', async () => {
    const navWithUnknownIcon: NavGroupDefinition[] = [
      ...navigation,
      {
        key: 'extra',
        label: 'Extra',
        entries: [
          {
            key: 'mystery',
            title: 'Mystery',
            href: '/mystery',
            icon: 'no-such-icon',
          },
        ],
      },
    ]
    renderShell('/projects', { navigation: navWithUnknownIcon })
    const { user, more } = await openMore()
    const mystery = within(more).getByRole('link', { name: 'Mystery' })
    expect(mystery).toHaveAttribute('href', '/mystery')

    await user.click(mystery)
    expect(
      screen.queryByRole('navigation', { name: 'More destinations' })
    ).not.toBeInTheDocument()
  })

  it('makes every resolved Projects navigation entry reachable across the dock and More', async () => {
    const resolved = resolveNavigation(PROJECTS_NAVIGATION, {
      subject: { userId: 'user_1' },
      modules: [
        'projects',
        'issues',
        'goals',
        'cycles',
        'calendar',
        'time-tracking',
        'reports',
        'delivery',
        'automation',
        'integrations',
        'documentation',
        'project-finance',
        'client-portal',
        'custom-data',
      ],
      permissions: PROJECTS_PERMISSION_CATALOG.permissions.map(
        ({ key }) => key
      ),
      features: [],
      experiments: {},
    })

    renderShell('/issues', { navigation: resolved })
    const { more } = await openMore()
    const { tabs, remaining } = splitDockEntries(resolved)

    for (const tab of tabs) {
      expect(
        within(dockNav()).getByRole('link', {
          name: dockLabel(tab),
          hidden: true,
        })
      ).toHaveAttribute('href', tab.href)
    }
    for (const entry of remaining.flatMap((group) => group.entries)) {
      expect(
        within(more).getByRole('link', { name: entry.title })
      ).toHaveAttribute('href', entry.href)
    }
  })
})
