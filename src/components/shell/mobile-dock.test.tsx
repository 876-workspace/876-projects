/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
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
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { usePathname, push } = vi.hoisted(() => ({
  usePathname: vi.fn(),
  push: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname,
  useRouter: () => ({ push }),
}))

import {
  MobileDock,
  dockLabel,
  phoneBackTarget,
  splitDockEntries,
} from './mobile-dock.js'
import { ShellChromeProvider } from './shell-chrome.js'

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

function renderDock(
  pathname: string,
  nav: readonly NavGroupDefinition[] = navigation
) {
  usePathname.mockReturnValue(pathname)
  return render(<MobileDock navigation={nav} />)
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

describe('phoneBackTarget', () => {
  it('returns null on top-level screens', () => {
    expect(phoneBackTarget('/', navigation)).toBeNull()
    expect(phoneBackTarget('/projects', navigation)).toBeNull()
    expect(phoneBackTarget('/issues', navigation)).toBeNull()
    expect(phoneBackTarget('/reports', navigation)).toBeNull()
  })

  it('navigates Settings index back to Home and settings pages back to Settings', () => {
    expect(phoneBackTarget('/settings', navigation)).toEqual({
      href: '/',
      label: 'Home',
    })
    expect(phoneBackTarget('/settings/notifications', navigation)).toEqual({
      href: '/settings',
      label: 'Settings',
    })
    expect(
      phoneBackTarget('/settings/integrations/github', navigation)
    ).toEqual({
      href: '/settings',
      label: 'Settings',
    })
    expect(phoneBackTarget('/settings/teams/team_1', navigation)).toEqual({
      href: '/settings/teams',
      label: 'Teams',
    })
  })

  it('navigates pushed record screens back to their root destination', () => {
    expect(phoneBackTarget('/projects/proj_1', navigation)).toEqual({
      href: '/projects',
      label: 'Projects',
    })
    expect(phoneBackTarget('/issues/PROJ-185', navigation)).toEqual({
      href: '/issues',
      label: 'Issues',
    })
    expect(phoneBackTarget('/runs/run_1', navigation)).toEqual({
      href: '/runs',
      label: 'Runs',
    })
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

describe('MobileDock', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows four main tabs, More, and a separate round Search button inside the floating dock bar', () => {
    renderDock('/projects')

    const nav = dockNav()
    expect(nav).toHaveClass('ds-dock')
    expect(nav.parentElement).toHaveClass('ds-dock-bar', 'md:hidden')
    expect(tabNames()).toEqual(['Home', 'My Work', 'Projects', 'Issues'])
    expect(screen.getByRole('button', { name: 'More' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Search' })).toBeVisible()
    expect(
      screen.queryByRole('navigation', { name: 'More destinations' })
    ).not.toBeInTheDocument()
  })

  it('keeps the same tab bar inside Settings and shows a round back button', () => {
    renderDock('/settings/notifications')

    expect(tabNames()).toEqual(['Home', 'My Work', 'Projects', 'Issues'])
    expect(screen.getByRole('button', { name: 'More' })).toHaveAttribute(
      'data-active',
      'true'
    )
    expect(
      screen.getByRole('link', { name: 'Back to Settings' })
    ).toHaveAttribute('href', '/settings')
  })

  it('marks the active tab with aria-current', () => {
    renderDock('/issues/PROJ-185')

    expect(screen.getByRole('link', { name: 'Issues' })).toHaveAttribute(
      'aria-current',
      'page'
    )
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute(
      'aria-current'
    )
    expect(
      screen.getByRole('link', { name: 'Back to Issues' })
    ).toHaveAttribute('href', '/issues')
  })

  it('renders red count badges for waiting items and hides zeroes', () => {
    usePathname.mockReturnValue('/')
    render(
      <MobileDock
        navigation={navigation}
        badges={{ issues: 5, projects: 0 }}
        notificationCount={2}
        triageCount={3}
      />
    )

    expect(within(dockNav()).getAllByLabelText('5 waiting')).toHaveLength(2)
    expect(within(dockNav()).queryByLabelText('0 waiting')).toBeNull()
  })

  it('lists remaining destinations in the More sheet as plain sidebar-style navigation', async () => {
    const user = userEvent.setup()
    usePathname.mockReturnValue('/reports')
    render(
      <ShellChromeProvider
        value={{
          user: {
            name: 'Alex Example',
            email: 'alex@example.org',
            avatar: null,
          },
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
        }}
      >
        <MobileDock navigation={navigation} />
      </ShellChromeProvider>
    )

    await user.click(screen.getByRole('button', { name: 'More' }))

    const dialog = await screen.findByRole('dialog')
    expect(
      dialog.querySelector('[data-slot="destination-icon"]')
    ).not.toBeInTheDocument()
    expect(
      dialog.querySelector('[data-slot="grouped-list"]')
    ).not.toBeInTheDocument()
    expect(
      within(dialog).getByRole('link', { name: 'Reports' })
    ).toHaveAttribute('aria-current', 'page')
    expect(
      within(dialog).getByRole('link', { name: 'Settings' })
    ).not.toHaveAttribute('aria-current')
    expect(
      within(dialog).getByRole('link', { name: /Triage/ })
    ).toHaveAttribute('href', '/triage')
    expect(
      within(dialog).getByRole('link', { name: /Notifications/ })
    ).toHaveAttribute('href', '/notifications')
    expect(
      within(dialog).getByRole('button', { name: 'Open account' })
    ).toBeVisible()
  })

  it('searches destinations with plain neutral icons and navigates on select', async () => {
    const user = userEvent.setup()
    renderDock('/')

    await user.click(screen.getByRole('button', { name: 'Search' }))

    const dialog = await screen.findByRole('dialog')
    expect(
      dialog.querySelector('[data-slot="destination-icon"]')
    ).not.toBeInTheDocument()

    const input = within(dialog).getByRole('searchbox', {
      name: 'Search Projects',
    })
    await user.type(input, 'Reports')
    await user.click(within(dialog).getByRole('button', { name: 'Reports' }))

    expect(push).toHaveBeenCalledWith('/reports')
    cleanup()
  })

  it('closes the More sheet when a destination is chosen and tolerates unknown icon keys', async () => {
    const user = userEvent.setup()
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
    renderDock('/projects', navWithUnknownIcon)

    await user.click(screen.getByRole('button', { name: 'More' }))
    const moreNav = await screen.findByRole('navigation', {
      name: 'More destinations',
    })
    const reports = within(moreNav).getByRole('link', { name: 'Reports' })
    const mystery = within(moreNav).getByRole('link', { name: 'Mystery' })
    expect(mystery).toHaveAttribute('href', '/mystery')
    expect(reports.compareDocumentPosition(mystery)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    )

    await user.click(mystery)
    expect(
      screen.queryByRole('navigation', { name: 'More destinations' })
    ).not.toBeInTheDocument()
  })

  it('makes every resolved Projects navigation entry reachable across the dock and More sheet', async () => {
    const user = userEvent.setup()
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

    renderDock('/issues', resolved)
    await user.click(screen.getByRole('button', { name: 'More' }))

    const moreNav = await screen.findByRole('navigation', {
      name: 'More destinations',
    })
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
        within(moreNav).getByRole('link', { name: entry.title })
      ).toHaveAttribute('href', entry.href)
    }
  })

  it('omits Triage from Activity when navigation already includes /triage', async () => {
    const user = userEvent.setup()
    const navWithTriage: NavGroupDefinition[] = [
      ...navigation,
      {
        key: 'inbox',
        label: 'Inbox',
        entries: [
          { key: 'triage', title: 'Triage', href: '/triage', icon: 'triage' },
        ],
      },
    ]
    usePathname.mockReturnValue('/')
    render(<MobileDock navigation={navWithTriage} triageCount={4} />)

    await user.click(screen.getByRole('button', { name: 'More' }))
    const moreNav = await screen.findByRole('navigation', {
      name: 'More destinations',
    })

    expect(
      within(moreNav).getAllByRole('link', { name: /Triage/ })
    ).toHaveLength(1)
    const activity = within(moreNav).getByRole('region', { name: 'Activity' })
    expect(within(activity).queryByRole('link', { name: /Triage/ })).toBeNull()
    expect(
      within(activity).getByRole('link', { name: /Notifications/ })
    ).toHaveAttribute('href', '/notifications')
  })

  it('drops the Activity heading and section when navigation already covers its entries', async () => {
    const user = userEvent.setup()
    const navWithActivity: NavGroupDefinition[] = [
      ...navigation,
      {
        key: 'inbox',
        label: 'Inbox',
        entries: [
          { key: 'triage', title: 'Triage', href: '/triage', icon: 'triage' },
          {
            key: 'notifications',
            title: 'Notifications',
            href: '/notifications',
            icon: 'notifications',
          },
        ],
      },
    ]
    usePathname.mockReturnValue('/')
    render(
      <MobileDock
        navigation={navWithActivity}
        triageCount={2}
        notificationCount={5}
      />
    )

    await user.click(screen.getByRole('button', { name: 'More' }))
    const moreNav = await screen.findByRole('navigation', {
      name: 'More destinations',
    })

    expect(
      within(moreNav).queryByRole('heading', { name: 'Activity' })
    ).toBeNull()
    expect(
      within(moreNav).queryByRole('region', { name: 'Activity' })
    ).toBeNull()
    expect(
      within(moreNav).getAllByRole('link', { name: /Triage/ })
    ).toHaveLength(1)
    expect(
      within(moreNav).getAllByRole('link', { name: /Notifications/ })
    ).toHaveLength(1)
  })
})
