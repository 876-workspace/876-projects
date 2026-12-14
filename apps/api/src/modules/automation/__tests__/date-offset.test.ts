import { describe, expect, it } from 'vitest'
import {
  computeDateOffsetTime,
  dateOffsetEventId,
  dateOffsetRange,
  dateOffsetRuleIsCurrent,
  dateOffsetSubject,
  type DateOffsetPayload,
} from '../date-offset.js'

const day = 86400
const offset = { field: 'issue.dueDate', days: -3 } as const

describe('relative date schedule', () => {
  it('supports negative, zero and positive whole-day offsets without altering time of day', () => {
    const timestamp = day * 10 + 123
    expect(computeDateOffsetTime(timestamp, offset)).toBe(day * 7 + 123)
    expect(computeDateOffsetTime(timestamp, { ...offset, days: 0 })).toBe(
      timestamp
    )
    expect(computeDateOffsetTime(timestamp, { ...offset, days: 2 })).toBe(
      day * 12 + 123
    )
    expect(dateOffsetSubject('goal.targetDate')).toBe('goal')
  })

  it('allows bounded catch-up but never before a rule was last edited', () => {
    expect(dateOffsetRange(day * 7, day * 3, offset)).toEqual({
      from: day * 8,
      to: day * 10,
    })
    expect(dateOffsetRange(day * 7, day * 6, offset)).toEqual({
      from: day * 9,
      to: day * 10,
    })
  })

  it('deduplicates equivalent sweeps but changes identity when the source date changes', () => {
    const payload: DateOffsetPayload = {
      organizationId: 'org',
      ruleId: 'rule',
      projectId: 'p',
      teamId: 'x',
      ruleUpdatedAt: day,
      dateOffset: offset,
      anchor: day * 10,
      scheduledAt: day * 7,
    }
    expect(dateOffsetEventId('tenant', 'issue', payload)).toBe(
      dateOffsetEventId('tenant', 'issue', { ...payload })
    )
    expect(dateOffsetEventId('tenant', 'issue', payload)).not.toBe(
      dateOffsetEventId('tenant', 'issue', {
        ...payload,
        anchor: day * 11,
        scheduledAt: day * 8,
      })
    )
    expect(dateOffsetEventId('tenant', 'issue', payload)).not.toBe(
      dateOffsetEventId('other', 'issue', payload)
    )
    expect(
      dateOffsetRuleIsCurrent(
        {
          id: 'rule',
          projectId: 'p',
          teamId: 'x',
          dateOffset: offset,
          updatedAt: BigInt(day),
        },
        payload,
        'work-item',
        day * 7
      )
    ).toBe(true)
    expect(
      dateOffsetRuleIsCurrent(
        {
          id: 'rule',
          projectId: 'p',
          teamId: 'other',
          dateOffset: offset,
          updatedAt: BigInt(day),
        },
        payload,
        'work-item',
        day * 7
      )
    ).toBe(false)
  })
})
