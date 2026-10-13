import { describe, expect, it } from 'vitest'
import {
  createMilestoneDependencyBodySchema,
  createMilestoneSectionBodySchema,
  updateMilestoneCriterionBodySchema,
} from '../milestone-planning.schemas.js'

describe('Milestone planning schemas', () => {
  it('accepts bounded ordered sections and criterion lifecycle updates', () => {
    expect(
      createMilestoneSectionBodySchema.safeParse({
        key: 'release-milestone',
        title: 'Milestone',
        bodyMarkdown: 'Ship V1',
        position: 2,
      }).success
    ).toBe(true)
    expect(
      updateMilestoneCriterionBodySchema.safeParse({ status: 'passed' }).success
    ).toBe(true)
    expect(
      updateMilestoneCriterionBodySchema.safeParse({ status: 'complete' })
        .success
    ).toBe(false)
  })

  it('requires an explicit predecessor for a Milestone dependency', () => {
    expect(
      createMilestoneDependencyBodySchema.safeParse({
        predecessorMilestoneId: 'milestone_1',
      }).success
    ).toBe(true)
    expect(createMilestoneDependencyBodySchema.safeParse({}).success).toBe(
      false
    )
    expect(
      createMilestoneSectionBodySchema.safeParse({
        key: 'Milestone',
        title: 'Milestone',
        bodyMarkdown: 'Ship V1',
      }).success
    ).toBe(false)
  })
})
