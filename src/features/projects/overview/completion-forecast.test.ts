import { describe, expect, it } from 'vitest'
import {
  PROJECT_PROGRESS_SCHEMA_VERSION,
  type ProjectProgressHistory,
} from '@876/projects/project-progress'
import { estimateProjectCompletion } from './completion-forecast.js'

const DAY = 86_400
const TODAY = 20_000 * DAY
const NOW = TODAY + 5 * 3600

function history({
  done = Array.from({ length: 30 }, (_, index) => Math.floor(index / 2)),
  scope = Array.from({ length: 30 }, () => 20),
  generatedAt = NOW,
}: {
  done?: number[]
  scope?: number[]
  generatedAt?: number
} = {}): ProjectProgressHistory {
  return {
    object: 'projects.project-progress-history',
    projectId: 'prj_1',
    schemaVersion: PROJECT_PROGRESS_SCHEMA_VERSION,
    basis: 'work-progress',
    generatedAt,
    points: done.map((completed, index) => ({
      date: TODAY + (index - (done.length - 1)) * DAY,
      scope: scope[index]!,
      completed,
    })),
  }
}

describe('Project completion forecast', () => {
  it('anchors a date range in a four-week sample and today’s open issue count', () => {
    const value = estimateProjectCompletion(history(), 'active', NOW)
    expect(value).toMatchObject({
      days: 28,
      completesInSample: 14,
      remaining: 6,
      sampleFrom: TODAY - 28 * DAY,
      sampleUntil: TODAY - DAY,
    })
    expect(value!.earliest).toBeGreaterThan(TODAY)
    expect(value!.latest).toBeGreaterThan(value!.earliest)
  })

  it('handles scope additions without presenting them as a drop in delivery', () => {
    const base = estimateProjectCompletion(history(), 'active', NOW)!
    const value = estimateProjectCompletion(
      history({
        scope: Array.from({ length: 30 }, (_, i) => (i > 9 ? 22 : 20)),
      }),
      'active',
      NOW
    )!
    expect(value.completesInSample).toBe(base.completesInSample)
    expect(value.recentScopeIncrease).toBe(2)
    expect(value.remaining).toBe(8)
    expect(value.latest).toBeGreaterThan(base.latest)
  })

  it('does not mistake removed issues for more completions', () => {
    const base = estimateProjectCompletion(history(), 'active', NOW)!
    const value = estimateProjectCompletion(
      history({
        scope: Array.from({ length: 30 }, (_, i) => (i > 15 ? 18 : 20)),
      }),
      'active',
      NOW
    )!
    expect(value.completesInSample).toBe(base.completesInSample)
    expect(value.recentScopeIncrease).toBe(0)
    expect(value.remaining).toBe(4)
    expect(value.latest).toBeLessThan(base.latest)
  })

  it('does not retain credit for a reopened Issue', () => {
    const base = estimateProjectCompletion(history(), 'active', NOW)!
    const reopened = estimateProjectCompletion(
      history({
        done: Array.from(
          { length: 30 },
          (_, i) => Math.floor(i / 2) - Number(i >= 10)
        ),
      }),
      'active',
      NOW
    )!
    expect(reopened.completesInSample).toBe(base.completesInSample - 1)
    expect(reopened.remaining).toBe(base.remaining + 1)
    expect(reopened.latest).toBeGreaterThan(base.latest)
  })

  it.each([
    ['only a few recorded days', history({ done: [0, 1, 2] }), 'active', NOW],
    [
      'only one week with throughput',
      history({
        done: Array.from({ length: 30 }, (_, i) => (i >= 25 ? 4 : 0)),
      }),
      'active',
      NOW,
    ],
    [
      'no delivery for two weeks',
      history({
        done: Array.from({ length: 30 }, (_, i) =>
          Math.min(7, Math.floor(i / 2))
        ),
      }),
      'active',
      NOW,
    ],
    ['zero throughput', history({ done: Array(30).fill(0) }), 'active', NOW],
    ['stale source', history(), 'active', NOW + 3 * DAY],
    ['already completed', history(), 'completed', NOW],
    [
      'work finished even though project is active',
      history({ scope: Array.from({ length: 30 }, () => 14) }),
      'active',
      NOW,
    ],
  ] as const)(
    'suppresses unreliable forecasts for %s',
    (_, sample, status, now) => {
      expect(estimateProjectCompletion(sample, status, now)).toBeNull()
    }
  )
})
