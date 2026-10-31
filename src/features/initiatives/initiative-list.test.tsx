// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

import { makeInitiative, makeRollup } from './fixtures'
import { InitiativeList } from './initiative-list'
import { InitiativeViewTabs } from './initiative-view-tabs'

afterEach(cleanup)

const NOW = 1_700_000_000 + 3 * 86_400

describe('InitiativeList mobile cards', () => {
  it('shows health, status, progress, owner, target, active Projects and update age as text', () => {
    const item = makeInitiative({ health: 'at-risk', status: 'active' })
    render(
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
    const card = screen.getByTestId('initiative-card')
    expect(card).toHaveAttribute('href', '/initiatives/ini_1')
    expect(within(card).getByText('At risk')).toBeInTheDocument()
    expect(within(card).getByText('Active')).toBeInTheDocument()
    expect(within(card).getByText('42%')).toBeInTheDocument()
    expect(within(card).getByText('Ada Lovelace')).toBeInTheDocument()
    expect(within(card).getByText(/Target Q2 2026/)).toBeInTheDocument()
    expect(within(card).getByText('2 active Projects')).toBeInTheDocument()
    expect(within(card).getByText('Updated 3d ago')).toBeInTheDocument()
    expect(card.className).toContain('min-h-11')
  })

  it('shows No progress data on a card rather than 0%', () => {
    const item = makeInitiative()
    render(
      <InitiativeList
        groups={[{ key: 'all', label: 'Initiatives', items: [item] }]}
        rollups={new Map([[item.id, makeRollup({ percentage: null })]])}
        latestUpdate={new Map()}
        owners={{}}
        teams={{}}
        now={NOW}
      />
    )
    const card = screen.getByTestId('initiative-card')
    expect(within(card).getByText('No progress data')).toBeInTheDocument()
    expect(within(card).getByText('No updates')).toBeInTheDocument()
    expect(within(card).queryByText('0%')).toBeNull()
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

describe('InitiativeViewTabs', () => {
  it('is a tablist with one selected, focusable tab', () => {
    render(
      <InitiativeViewTabs
        activeId="at-risk"
        panelId="panel"
        tabs={[
          { id: 'active', label: 'Active', href: '/initiatives?view=active' },
          {
            id: 'at-risk',
            label: 'At risk',
            href: '/initiatives?view=at-risk',
          },
        ]}
      />
    )
    expect(
      screen.getByRole('tablist', { name: 'Initiative views' })
    ).toBeInTheDocument()
    const tabs = screen.getAllByRole('tab')
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true')
    expect(tabs[1]).toHaveAttribute('tabindex', '0')
    expect(tabs[0]).toHaveAttribute('aria-selected', 'false')
    expect(tabs[0]).toHaveAttribute('tabindex', '-1')
    expect(tabs[1]).toHaveAttribute('aria-controls', 'panel')
  })
})
