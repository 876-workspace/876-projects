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
  it('filters settings navigation without treating future items as destinations', () => {
    usePathname.mockReturnValue('/settings')
    render(<SettingsNav groups={groups} />)
    const search = screen.getByRole('searchbox', { name: 'Search settings' })
    fireEvent.change(search, { target: { value: 'workspace teams' } })
    expect(screen.getByRole('link', { name: 'Teams' })).toHaveAttribute(
      'href',
      '/settings/teams'
    )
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
