import '@testing-library/jest-dom/vitest'
import { render, screen, within } from '@testing-library/react'
import type { NavGroupDefinition } from '@876/core/access'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/projects',
}))

import { TabBar } from './tab-bar'

const navigation: NavGroupDefinition[] = [
  {
    key: 'main',
    label: 'Main',
    entries: [
      { key: 'home', title: 'Home', href: '/', icon: 'dashboard' },
      {
        key: 'projects',
        title: 'Projects',
        href: '/projects',
        icon: 'projects',
      },
      {
        key: 'milestones',
        title: 'Milestones',
        href: '/milestones',
        icon: 'milestones',
      },
      { key: 'cycles', title: 'Cycles', href: '/cycles', icon: 'cycles' },
      { key: 'issues', title: 'Issues', href: '/issues', icon: 'issues' },
    ],
  },
]

function renderTabBar() {
  render(
    <TabBar
      navigation={navigation}
      more={<button type="button">More</button>}
    />
  )
  return screen.getByRole('navigation', { name: 'Tabs' })
}

describe('TabBar', () => {
  it('keeps the first four destinations with More as the fifth slot', () => {
    const nav = renderTabBar()

    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute(
      'href',
      '/'
    )
    expect(within(nav).getByRole('link', { name: 'Projects' })).toHaveAttribute(
      'href',
      '/projects'
    )
    expect(
      within(nav).getByRole('link', { name: 'Milestones' })
    ).toHaveAttribute('href', '/milestones')
    expect(within(nav).getByRole('link', { name: 'Cycles' })).toHaveAttribute(
      'href',
      '/cycles'
    )
    expect(
      within(nav).queryByRole('link', { name: 'Issues' })
    ).not.toBeInTheDocument()
    expect(
      within(nav).getByRole('button', { name: 'More' })
    ).toBeInTheDocument()
  })

  it('marks the current destination as the current page', () => {
    const nav = renderTabBar()

    expect(within(nav).getByRole('link', { name: 'Projects' })).toHaveAttribute(
      'aria-current',
      'page'
    )
    expect(within(nav).getByRole('link', { name: 'Home' })).not.toHaveAttribute(
      'aria-current'
    )
  })

  it('floats above the bottom safe area instead of docking to the edge', () => {
    const nav = renderTabBar()

    expect(nav.className).toContain('fixed')
    expect(nav.className).toContain(
      'bottom-[var(--projects-mobile-tabbar-bottom)]'
    )
    expect(nav.className).toContain(
      'px-[var(--projects-mobile-tabbar-inline-inset)]'
    )
    expect(nav.className).not.toContain('bottom-0')
    expect(nav.className).not.toContain('border-t')
  })

  it('renders the tabs inside a rounded bordered pill', () => {
    const nav = renderTabBar()
    const pill = nav.firstElementChild

    expect(pill).toHaveClass('tab-bar')
    expect(pill).toHaveClass('border')
    expect(pill?.className).toContain(
      'rounded-[var(--projects-mobile-tabbar-radius)]'
    )
  })
})
