import { describe, expect, it } from 'vitest'

import {
  FLOATING_NAV_RAIL_EASING,
  FLOATING_NAV_RAIL_SPRING,
} from './floating-nav-rail-motion.js'

function stops(): { progress: number; percentage: number }[] {
  const body = FLOATING_NAV_RAIL_EASING.slice('linear('.length, -1)

  return body.split(', ').map((stop, index, all) => {
    const [progress, percentage] = stop.split(' ')

    return {
      progress: Number(progress),
      percentage:
        percentage === undefined
          ? (index / (all.length - 1)) * 100
          : Number(percentage.replace('%', '')),
    }
  })
}

describe('floating nav rail spring', () => {
  it('stays underdamped for a controlled overshoot', () => {
    const { stiffness, damping, mass } = FLOATING_NAV_RAIL_SPRING
    const dampingRatio = damping / (2 * Math.sqrt(stiffness * mass))

    expect(dampingRatio).toBeLessThan(1)
    expect(dampingRatio).toBeGreaterThan(0.5)
  })

  it('crosses the target before settling', () => {
    const crossings = stops().filter((stop) => stop.progress > 1)

    expect(crossings.length).toBeGreaterThan(0)
  })
})
