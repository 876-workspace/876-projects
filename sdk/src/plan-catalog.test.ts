import { describe, expect, it } from 'vitest'
import { createAccountSubscriptionInputSchema, importAiPlansInputSchema, listAiPlansQuerySchema, updateAccountSubscriptionInputSchema, updateAiPlanInputSchema, upsertAiPlanInputSchema } from './index.js'

describe('plan catalog contracts', () => {

  it('rejects malformed plan input', () => {
    const valid = { providerKey: 'x', name: 'Y', kind: 'api' }
    expect(upsertAiPlanInputSchema.safeParse(valid).success).toBe(true)
    expect(
      upsertAiPlanInputSchema.safeParse({ ...valid, kind: 'other' }).success
    ).toBe(false)
    expect(
      upsertAiPlanInputSchema.safeParse({ ...valid, key: 'Has Space' }).success
    ).toBe(false)
    expect(
      upsertAiPlanInputSchema.safeParse({ ...valid, extra: 1 }).success
    ).toBe(false)
    expect(
      upsertAiPlanInputSchema.safeParse({
        ...valid,
        prices: [
          {
            amount: '-1',
            currency: 'USD',
            period: 'month',
            billing: 'monthly',
          },
        ],
      }).success
    ).toBe(false)
    expect(
      upsertAiPlanInputSchema.safeParse({
        ...valid,
        buckets: [
          { key: 'a', kind: 'k', unit: 'u', scope: 's' },
          { key: 'a', kind: 'k', unit: 'u', scope: 's' },
        ],
      }).success
    ).toBe(false)
    expect(importAiPlansInputSchema.safeParse({ plans: [] }).success).toBe(
      false
    )
    expect(
      listAiPlansQuerySchema.safeParse({ status: 'draft', name: 'Max 5x' })
        .success
    ).toBe(true)
    expect(
      upsertAiPlanInputSchema.safeParse({
        ...valid,
        families: [
          { familyKey: 'claude-opus' },
          { familyKey: 'claude-opus' },
        ],
      }).success
    ).toBe(false)
    expect(
      upsertAiPlanInputSchema.safeParse({
        ...valid,
        families: Array.from({ length: 51 }, (_, index) => ({
          familyKey: `fam-${index}`,
        })),
      }).success
    ).toBe(false)
    expect(updateAiPlanInputSchema.safeParse({}).success).toBe(false)
    expect(
      updateAiPlanInputSchema.safeParse({
        families: [{ familyKey: 'claude-sonnet', notes: 'Included' }],
      }).success
    ).toBe(true)
  })

  it('validates subscription writes', () => {
    const valid = {
      accountRef: 'a'.repeat(64),
      planId: 'aiplan_1',
      priceAmount: '20.50',
      currency: 'USD',
      period: 'month',
      startedAt: 1760000000,
    }
    expect(createAccountSubscriptionInputSchema.parse(valid).renew).toBe(true)
    expect(
      createAccountSubscriptionInputSchema.safeParse({
        ...valid,
        currency: 'usd',
      }).success
    ).toBe(false)
    expect(
      createAccountSubscriptionInputSchema.safeParse({
        ...valid,
        priceAmount: '1e3',
      }).success
    ).toBe(false)
    expect(updateAccountSubscriptionInputSchema.safeParse({}).success).toBe(
      false
    )
    expect(
      updateAccountSubscriptionInputSchema.safeParse({
        cancelledAt: 1763000000,
      }).success
    ).toBe(true)
  })
})
