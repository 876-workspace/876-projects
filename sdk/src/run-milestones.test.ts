import { describe, expect, it } from 'vitest'
import { runMilestoneSchema } from './contracts.js'
import { runSchema } from './types.js'

describe('Run milestone wire contract', () => {
  it('preserves timestamp and source record links in the Run read model', () => {
    const milestone = {
      kind: 'report-filed',
      at: 1792800000,
      source: {
        type: 'execution-report',
        id: 'report',
        url: '/v1/organizations/org/delivery/reports/report',
      },
    }
    expect(
      runSchema.pick({ milestones: true }).parse({ milestones: [milestone] })
    ).toEqual({ milestones: [milestone] })
  })
  it('keeps older Run responses compatible', () => {
    expect(runSchema.pick({ milestones: true }).parse({})).toEqual({})
  })
  it('rejects unearned symbolic milestones and missing evidence', () => {
    expect(
      runMilestoneSchema.safeParse({ kind: 'shipped', at: 1 }).success
    ).toBe(false)
    expect(
      runMilestoneSchema.safeParse({ kind: 'deployed', at: 1 }).success
    ).toBe(false)
  })
})
