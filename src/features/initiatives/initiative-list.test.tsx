// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/initiatives',
  useSearchParams: () => new URLSearchParams('health=at-risk&cursor=p1'),
}))

import { makeInitiative, makeRollup } from './fixtures'
import { InitiativeList } from './initiative-list'
import { InitiativeFilterBar } from './initiative-filter-bar'
import { INITIATIVE_STATUS_VIEWS } from './initiative-filters'

afterEach(cleanup)

describe('InitiativeList DataTable desktop and phone rows', () => {

  it('shows No progress data rather than 0%', () => {
    const item = makeInitiative()
    const { container } = render(
      <InitiativeList
        groups={[{ key: 'all', label: 'Initiatives', items: [item] }]}
        rollups={new Map([[item.id, makeRollup({ percentage: null })]])}
        owners={{}}
        teams={{}}
      />
    )
    const table = screen.getByRole('table')
    expect(within(table).getByText('No progress data')).toBeInTheDocument()
    expect(within(table).queryByText('0%')).toBeNull()

    const phoneRow = container.querySelector(
      '[data-slot="data-table-rows"] li.ds-mrow'
    )!
    expect(phoneRow.querySelector('.ds-mrow-meta')).toHaveTextContent(
      'No progress data'
    )
  })
})

it('presents the Initiative status views in its heading, without tabs', () => {
  render(
    <InitiativeFilterBar
      sections={[{ label: 'Status', views: INITIATIVE_STATUS_VIEWS }]}
      filters={[]}
      display={[]}
      search=""
    />
  )
  expect(
    screen.getByRole('heading', { name: 'Initiatives: Active' })
  ).toBeVisible()
  expect(screen.queryByRole('tablist')).toBeNull()
  expect(screen.queryByRole('navigation')).toBeNull()
  fireEvent.click(
    screen.getByRole('button', { name: 'Change initiatives view' })
  )
  for (const name of [
    'All initiatives',
    'Proposed',
    'Planned',
    'Active',
    'Completed',
    'Canceled',
  ])
    expect(screen.getByRole('menuitem', { name })).toBeInTheDocument()
  expect(
    screen.getByRole('menuitem', { name: 'All initiatives' })
  ).toHaveAttribute('href', '/initiatives?health=at-risk&status=all')
})
