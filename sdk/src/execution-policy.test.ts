import { describe, expect, it } from 'vitest'
import { updateAccountInputSchema, upsertAccountInputSchema } from './index.js'

describe('execution policy contracts', () => {

  it('lets only an account update, not an upsert, state data treatment', () => {
    expect(
      updateAccountInputSchema.safeParse({
        trainsOnInputs: false,
        zeroRetention: null,
        actorUserId: 'user_1',
      }).success
    ).toBe(true)
    expect(
      updateAccountInputSchema.safeParse({ actorUserId: 'user_1' }).success
    ).toBe(false)
    expect(
      upsertAccountInputSchema.safeParse({
        accountRef: 'a',
        providerKey: 'anthropic',
        label: 'l',
        kind: 'subscription',
        trainsOnInputs: false,
      }).success
    ).toBe(false)
  })
})
