/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  defineTile,
  type ResolvedDashboard,
  type TileDefinition,
} from '@/lib/dashboards/layout'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { Dashboard } from './dashboard'
import { TILE_SPAN_CLASSES } from '@/components/ui/dashboard/spans'

function tile(key: string, zone: TileDefinition['zone']): TileDefinition {
  return defineTile({
    key,
    title: key,
    kind: 'metric',
    sizes: ['kpi', 'wide'],
    defaultSize: 'kpi',
    zone,
    metrics: [],
  })
}

const renderTile = (t: TileDefinition, size: string) => (
  <div data-testid={t.key}>{`${t.key}:${size}`}</div>
)

describe('Dashboard', () => {
  it('renders nothing when every zone is empty', () => {
    const { container } = render(
      <Dashboard
        dashboard={{ key: 'x', notices: [], actions: [], grid: [] }}
        renderTile={renderTile}
      />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('orders notices, actions, then grid', () => {
    const dashboard: ResolvedDashboard = {
      key: 'x',
      notices: [tile('n', 'notices')],
      actions: [tile('a', 'actions')],
      grid: [{ tile: tile('g', 'grid'), size: 'wide' }],
    }
    render(<Dashboard dashboard={dashboard} renderTile={renderTile} />)
    const ids = screen.getAllByTestId(/^[nag]$/).map((el) => el.dataset.testid)
    expect(ids).toEqual(['n', 'a', 'g'])
  })

  it('shows the Needs attention landmark only when actions exist', () => {
    const base = { key: 'x', notices: [], actions: [], grid: [] }
    const { rerender } = render(
      <Dashboard
        dashboard={{
          ...base,
          grid: [{ tile: tile('g', 'grid'), size: 'kpi' }],
        }}
        renderTile={renderTile}
      />
    )
    expect(
      screen.queryByRole('region', { name: 'Needs attention' })
    ).not.toBeInTheDocument()

    rerender(
      <Dashboard
        dashboard={{ ...base, actions: [tile('a', 'actions')] }}
        renderTile={renderTile}
      />
    )
    expect(
      screen.getByRole('region', { name: 'Needs attention' })
    ).toBeInTheDocument()
  })

  it('wraps each grid tile with its size classes and passes the size on', () => {
    const spy = vi.fn(renderTile)
    render(
      <Dashboard
        dashboard={{
          key: 'x',
          notices: [],
          actions: [],
          grid: [
            { tile: tile('one', 'grid'), size: 'wide' },
            { tile: tile('two', 'grid'), size: 'kpi' },
          ],
        }}
        renderTile={spy}
      />
    )
    const wide = screen.getByTestId('one').parentElement
    for (const cls of TILE_SPAN_CLASSES.wide.split(' '))
      expect(wide).toHaveClass(cls)
    expect(wide).toHaveClass('min-w-0')
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'one' }),
      'wide'
    )
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'two' }),
      'kpi'
    )
  })
})
