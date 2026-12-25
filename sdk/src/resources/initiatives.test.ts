import { describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))
import { initiativeRollupSchema } from '../initiatives.js'
import { request } from '../request.js'

describe('rollup contract', () => {
  it('accepts a null percentage and rejects an out-of-range one', () => {
    const rollup = {
      object: 'projects.initiative-rollup',
      schemaVersion: 1,
      initiativeId: 'ini_1',
      generatedAt: 1,
      initiativeCount: 1,
      percentage: null,
      measurableProjects: 0,
      completedProjects: 0,
      canceledProjects: 0,
      unknownProgressProjects: 0,
      totalProjects: 0,
      activeProjectsHealth: { onTrack: 0, atRisk: 0, offTrack: 0, noUpdate: 0 },
      completionRatePerWeek: [],
    }
    expect(initiativeRollupSchema.safeParse(rollup).success).toBe(true)
    expect(
      initiativeRollupSchema.safeParse({ ...rollup, percentage: 101 }).success
    ).toBe(false)
  })
})
