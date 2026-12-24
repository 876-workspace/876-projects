import { describe, expect, it } from 'vitest'

import {
  createProjectBodySchema,
  updateProjectBodySchema,
} from '../projects.schemas.js'

describe('project default dependency rule', () => {
  it('rejects an unknown rule on create and update', () => {
    expect(
      createProjectBodySchema.safeParse({
        name: 'Console',
        defaultDependencySatisfiedWhen: 'reviewed',
      }).success
    ).toBe(false)
    expect(
      updateProjectBodySchema.safeParse({
        defaultDependencySatisfiedWhen: 'reviewed',
      }).success
    ).toBe(false)
  })
})
