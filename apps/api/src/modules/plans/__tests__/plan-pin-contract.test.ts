import { describe, expect, it } from 'vitest'
import {
  createRunBodySchema,
  updateRunBodySchema,
} from '../../delivery/delivery.schemas.js'
import {
  createTaskBodySchema,
  updateTaskBodySchema,
} from '../../run-tasks/run-task.schemas.js'

describe('canonical Plan pin contract', () => {

  it('rejects the removed page alias instead of silently accepting it', () => {
    expect(
      createRunBodySchema.safeParse({ title: 'Run', planPageId: 'plan_1' })
        .success
    ).toBe(false)
    expect(
      updateRunBodySchema.safeParse({ planPageId: 'plan_1' }).success
    ).toBe(false)
    expect(
      createTaskBodySchema.safeParse({ title: 'Task', planPageId: 'plan_1' })
        .success
    ).toBe(false)
    expect(
      updateTaskBodySchema.safeParse({ planPageId: 'plan_1' }).success
    ).toBe(false)
  })
})
