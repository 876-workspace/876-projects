import { describe, expect, it } from 'vitest'

import { diffProjectEvents } from '../project-activity.js'

const base = {
  status: 'planned',
  health: 'no-signal',
  leadUserId: null,
  leadMembershipId: null,
  startDate: null,
  targetDate: 100n,
  startDatePrecision: 'day',
  targetDatePrecision: 'day',
  archivedAt: null,
}

describe('diffProjectEvents', () => {
  it('emits nothing when nothing observable changed', () => {
    expect(diffProjectEvents(base, { ...base })).toEqual([])
  })

  it('emits one event per changed concern, with from and to', () => {
    const events = diffProjectEvents(base, {
      ...base,
      status: 'active',
      health: 'at-risk',
      targetDate: 200n,
      targetDatePrecision: 'month',
    })
    expect(events).toEqual([
      { type: 'status_changed', from: 'planned', to: 'active' },
      { type: 'health_changed', from: 'no-signal', to: 'at-risk' },
      {
        type: 'dates_changed',
        from: '100',
        to: '200',
        metadata: { field: 'targetDate' },
      },
      {
        type: 'dates_changed',
        from: 'day',
        to: 'month',
        metadata: { field: 'targetDatePrecision' },
      },
    ])
  })

  it('reports lead changes from either mirror', () => {
    const [event] = diffProjectEvents(base, {
      ...base,
      leadUserId: 'usr_1',
      leadMembershipId: 'mem_1',
    })
    expect(event).toMatchObject({
      type: 'lead_changed',
      from: null,
      to: 'mem_1',
      metadata: { toUserId: 'usr_1', toMembershipId: 'mem_1' },
    })
  })

  it('distinguishes archiving from restoring', () => {
    expect(diffProjectEvents(base, { ...base, archivedAt: 5n })).toEqual([
      { type: 'archived' },
    ])
    expect(diffProjectEvents({ ...base, archivedAt: 5n }, { ...base })).toEqual(
      [{ type: 'restored' }]
    )
  })
})
