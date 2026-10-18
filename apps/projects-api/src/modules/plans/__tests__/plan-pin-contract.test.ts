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
  it('accepts planId for Runs and Tasks', () => {
    expect(
      createRunBodySchema.parse({ title: 'Run', planId: 'plan_1' }).planId
    ).toBe('plan_1')
    expect(updateRunBodySchema.parse({ planId: 'plan_1' }).planId).toBe(
      'plan_1'
    )
    expect(
      createTaskBodySchema.parse({ title: 'Task', planId: 'plan_1' }).planId
    ).toBe('plan_1')
    expect(updateTaskBodySchema.parse({ planId: 'plan_1' }).planId).toBe(
      'plan_1'
    )
  })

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
