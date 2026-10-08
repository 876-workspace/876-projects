import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/issues/PROJ-388',
}))

import { IssueTabs } from './issue-tabs'

describe('IssueTabs', () => {
  it('links each section to its own issue route', () => {
    render(<IssueTabs issueRef="PROJ-388" commentCount={3} canViewDelivery />)

    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'href',
      '/issues/PROJ-388'
    )
    expect(screen.getByRole('link', { name: 'Delivery' })).toHaveAttribute(
      'href',
      '/issues/PROJ-388/delivery'
    )
    expect(screen.getByRole('link', { name: /Discussion.*3/ })).toHaveAttribute(
      'href',
      '/issues/PROJ-388/discussion'
    )
    expect(screen.getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'aria-current',
      'page'
    )
  })

  it('hides the Delivery route from users without permission', () => {
    render(
      <IssueTabs issueRef="PROJ-388" commentCount={0} canViewDelivery={false} />
    )

    expect(
      screen.queryByRole('link', { name: 'Delivery' })
    ).not.toBeInTheDocument()
  })
})
