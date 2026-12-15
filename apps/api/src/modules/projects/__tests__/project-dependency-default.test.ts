import { describe, expect, it } from 'vitest'

import {
  createProjectBodySchema,
  updateProjectBodySchema,
} from '../projects.schemas.js'

describe('project default dependency rule', () => {
  it.each(['completed', 'merged', 'deployed', 'accepted'])(
    'accepts %s on create and update',
    (rule) => {
      expect(
        createProjectBodySchema.safeParse({
          name: 'Console',
          defaultDependencySatisfiedWhen: rule,
        }).success
      ).toBe(true)
      expect(
        updateProjectBodySchema.safeParse({ defaultDependencySatisfiedWhen: rule })
          .success
      ).toBe(true)
    }
  )

  it('rejects an unknown rule on create and update', () => {
    expect(
      createProjectBodySchema.safeParse({
        name: 'Console',
        defaultDependencySatisfiedWhen: 'reviewed',
      }).success
    ).toBe(false)
    expect(
      updateProjectBodySchema.safeParse({ defaultDependencySatisfiedWhen: 'reviewed' })
        .success
    ).toBe(false)
  })
})
