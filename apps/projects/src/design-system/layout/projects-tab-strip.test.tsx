/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/projects/p1/plans',
}))

import { ProjectsTabStrip } from './projects-tab-strip'

const tabs = [
  { label: 'Overview', href: '/projects/p1', exact: true },
  { label: 'Activity', href: '/projects/p1/activity' },
  { label: 'Plans', href: '/projects/p1/plans' },
]

afterEach(cleanup)

describe('ProjectsTabStrip', () => {
  it('links every section and marks the current route', () => {
    render(<ProjectsTabStrip tabs={tabs} />)

    expect(screen.getByRole('link', { name: 'Activity' })).toHaveAttribute(
      'href',
      '/projects/p1/activity'
    )
    expect(screen.getByRole('link', { name: 'Plans' })).toHaveAttribute(
      'aria-current',
      'page'
    )
  })

  it('matches the index tab exactly, not by prefix', () => {
    render(<ProjectsTabStrip tabs={tabs} />)

    expect(screen.getByRole('link', { name: 'Overview' })).not.toHaveAttribute(
      'aria-current',
      'page'
    )
  })
})
