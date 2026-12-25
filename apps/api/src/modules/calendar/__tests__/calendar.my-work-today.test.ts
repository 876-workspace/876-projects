import { describe, expect, it } from 'vitest'

import {
  buildAgenda,
  compareAgentStates,
  safeTimeZone,
  sectionStateFor,
  startOfLocalDay,
} from '../calendar.my-work-today.js'

describe('startOfLocalDay', () => {
  // 2026-12-15T03:30:00Z
  const at = Date.UTC(2026, 11, 15, 3, 30) / 1000

  it('is UTC midnight with no zone', () => {
    expect(startOfLocalDay(at, 'UTC')).toBe(Date.UTC(2026, 11, 15) / 1000)
  })

  it('uses the previous local day west of UTC', () => {
    // 03:30Z is 22:30 on 14 December in New York (UTC-5).
    expect(startOfLocalDay(at, 'America/New_York')).toBe(
      Date.UTC(2026, 11, 14, 5) / 1000
    )
  })

  it('uses the next local day east of UTC and reaches tomorrow with an offset', () => {
    // 03:30Z is 13:30 on 15 December in Sydney (UTC+11).
    expect(startOfLocalDay(at, 'Australia/Sydney')).toBe(
      Date.UTC(2026, 11, 14, 13) / 1000
    )
    expect(startOfLocalDay(at, 'UTC', 2)).toBe(Date.UTC(2026, 11, 17) / 1000)
  })

  it('keeps local midnight across a daylight saving change', () => {
    // 12:00Z on 2026-11-02 is after New York returned to standard time.
    const after = Date.UTC(2026, 10, 2, 12) / 1000
    expect(startOfLocalDay(after, 'America/New_York')).toBe(
      Date.UTC(2026, 10, 2, 5) / 1000
    )
  })
})

describe('safeTimeZone', () => {
  it('falls back to UTC for missing or invalid zones', () => {
    expect(safeTimeZone(undefined)).toBe('UTC')
    expect(safeTimeZone('Not/AZone')).toBe('UTC')
    expect(safeTimeZone('America/Jamaica')).toBe('America/Jamaica')
  })
})

describe('sectionStateFor', () => {
  it('maps configuration, failure and count to one state', () => {
    expect(sectionStateFor({ configured: false, failed: true, count: 3 })).toBe(
      'not_configured'
    )
    expect(sectionStateFor({ configured: true, failed: true, count: 0 })).toBe(
      'unavailable'
    )
    expect(sectionStateFor({ configured: true, failed: false, count: 0 })).toBe(
      'empty'
    )
    expect(sectionStateFor({ configured: true, failed: false, count: 2 })).toBe(
      'ok'
    )
  })
})

describe('compareAgentStates', () => {
  it('puts what needs a person before what is merely running', () => {
    expect(
      (['running', 'failed', 'needs-approval', 'canceled'] as const)
        .slice()
        .sort(compareAgentStates)
    ).toEqual(['needs-approval', 'failed', 'running', 'canceled'])
  })
})

describe('buildAgenda', () => {
  const event = (id: string, startsAt: number, endsAt: number | null) =>
    ({
      id,
      title: id,
      startsAt,
      endsAt,
      allDay: false,
      projectId: 'prj_1',
      issueId: null,
    }) as never
  const reminder = (id: string, dueAt: number) =>
    ({ id, dueAt, issueId: 'iss_1' }) as never

  it('keeps events and reminders in the window, soonest first', () => {
    const items = buildAgenda(
      [
        event('late', 500, 600),
        event('early', 150, null),
        event('out', 900, 950),
      ],
      [reminder('rem_in', 300), reminder('rem_out', 50)],
      100,
      800
    )

    expect(items.map((item) => item.id)).toEqual(['early', 'rem_in', 'late'])
    expect(items[1]).toMatchObject({
      kind: 'reminder',
      title: null,
      issueId: 'iss_1',
    })
  })

  it('keeps an event that began before the window but is still going', () => {
    expect(
      buildAgenda([event('ongoing', 50, 200)], [], 100, 800).map(
        (item) => item.id
      )
    ).toEqual(['ongoing'])
  })
})
