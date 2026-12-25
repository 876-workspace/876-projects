import { describe, expect, it } from 'vitest'
import type { DashboardTile } from '@876/projects/contracts'

import { insightDefinition } from './catalog'
import { planMetricBatches, tileDataKey } from './data'
import { addTile, type ScopeOptions } from './edit'

const options: ScopeOptions = {
  project: [{ value: 'p1', label: 'Web' }],
  goal: [],
  team: [],
}

const tile = (
  id: string,
  over: Partial<DashboardTile> = {}
): DashboardTile => ({
  id,
  insightKey: 'open-issues',
  scope: { type: 'organization' },
  size: 'compact',
  ...over,
})

describe('metric batching', () => {
  const requestsFor = (t: DashboardTile) =>
    insightDefinition(t.insightKey)!.requests(t)

  it('groups tiles of one scope into one batch and shares equal requests', () => {
    const plan = planMetricBatches(
      [
        tile('a'),
        tile('b', { insightKey: 'blocked-issues' }),
        tile('c', { size: 'wide' }),
        tile('d', { scope: { type: 'project', id: 'p1' } }),
      ],
      requestsFor
    )
    expect(plan.batches).toHaveLength(2)
    expect(plan.batches[0]!.requests).toHaveLength(2)
    expect(plan.slots.get(tileDataKey(tile('a')))).toEqual(
      plan.slots.get(tileDataKey(tile('c')))
    )
  })

  it('sends no query for list tiles', () => {
    const plan = planMetricBatches(
      [tile('a', { insightKey: 'assigned-work', scope: { type: 'user' } })],
      requestsFor
    )
    expect(plan.batches).toHaveLength(0)
  })
})

describe('edit operations', () => {
  const spec = insightDefinition('open-issues')!

  it('adds a tile with the insight defaults', () => {
    const next = addTile([], spec, options, 'n')
    expect(next).toEqual([
      {
        id: 'n',
        insightKey: 'open-issues',
        scope: { type: 'user' },
        size: 'compact',
      },
    ])
  })

  it('does not add when no scope can be chosen', () => {
    const projectOnly = insightDefinition('project-progress')!
    expect(addTile([], projectOnly, { ...options, project: [] }, 'n')).toEqual(
      []
    )
  })
})
