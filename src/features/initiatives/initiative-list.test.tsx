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

const NOW = 1_700_000_000 + 3 * 86_400

describe('InitiativeList DataTable desktop and phone rows', () => {
  it('renders desktop columns and phone roles with link, meta and trailing badge', () => {
    const item = makeInitiative({ health: 'at-risk', status: 'active' })
    const { container } = render(
      <InitiativeList
        groups={[{ key: 'all', label: 'Initiatives', items: [item] }]}
        rollups={
          new Map([
            [
              item.id,
              makeRollup({
                percentage: 42,
                activeProjectsHealth: {
                  onTrack: 1,
                  atRisk: 1,
                  offTrack: 0,
                  noUpdate: 0,
                },
              }),
            ],
          ])
        }
        latestUpdate={new Map([[item.id, 1_700_000_000]])}
        owners={{ user_1: 'Ada Lovelace' }}
        teams={{}}
        now={NOW}
      />
    )

    const table = screen.getByRole('table')
    expect(
      within(table).getByRole('link', { name: item.name })
    ).toHaveAttribute('href', '/initiatives/ini_1')
    expect(within(table).getByText('At risk')).toBeInTheDocument()
    expect(within(table).getByText('Active')).toBeInTheDocument()
    expect(within(table).getByText('42%')).toBeInTheDocument()
    expect(within(table).getByText('Ada Lovelace')).toBeInTheDocument()
    expect(within(table).getByText('Q2 2026')).toBeInTheDocument()

    const phoneRow = container.querySelector(
      '[data-slot="data-table-rows"] li.ds-mrow'
    )!
    expect(
      within(phoneRow.querySelector('.ds-mrow-lead') as HTMLElement).getByRole(
        'link',
        { name: item.name }
      )
    ).toHaveAttribute('href', '/initiatives/ini_1')
    expect(phoneRow.querySelector('.ds-mrow-trailing')).toHaveTextContent(
      'At risk'
    )
    const meta = [
      ...phoneRow.querySelectorAll('.ds-mrow-meta > span:not([hidden])'),
    ].map((node) => node.textContent)
    expect(meta).toEqual(['Active', '42%'])
  })

  it('shows No progress data rather than 0%', () => {
    const item = makeInitiative()
    const { container } = render(
      <InitiativeList
        groups={[{ key: 'all', label: 'Initiatives', items: [item] }]}
        rollups={new Map([[item.id, makeRollup({ percentage: null })]])}
        latestUpdate={new Map()}
        owners={{}}
        teams={{}}
        now={NOW}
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

  it('renders an empty state with the create action', () => {
    render(
      <InitiativeList
        groups={[]}
        rollups={new Map()}
        latestUpdate={new Map()}
        owners={{}}
        teams={{}}
        now={NOW}
        emptyAction={<button type="button">New Initiative</button>}
      />
    )
    expect(screen.getByText('No Initiatives match')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'New Initiative' })
    ).toBeInTheDocument()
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
