import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/issues/PROJ-388',
  useSearchParams: () => new URLSearchParams(),
}))

import { IssueTabs } from './issue-tabs.js'

describe('IssueTabs', () => {
  it('hides the Runs route from users without permission', () => {
    render(<IssueTabs issueRef="PROJ-388" canViewDelivery={false} />)

    expect(screen.queryAllByRole('link', { name: 'Runs' })).toHaveLength(0)
  })
})
