import { expect, it } from 'vitest'
import { runSchema } from './types.js'

it('preserves attempts in the Run contract and validates outcomes', () => {
  const attempt = {
    issueId: 'issue',
    executionId: 'worker',
    number: 1,
    outcome: 'partial',
    briefId: 'brief',
    briefRevision: 2,
  }
  const schema = runSchema.pick({ attempts: true })
  expect(schema.parse({ attempts: [attempt] })).toEqual({ attempts: [attempt] })
  expect(
    schema.safeParse({ attempts: [{ ...attempt, outcome: 'canceled' }] }).success
  ).toBe(true)
  expect(schema.parse({})).toEqual({})
  expect(
    schema.safeParse({ attempts: [{ ...attempt, number: 0 }] }).success
  ).toBe(false)
  expect(
    schema.safeParse({ attempts: [{ ...attempt, outcome: 'running' }] }).success
  ).toBe(false)
})
