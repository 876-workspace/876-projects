import { describe, expect, it } from 'vitest'

import {
  layoutTabBar,
  layoutTabBarAt,
  rubberBand,
  settleSwipe,
  type TabBarMetrics,
} from './geometry'

// 393 px phone, 16 px page gutter bled out, 8 px row inset each side.
const metrics: TabBarMetrics = {
  rowWidth: 377,
  labelWidths: [62, 54, 102, 60, 72, 66, 56, 92],
  icon: 22,
  pad: 8,
  gap: 6,
  minInactive: 36,
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

describe('phone tab bar geometry', () => {
  it('gives the active tab its label width and shares the rest equally', () => {
    const layout = layoutTabBar(metrics, 0)
    expect(layout.widths[0]).toBe(22 + 6 + 16 + 62)
    const rest = layout.widths.slice(1)
    expect(new Set(rest).size).toBe(1)
    expect(sum(layout.widths)).toBeCloseTo(377)
    expect(layout.reveal).toEqual([1, 0, 0, 0, 0, 0, 0, 0])
  })

  it('fits every tab in one row without scrolling', () => {
    for (let i = 0; i < metrics.labelWidths.length; i++) {
      const layout = layoutTabBar(metrics, i)
      expect(sum(layout.widths)).toBeCloseTo(377)
      for (const [j, width] of layout.widths.entries())
        if (j !== i) expect(width).toBeGreaterThanOrEqual(36)
    }
  })

  it('truncates a label that cannot fit beside the other icons', () => {
    const long = { ...metrics, labelWidths: [62, 54, 300, 60, 72, 66, 56, 92] }
    const layout = layoutTabBar(long, 2)
    expect(layout.widths[2]).toBe(377 - 7 * 36)
    expect(layout.labelRoom[2]).toBe(377 - 7 * 36 - 44)
  })

  it('puts the indicator under the active tab content', () => {
    const layout = layoutTabBar(metrics, 3)
    const left = layout.offsets[3]!
    expect(layout.indicator.width).toBe(22 + 6 + 60)
    expect(layout.indicator.left).toBeCloseTo(left + 8)
  })

  it('blends two layouts part-way through a swipe', () => {
    const start = layoutTabBar(metrics, 1)
    const end = layoutTabBar(metrics, 2)
    const half = layoutTabBarAt(metrics, 1.5)
    expect(half.indicator.left).toBeCloseTo(
      (start.indicator.left + end.indicator.left) / 2
    )
    expect(half.reveal[1]).toBeCloseTo(0.5)
    expect(half.reveal[2]).toBeCloseTo(0.5)
    expect(sum(half.widths)).toBeCloseTo(377)
    expect(layoutTabBarAt(metrics, -3)).toEqual(layoutTabBar(metrics, 0))
    expect(layoutTabBarAt(metrics, 99)).toEqual(layoutTabBar(metrics, 7))
  })
})

describe('swipe settling', () => {
  const base = { index: 2, count: 5, width: 393 }
  it('stays put on a short slow drag', () => {
    expect(settleSwipe({ ...base, dx: -60, velocity: -0.1 })).toBe(2)
  })
  it('moves to the next tab past the distance threshold', () => {
    expect(settleSwipe({ ...base, dx: -160, velocity: 0 })).toBe(3)
    expect(settleSwipe({ ...base, dx: 160, velocity: 0 })).toBe(1)
  })
  it('moves on a fast flick even when short', () => {
    expect(settleSwipe({ ...base, dx: -40, velocity: -0.8 })).toBe(3)
  })
  it('ignores a flick back against the drag', () => {
    expect(settleSwipe({ ...base, dx: -100, velocity: 0.6 })).toBe(2)
  })
  it('stops at the ends', () => {
    expect(settleSwipe({ ...base, index: 0, dx: 300, velocity: 1 })).toBe(0)
    expect(settleSwipe({ ...base, index: 4, dx: -300, velocity: -1 })).toBe(4)
  })
  it('resists past the ends', () => {
    expect(Math.abs(rubberBand(200, 393))).toBeLessThan(200)
    expect(rubberBand(-200, 393)).toBeLessThan(0)
    expect(rubberBand(0, 393)).toBe(0)
  })
})

describe('a row with more tabs than fit', () => {
  const many: TabBarMetrics = {
    ...metrics,
    labelWidths: Array.from({ length: 14 }, () => 70),
  }
  it('scrolls instead of squeezing tabs below the minimum', () => {
    const layout = layoutTabBar(many, 5)
    expect(layout.overflow).toBe(true)
    expect(layout.widths[5]).toBe(44 + 70)
    for (const [i, width] of layout.widths.entries())
      if (i !== 5) expect(width).toBe(36)
    expect(layout.contentWidth).toBe(114 + 13 * 36)
    expect(layout.contentWidth).toBeGreaterThan(many.rowWidth)
  })
  it('fits without scrolling while the label keeps its minimum room', () => {
    expect(layoutTabBar(metrics, 2).overflow).toBe(false)
    expect(layoutTabBar(metrics, 2).contentWidth).toBeCloseTo(377)
  })
})
