/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const { usePathname } = vi.hoisted(() => ({
  usePathname: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname,
}))

import { SettingsNav } from '@/app/(app)/settings/_components/settings-nav'
import type { SettingsNavGroup } from '@/app/(app)/settings/_lib/settings-nav'
import { ShellChromeProvider } from './shell-chrome.js'

const groups: SettingsNavGroup[] = [
  {
    label: 'Personal',
    items: [
      {
        label: 'Notifications',
        icon: 'preferences',
        availability: 'available',
        href: '/settings/notifications',
      },
    ],
  },
  {
    label: 'Workspace',
    items: [
      {
        label: 'Teams',
        icon: 'teams',
        availability: 'available',
        href: '/settings/teams',
      },
      {
        label: 'Categories',
        icon: 'categories',
        availability: 'planned',
      },
    ],
  },
]

describe('SettingsNav', () => {
  it('renders inset grouped lists with solid destination icons and an account card on /settings', () => {
    usePathname.mockReturnValue('/settings')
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
          notificationCount: 0,
          triageCount: null,
        }}
      >
        <SettingsNav groups={groups} />
      </ShellChromeProvider>
    )

    const nav = screen.getByRole('navigation', { name: 'Settings' })
    expect(nav).toHaveAttribute('data-settings-view', 'index')
    expect(nav).not.toHaveClass('max-md:hidden')
    expect(
      within(nav).getByRole('heading', { level: 1, name: 'Settings' })
    ).toBeInTheDocument()
    expect(
      within(nav).getByRole('button', { name: 'Open account' })
    ).toBeInTheDocument()
    expect(nav.querySelector('[data-slot="grouped-list"]')).toBeInTheDocument()
    expect(nav.querySelectorAll('[data-slot="destination-icon"]')).toHaveLength(
      3
    )
    expect(within(nav).getByRole('link', { name: 'Teams' })).toHaveAttribute(
      'href',
      '/settings/teams'
    )
    expect(within(nav).getByText('Planned')).toBeInTheDocument()
  })

  it('filters settings navigation without treating future items as destinations', () => {
    usePathname.mockReturnValue('/settings')
    render(<SettingsNav groups={groups} />)
    const search = screen.getByRole('searchbox', { name: 'Search settings' })
    fireEvent.change(search, { target: { value: 'workspace teams' } })
    expect(screen.getByRole('link', { name: 'Teams' })).toHaveAttribute('href', '/settings/teams')
    expect(screen.queryByText('Categories')).toBeNull()
    fireEvent.change(search, { target: { value: 'categories' } })
    expect(screen.getByText('No settings match your search.')).toBeVisible()
  })

  it('hides on phone and marks the active destination on settings subpages', () => {
    usePathname.mockReturnValue('/settings/teams')
    render(<SettingsNav groups={groups} />)

    const nav = screen.getByRole('navigation', { name: 'Settings' })
    expect(nav).toHaveAttribute('data-settings-view', 'subpage')
    expect(nav).toHaveClass('max-md:hidden')
    expect(nav).toHaveClass(
      'md:[--console-list-icon:24px]',
      'md:[--console-list-row:40px]'
    )
    expect(within(nav).getByRole('link', { name: 'Teams' })).toHaveAttribute(
      'aria-current',
      'page'
    )
    expect(
      within(nav).getByRole('link', { name: 'Notifications' })
    ).not.toHaveAttribute('aria-current')
  })
})
