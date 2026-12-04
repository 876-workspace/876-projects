import { describe, expect, it } from 'vitest'

import {
  INSIGHT_SPECS,
  dashboardTileProblem,
  readDashboardDisplay,
  savedDashboardDisplaySchema,
} from './dashboards.js'

const tile = (over: Record<string, unknown> = {}) => ({
  id: 't1',
  insightKey: 'open-issues',
  scope: { type: 'organization' },
  size: 'compact',
  ...over,
})

describe('dashboard validation', () => {
  it('accepts a tile the catalog allows', () => {
    const parsed = savedDashboardDisplaySchema.safeParse({
      tiles: [tile()],
      home: false,
    })
    expect(parsed.success).toBe(true)
  })

  it('refuses an unknown insight key', () => {
    const parsed = savedDashboardDisplaySchema.safeParse({
      tiles: [tile({ insightKey: 'nope' })],
      home: false,
    })
    expect(parsed.success).toBe(false)
  })

  it('refuses a scope the insight does not declare', () => {
    expect(
      dashboardTileProblem(
        tile({ insightKey: 'assigned-work', scope: { type: 'organization' } }) as never
      )
    ).toMatch(/cannot be shown/)
  })

  it('refuses a period on an insight without periods', () => {
    expect(
      dashboardTileProblem(tile({ period: 'last-7-days' }) as never)
    ).toMatch(/period/)
  })

  it('refuses duplicate tile ids', () => {
    const parsed = savedDashboardDisplaySchema.safeParse({
      tiles: [tile(), tile()],
      home: false,
    })
    expect(parsed.success).toBe(false)
  })

  it('reads a stored display leniently and names what it dropped', () => {
    const { display, dropped } = readDashboardDisplay({
      tiles: [tile(), tile({ id: 't2', insightKey: 'gone' })],
      home: true,
    })
    expect(display.tiles).toHaveLength(1)
    expect(display.home).toBe(true)
    expect(dropped).toEqual(['tile "gone"'])
  })

  it('declares unique keys, a first scope and a default size that is offered', () => {
    const keys = INSIGHT_SPECS.map((spec) => spec.key)
    expect(new Set(keys).size).toBe(keys.length)
    for (const spec of INSIGHT_SPECS) {
      expect(spec.scopes.length).toBeGreaterThan(0)
      expect((spec.sizes as readonly string[]).includes(spec.defaultSize)).toBe(true)
    }
  })
})
