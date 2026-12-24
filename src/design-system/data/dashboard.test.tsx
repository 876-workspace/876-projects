/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  defineTile,
  type ResolvedDashboard,
  type TileDefinition,
} from '@/lib/dashboards/layout'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Dashboard } from './dashboard'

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
})
