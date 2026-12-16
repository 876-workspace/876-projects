// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { FleetTabs } from './fleet-tabs'

vi.mock('next/navigation', () => ({ usePathname: () => '/fleet/usage' }))

it('lists only the pages whose module is on', () => {
  render(<FleetTabs modules={['delivery', 'usage-dashboards']} />)
  expect(screen.getByRole('link', { name: 'Usage' })).toBeTruthy()
  expect(screen.queryByRole('link', { name: 'Machines' })).toBeNull()
  expect(screen.queryByRole('link', { name: 'Queue' })).toBeNull()
})
