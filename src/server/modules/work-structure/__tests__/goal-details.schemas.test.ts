import { describe, expect, it } from 'vitest'

import {
  cloneGoalBodySchema,
  createGoalCustomFieldBodySchema,
  createGoalWithActorBodySchema,
  goalCommentBodySchema,
  updateGoalWithActorBodySchema,
} from '../goal-details.schemas.js'

describe('Goal detail schemas', () => {
  it('accepts Goal create metadata with an opaque owner and server actor', () => {
    expect(
      createGoalWithActorBodySchema.parse({
        projectId: 'prj_1',
        key: 'launch',
        name: 'Launch',
        ownerUserId: 'usr_owner',
        actorUserId: 'usr_actor',
      })
    ).toMatchObject({
      projectId: 'prj_1',
      ownerUserId: 'usr_owner',
      actorUserId: 'usr_actor',
    })
  })

  it('does not treat actor identity alone as a Goal update', () => {
    expect(
      updateGoalWithActorBodySchema.safeParse({ actorUserId: 'usr_actor' })
        .success
    ).toBe(false)
  })

  it('accepts a real Goal update alongside actor identity', () => {
    expect(
      updateGoalWithActorBodySchema.safeParse({
        status: 'completed',
        actorUserId: 'usr_actor',
      }).success
    ).toBe(true)
  })

  it('requires valid options for select Goal fields', () => {
    expect(
      createGoalCustomFieldBodySchema.safeParse({
        key: 'risk',
        label: 'Risk',
        fieldType: 'select',
      }).success
    ).toBe(false)

    expect(
      createGoalCustomFieldBodySchema.safeParse({
        key: 'risk',
        label: 'Risk',
        fieldType: 'select',
        options: [
          { key: 'low', label: 'Low' },
          { key: 'high', label: 'High' },
        ],
      }).success
    ).toBe(true)
  })

  it('rejects duplicate select option keys', () => {
    expect(
      createGoalCustomFieldBodySchema.safeParse({
        key: 'risk',
        label: 'Risk',
        fieldType: 'select',
        options: [
          { key: 'high', label: 'High' },
          { key: 'high', label: 'Very high' },
        ],
      }).success
    ).toBe(false)
  })

  it('keeps Goal comments bounded and clone keys normalized', () => {
    expect(
      goalCommentBodySchema.safeParse({
        body: 'Ready to ship',
        authorUserId: 'usr_1',
      }).success
    ).toBe(true)
    expect(
      goalCommentBodySchema.safeParse({
        body: 'x'.repeat(10_001),
        authorUserId: 'usr_1',
      }).success
    ).toBe(false)
    expect(
      cloneGoalBodySchema.safeParse({
        key: 'Launch Copy',
        name: 'Launch copy',
      }).success
    ).toBe(false)
  })
})
