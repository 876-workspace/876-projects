/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { NavGroupDefinition } from '@876/projects/shared/core/access/index'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/projects',
  useRouter: () => ({ push: vi.fn() }),
}))

import { ProjectsSidebar } from './projects-sidebar.js'

const navigation: NavGroupDefinition[] = [
  {
    key: 'workspace',
    entries: [
      {
        key: 'projects',
        title: 'Projects',
        href: '/projects',
        icon: 'projects',
      },
      { key: 'issues', title: 'Issues', href: '/issues', icon: 'issues' },
      { key: 'board', title: 'Board', href: '/board', icon: 'board' },
      { key: 'labels', title: 'Labels', href: '/labels', icon: 'labels' },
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

const baseProps = {
  navigation,
  user: { name: 'Taylor Jones', email: 'taylor@example.com', avatar: null },
  currentOrg: { id: 'org-1', name: 'Acme', slug: 'acme', role: 'Admin' },
  orgs: [
    { id: 'org-1', name: 'Acme', slug: 'acme', role: 'Admin' },
    { id: 'org-2', name: 'Globex', slug: 'globex', role: 'Member' },
  ],
  uiFeatures: {
    searchBar: true,
    themeSwitcher: true,
    globalAdd: true,
    appSwitcher: true,
    orgSwitcher: true,
  },
  notificationCount: 0,
  searchNavigation: [{ title: 'Projects', href: '/projects' }],
  createActions: [
    { label: 'Issue', href: '/issues/new' },
    { label: 'Project', href: '/projects/new' },
  ],
}

function renderSidebar(props = {}) {
  return render(<ProjectsSidebar {...baseProps} {...props} />)
}

afterEach(cleanup)

describe('ProjectsSidebar', () => {
  it('renders the host header action in the expanded desktop sidebar', () => {
    renderSidebar({ headerActions: <span>Hosted tools</span> })
    expect(screen.getByText('Hosted tools')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(screen.queryByText('Hosted tools')).not.toBeInTheDocument()
  })
  it('renders every entry with its label and href', () => {
    renderSidebar()

    const nav = screen.getByRole('navigation', { name: 'Projects navigation' })

    expect(within(nav).getByText('Issues')).toBeInTheDocument()
    expect(within(nav).getByRole('link', { name: 'Board' })).toHaveAttribute(
      'href',
      '/board'
    )
  })

  it('marks the current path as the current page', () => {
    renderSidebar()

    expect(screen.getByRole('link', { name: 'Projects' })).toHaveAttribute(
      'aria-current',
      'page'
    )
  })

  it('labels every group including the first', () => {
    renderSidebar()

    // The group label renders as plain text next to the same-titled link.
    expect(screen.getAllByText('Settings')).toHaveLength(2)
    expect(screen.getByText('Workspace')).toBeInTheDocument()
  })

  it('hides labels and keeps icon links when collapsed', () => {
    renderSidebar({ defaultCollapsed: true })

    const nav = screen.getByRole('navigation', { name: 'Projects navigation' })

    expect(within(nav).queryByText('Issues')).toBeNull()
    expect(within(nav).getAllByRole('link')).toHaveLength(5)
    expect(within(nav).getByRole('link', { name: 'Issues' })).toHaveAttribute(
      'title',
      'Issues'
    )
  })

  it('collapses when the toggle is pressed and persists the choice', async () => {
    const user = userEvent.setup()
    renderSidebar()

    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }))

    const nav = screen.getByRole('navigation', { name: 'Projects navigation' })
    expect(within(nav).queryByText('Issues')).toBeNull()
    expect(document.cookie).toContain('sidebar_state=false')
  })

  it('resolves a distinct rendered glyph for every entry', () => {
    renderSidebar()

    const nav = screen.getByRole('navigation', { name: 'Projects navigation' })
    const glyphs = within(nav)
      .getAllByRole('link')
      .map((link) =>
        Array.from(link.querySelectorAll('path'))
          .map((path) => path.getAttribute('d'))
          .join('|')
      )

    expect(new Set(glyphs).size).toBe(glyphs.length)
  })

  it('shows search in the sidebar when the flag is on', () => {
    renderSidebar()

    expect(screen.getByRole('button', { name: /search/i })).toBeInTheDocument()
  })

  it('hides search when the flag is off', () => {
    renderSidebar({
      uiFeatures: { ...baseProps.uiFeatures, searchBar: false },
    })

    expect(
      screen.queryByRole('button', { name: /search/i })
    ).not.toBeInTheDocument()
  })

  it('links notifications without a badge when read up', () => {
    renderSidebar()

    expect(screen.getByRole('link', { name: 'Notifications' })).toHaveAttribute(
      'href',
      '/notifications'
    )
    expect(
      document.querySelector('[data-slot="notification-badge"]')
    ).not.toBeInTheDocument()
  })

  it('shows the Triage link with a count only when a Team has triage', () => {
    const { rerender } = renderSidebar()
    expect(screen.queryByRole('link', { name: /^Triage/ })).not.toBeInTheDocument()
    rerender(<ProjectsSidebar {...baseProps} triageCount={0} />)
    expect(screen.getByRole('link', { name: 'Triage' })).toHaveAttribute('href', '/triage')
    expect(document.querySelector('[data-slot="triage-badge"]')).not.toBeInTheDocument()
    rerender(<ProjectsSidebar {...baseProps} triageCount={4} />)
    expect(screen.getByRole('link', { name: 'Triage, 4 waiting' })).toBeInTheDocument()
    expect(document.querySelector('[data-slot="triage-badge"]')).toHaveTextContent('4')
  })

  it('announces the unread count and caps the badge at 99+', () => {
    const { rerender } = renderSidebar({ notificationCount: 3 })

    expect(
      screen.getByRole('link', { name: 'Notifications, 3 unread' })
    ).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()

    rerender(<ProjectsSidebar {...baseProps} notificationCount={120} />)

    expect(screen.getByText('99+')).toBeInTheDocument()
  })

  it('shows the user and organization in the footer', () => {
    renderSidebar()

    expect(screen.getByText('Taylor Jones')).toBeInTheDocument()
    expect(screen.getByText('Acme · Admin')).toBeInTheDocument()
  })

  it('constrains the footer avatar with intrinsic dimensions', () => {
    renderSidebar({
      user: {
        name: 'Taylor Jones',
        email: 'taylor@example.com',
        avatar: 'https://example.com/avatar.png',
      },
    })

    const avatar = document.querySelector(
      'aside img[src="https://example.com/avatar.png"]'
    )
    expect(avatar).toHaveAttribute('width', '36')
    expect(avatar).toHaveAttribute('height', '36')
  })

  it('opens the account menu with orgs, install, and sign out', () => {
    renderSidebar()

    fireEvent.click(
      screen.getByRole('button', { name: 'Account: Taylor Jones' })
    )

    expect(
      screen.getByRole('menuitem', { name: 'Install app' })
    ).toHaveAttribute('href', '/install')
    expect(screen.getByRole('menuitem', { name: /Globex/ })).toBeInTheDocument()
    expect(
      screen.getByRole('menuitem', { name: 'Sign out' })
    ).toBeInTheDocument()
  })
})
