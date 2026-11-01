import { describe, expect, it } from 'vitest'

import { makeInitiative, makeRollup } from './fixtures'
import {
  DEFAULT_VIEWS,
  groupInitiatives,
  matchesFilters,
  resolveList,
  savedViewToView,
  sortInitiatives,
  toServerQuery,
} from './initiative-filters'

const labels = { owners: { user_1: 'Ada' }, teams: { team_1: 'Platform' } }

describe('Initiative list filters', () => {
  it('ships the six default views, Active first', () => {
    expect(DEFAULT_VIEWS.map((view) => view.label)).toEqual([
      'Active',
      'At risk',
      'Off track',
      'Planned',
      'Completed',
      'Owned by me',
    ])
    expect(resolveList({}, DEFAULT_VIEWS, 'u').filters.status).toEqual([
      'active',
    ])
  })

  it('lets a URL param override the view, and all clears it', () => {
    expect(
      resolveList({ status: 'planned' }, DEFAULT_VIEWS, 'u').filters.status
    ).toEqual(['planned'])
    expect(
      resolveList({ view: 'active', status: 'all' }, DEFAULT_VIEWS, 'u').filters
        .status
    ).toEqual([])
  })

  it('resolves Owned by me to the signed-in person', () => {
    const resolved = resolveList({ view: 'mine' }, DEFAULT_VIEWS, 'user_9')
    expect(toServerQuery(resolved.filters, 1000).ownerUserId).toBe('user_9')
  })

  it('maps every filter to the list query', () => {
    const resolved = resolveList(
      {
        status: 'active',
        health: 'at-risk',
        priority: 'high',
        team: 't1',
        label: 'l1',
        project: 'p1',
        parent: 'none',
        target: 'overdue',
      },
      DEFAULT_VIEWS,
      'u'
    )
    expect(toServerQuery(resolved.filters, 1000)).toMatchObject({
      status: 'active',
      health: 'at-risk',
      priority: 'high',
      leadTeamId: 't1',
      labelId: 'l1',
      projectId: 'p1',
      parentInitiativeId: 'none',
      targetDateTo: 999,
    })
  })

  it('finishes multi-value saved view filters over the loaded page', () => {
    const view = savedViewToView({
      id: 'v1',
      name: 'Hot',
      filters: { v: 1, health: ['at-risk', 'off-track'] },
      display: { groupBy: 'owner', orderBy: 'target' },
    } as never)
    const resolved = resolveList(
      { view: view.id },
      [...DEFAULT_VIEWS, view],
      'u'
    )
    expect(toServerQuery(resolved.filters, 0).health).toBeUndefined()
    expect(
      matchesFilters(makeInitiative({ health: 'off-track' }), resolved.filters)
    ).toBe(true)
    expect(
      matchesFilters(makeInitiative({ health: 'on-track' }), resolved.filters)
    ).toBe(false)
    expect(resolved.group).toBe('owner')
    expect(resolved.sort).toBe('target')
  })

  it('groups by status in lifecycle order and by owner with a no-owner bucket last', () => {
    const items = [
      makeInitiative({ id: 'a', status: 'completed', ownerUserId: null }),
      makeInitiative({ id: 'b', status: 'active', ownerUserId: 'user_1' }),
    ]
    expect(
      groupInitiatives(items, 'status', labels).map((g) => g.label)
    ).toEqual(['Active', 'Completed'])
    expect(
      groupInitiatives(items, 'owner', labels).map((g) => g.label)
    ).toEqual(['Ada', 'No owner'])
  })

  it('sorts by progress with no-data last and by target with no date last', () => {
    const items = [
      makeInitiative({ id: 'a', targetDate: null }),
      makeInitiative({ id: 'b', targetDate: 50 }),
      makeInitiative({ id: 'c', targetDate: 10 }),
    ]
    const rollups = new Map([
      ['a', makeRollup({ initiativeId: 'a', percentage: null })],
      ['b', makeRollup({ initiativeId: 'b', percentage: 20 })],
      ['c', makeRollup({ initiativeId: 'c', percentage: 80 })],
    ])
    expect(sortInitiatives(items, 'target', rollups).map((i) => i.id)).toEqual([
      'c',
      'b',
      'a',
    ])
    expect(
      sortInitiatives(items, 'progress', rollups).map((i) => i.id)
    ).toEqual(['c', 'b', 'a'])
  })
})
