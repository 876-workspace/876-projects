import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/issues/PROJ-388',
}))

import { IssueTabs } from './issue-tabs.js'

describe('IssueTabs', () => {
  it('links each section to its own issue route', () => {
    render(<IssueTabs issueRef="PROJ-388" commentCount={3} canViewDelivery />)

    expect(screen.getAllByRole('link', { name: 'Overview' })).toHaveLength(2)
    expect(
      screen.getAllByRole('link', { name: 'Overview' })[0]
    ).toHaveAttribute('href', '/issues/PROJ-388')
    expect(screen.getAllByRole('link', { name: 'Delivery' })).toHaveLength(2)
    expect(
      screen.getAllByRole('link', { name: 'Delivery' })[0]
    ).toHaveAttribute('href', '/issues/PROJ-388/delivery')
    expect(
      screen.getAllByRole('link', { name: /Comments.*3/ })[0]
    ).toHaveAttribute('href', '/issues/PROJ-388/discussion')
    expect(
      screen.getAllByRole('link', { name: 'Overview' })[0]
    ).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: /More/ })).toBeInTheDocument()
  })

  it('hides the Delivery route from users without permission', () => {
    render(
      <IssueTabs issueRef="PROJ-388" commentCount={0} canViewDelivery={false} />
    )

    expect(screen.queryAllByRole('link', { name: 'Delivery' })).toHaveLength(0)
  })
})
