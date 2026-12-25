import { describe, expect, it } from 'vitest'

import {
  savedViewFilterSchemaFor,
  statusUpdateProgressSchema,
} from './index.js'

describe('saved view filter schemas', () => {
  it('validates minimal project and initiative filters strictly', () => {
    const project = savedViewFilterSchemaFor('project')
    expect(project.safeParse({ v: 1, health: ['at-risk'] }).success).toBe(true)
    expect(project.safeParse({ v: 1, bogus: true }).success).toBe(false)
    expect(project.safeParse({ health: ['at-risk'] }).success).toBe(false)
    const initiative = savedViewFilterSchemaFor('initiative')
    expect(initiative.safeParse({ v: 1, ownerUserId: ['u'] }).success).toBe(
      true
    )
    expect(initiative.safeParse({ v: 1, leadUserId: ['u'] }).success).toBe(
      false
    )
  })

  it('requires a schemaVersion on progress snapshots', () => {
    expect(statusUpdateProgressSchema.safeParse({}).success).toBe(false)
    expect(
      statusUpdateProgressSchema.safeParse({ schemaVersion: 1, done: 3 })
        .success
    ).toBe(true)
  })
})
