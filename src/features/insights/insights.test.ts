import { describe, expect, it } from 'vitest'
import type { DashboardTile } from '@876/projects/contracts'

import { INSIGHT_CATALOG, insightDefinition } from './catalog'
import { planMetricBatches, tileDataKey } from './data'
import {
  addTile,
  moveTile,
  removeTile,
  resizeTile,
  setTilePeriod,
  setTileScope,
  type ScopeOptions,
} from './edit'

const REQUIRED = [
  'open-issues',
  'in-progress-issues',
  'blocked-issues',
  'overdue-issues',
  'due-soon-issues',
  'completed-issues',
  'cycle-time',
  'lead-time',
  'reopen-rate',
  'project-progress',
  'scope-change',
  'projects-at-risk',
  'running-agents',
  'failed-executions',
  'confirmed-workers',
  'queued-requests',
  'agent-success-rate',
  'free-worker-slots',
  'quota-remaining',
  'ai-usage',
  'assigned-work',
  'next-issues',
  'upcoming-events',
]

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

describe('insight catalog', () => {
  it('uses the live agent metric for the running agents insight', () => {
    expect(insightDefinition('running-agents')!.requests({})).toEqual([
      { key: 'executions-running' },
    ])
  })
  it('defines every required insight completely', () => {
    for (const key of REQUIRED) {
      const definition = insightDefinition(key)
      expect(definition, key).toBeDefined()
      expect(definition!.name).toBeTruthy()
      expect(definition!.description).toBeTruthy()
      expect(definition!.category).toBeTruthy()
      expect(typeof definition!.render).toBe('function')
      expect(definition!.sample).toBeDefined()
    }
    expect(INSIGHT_CATALOG.length).toBe(REQUIRED.length)
  })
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

  it('moves, resizes, rescopes, sets period and removes', () => {
    const base = [tile('a'), tile('b')]
    expect(moveTile(base, 'a', 1).map((t) => t.id)).toEqual(['b', 'a'])
    expect(moveTile(base, 'a', -1).map((t) => t.id)).toEqual(['a', 'b'])
    expect(resizeTile(base, 'a', 'wide')[0]!.size).toBe('wide')
    expect(setTileScope(base, 'a', { type: 'user' })[0]!.scope).toEqual({
      type: 'user',
    })
    expect(setTilePeriod(base, 'b', 'this-month')[1]!.period).toBe('this-month')
    expect(removeTile(base, 'a').map((t) => t.id)).toEqual(['b'])
  })
})
