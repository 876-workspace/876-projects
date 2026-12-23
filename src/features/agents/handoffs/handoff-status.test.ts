import { describe, expect, it } from 'vitest'
import {
  currentHandoffItem,
  filterHandoffs,
  handoffsClosedAfter,
  handoffStatus,
} from './handoff-status'
import { handoff, item, NOW } from './handoff-fixture'

const MINUTE = 60
const HOUR = 3600
const working = [item(1, { status: 'working', startedAt: NOW - 5 * HOUR })]

describe('handoffStatus', () => {
  it.each([
    [
      'nothing started, key active',
      handoff(),
      { text: 'Waiting for the first update', tone: 'neutral' },
    ],
    [
      'working, contact 6 minutes ago',
      handoff({ items: working, lastContactAt: NOW - 6 * MINUTE }),
      { text: 'Updated 6 min ago', tone: 'neutral' },
    ],
    [
      'working, contact 119 minutes ago',
      handoff({ items: working, lastContactAt: NOW - 119 * MINUTE }),
      { text: 'Updated 1 h ago', tone: 'neutral' },
    ],
    [
      'working, contact 120 minutes ago',
      handoff({ items: working, lastContactAt: NOW - 120 * MINUTE }),
      { text: 'No update for 2 h', tone: 'warning' },
    ],
    [
      'working, quiet for three days',
      handoff({ items: working, lastContactAt: NOW - 72 * HOUR }),
      { text: 'No update for 3 days', tone: 'warning' },
    ],
    [
      'blocked, however long ago',
      handoff({
        items: [
          item(1, { status: 'finished', startedAt: 1 }),
          item(2, {
            status: 'blocked',
            startedAt: 2,
            message: 'The database is missing',
          }),
        ],
        lastContactAt: NOW - 9 * HOUR,
      }),
      { text: 'Blocked: The database is missing', tone: 'negative' },
    ],
    [
      'no key',
      handoff({ key: null }),
      { text: 'No updates expected', tone: 'neutral' },
    ],
    [
      'key revoked, still open',
      handoff({
        items: working,
        lastContactAt: NOW,
        key: { lastFour: 'abcd', expiresAt: NOW + HOUR, state: 'revoked' },
      }),
      { text: 'Reporting has stopped', tone: 'warning' },
    ],
    [
      'key expired, still open',
      handoff({
        key: { lastFour: 'abcd', expiresAt: NOW - 1, state: 'expired' },
      }),
      { text: 'Reporting has stopped', tone: 'warning' },
    ],
    [
      'key that expired since the last refresh',
      handoff({
        key: { lastFour: 'abcd', expiresAt: NOW, state: 'active' },
      }),
      { text: 'Reporting has stopped', tone: 'warning' },
    ],
    [
      'closed as finished',
      handoff({
        status: 'closed',
        closeReason: 'finished',
        closedAt: NOW - 20 * MINUTE,
      }),
      { text: 'Finished 20 min ago, ready for review', tone: 'positive' },
    ],
    [
      'closed by a person',
      handoff({
        status: 'closed',
        closeReason: 'closed',
        closedAt: NOW - 20 * MINUTE,
      }),
      { text: 'Closed 20 min ago', tone: 'neutral' },
    ],
    [
      'closed because it expired, with a blocked item',
      handoff({
        status: 'closed',
        closeReason: 'expired',
        closedAt: NOW - 20 * MINUTE,
        items: [item(1, { status: 'blocked', message: 'Old' })],
      }),
      { text: 'Closed 20 min ago', tone: 'neutral' },
    ],
  ])('%s', (_name, value, expected) =>
    expect(handoffStatus(value, NOW)).toEqual(expected)
  )

  it('keeps showing the time between two items', () => {
    const value = handoff({
      items: [item(1, { status: 'finished', startedAt: 1 }), item(2)],
      lastContactAt: NOW - 30,
    })
    expect(handoffStatus(value, NOW).text).toBe('Updated just now')
  })

  it('never claims to know that an agent is running', () => {
    for (const value of [
      handoff(),
      handoff({ items: working, lastContactAt: NOW }),
      handoff({ key: null }),
    ])
      expect(handoffStatus(value, NOW).text).not.toMatch(/running|live|online/i)
  })
})

describe('currentHandoffItem', () => {
  it('prefers a blocked item, then the one in hand, then the next', () => {
    const position = (...statuses: Parameters<typeof item>[1][]) =>
      currentHandoffItem(
        handoff({ items: statuses.map((status, i) => item(i + 1, status)) })
      )?.position
    expect(position({ status: 'working' }, { status: 'blocked' })).toBe(2)
    expect(position({ status: 'finished' }, { status: 'working' }, {})).toBe(2)
    expect(position({ status: 'finished' }, {}, {})).toBe(2)
    expect(
      position(
        { status: 'finished' },
        { status: 'finished' },
        { status: 'released' }
      )
    ).toBe(2)
  })
})

describe('filterHandoffs', () => {
  const open = handoff({ id: 'open', createdByUserId: 'user_1' })
  const closed = handoff({
    id: 'closed',
    status: 'closed',
    harness: 'codex-cloud',
    projectId: 'prj_2',
  })
  const ids = (filters: Partial<Parameters<typeof filterHandoffs>[1]>) =>
    filterHandoffs([open, closed], {
      state: 'live',
      harness: '',
      projectId: '',
      createdByUserId: null,
      ...filters,
    }).map(({ id }) => id)

  it('applies the state, harness, project and person', () => {
    expect(ids({})).toEqual(['open', 'closed'])
    expect(ids({ state: 'all' })).toEqual(['open', 'closed'])
    expect(ids({ state: 'ended' })).toEqual(['closed'])
    expect(ids({ harness: ' Codex-Cloud ' })).toEqual(['closed'])
    expect(ids({ harness: 'claude-code' })).toEqual([])
    expect(ids({ projectId: 'prj_1' })).toEqual(['open'])
    expect(ids({ createdByUserId: 'user_1' })).toEqual(['open', 'closed'])
  })

  it.each([
    ['everyone, made by a person', null, 'user_2', true],
    ['everyone, no recorded creator', null, null, true],
    ['one person, made by them', 'user_1', 'user_1', true],
    ['one person, no recorded creator', 'user_1', null, true],
    ['one person, made by another', 'user_1', 'user_2', false],
  ])('%s', (_name, viewer, creator, shown) => {
    const result = filterHandoffs([handoff({ createdByUserId: creator })], {
      state: 'live',
      harness: '',
      projectId: '',
      createdByUserId: viewer,
    })
    expect(result).toHaveLength(shown ? 1 : 0)
  })

  it('reaches one day back', () => {
    expect(handoffsClosedAfter(NOW)).toBe(NOW - 24 * HOUR)
  })
})
