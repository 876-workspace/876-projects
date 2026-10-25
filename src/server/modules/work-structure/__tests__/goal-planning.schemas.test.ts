import { describe, expect, it } from 'vitest'
import {
  createGoalDependencyBodySchema,
  createGoalSectionBodySchema,
  updateGoalCriterionBodySchema,
} from '../goal-planning.schemas.js'

describe('Goal planning schemas', () => {
  it('accepts bounded ordered sections and criterion lifecycle updates', () => {
    expect(
      createGoalSectionBodySchema.safeParse({
        key: 'release-goal',
        title: 'Goal',
        bodyMarkdown: 'Ship V1',
        position: 2,
      }).success
    ).toBe(true)
    expect(
      updateGoalCriterionBodySchema.safeParse({ status: 'passed' }).success
    ).toBe(true)
    expect(
      updateGoalCriterionBodySchema.safeParse({ status: 'complete' })
        .success
    ).toBe(false)
  })

  it('requires an explicit predecessor for a Goal dependency', () => {
    expect(
      createGoalDependencyBodySchema.safeParse({
        predecessorGoalId: 'goal_1',
      }).success
    ).toBe(true)
    expect(createGoalDependencyBodySchema.safeParse({}).success).toBe(
      false
    )
    expect(
      createGoalSectionBodySchema.safeParse({
        key: 'Goal',
        title: 'Goal',
        bodyMarkdown: 'Ship V1',
      }).success
    ).toBe(false)
  })
})
