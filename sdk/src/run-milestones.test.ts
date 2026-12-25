import { describe, expect, it } from 'vitest'
import { runMilestoneSchema } from './contracts.js'

describe('Run milestone wire contract', () => {
  it('rejects unearned symbolic milestones and missing evidence', () => {
    expect(
      runMilestoneSchema.safeParse({ kind: 'shipped', at: 1 }).success
    ).toBe(false)
    expect(
      runMilestoneSchema.safeParse({ kind: 'deployed', at: 1 }).success
    ).toBe(false)
  })
})
