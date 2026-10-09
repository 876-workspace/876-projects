import { describe, expect, it } from 'vitest'
import {
  createMilestoneDependencyBodySchema,
  createMilestoneSectionBodySchema,
  updateMilestoneCriterionBodySchema,
} from '../milestone-planning.schemas.js'

describe('Project Phase planning schemas', () => {
  it('accepts bounded ordered sections and criterion lifecycle updates', () => {
    expect(
      createMilestoneSectionBodySchema.safeParse({
        key: 'release-outcome',
        title: 'Outcome',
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

  it('requires an explicit predecessor for a Project Phase dependency', () => {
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
        key: 'Outcome',
        title: 'Outcome',
        bodyMarkdown: 'Ship V1',
      }).success
    ).toBe(false)
  })
})
