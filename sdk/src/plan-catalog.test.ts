import { describe, expect, it, vi } from 'vitest'
import {
  createAccountSubscriptionInputSchema,
  createProjectsClient,
  importAiPlansInputSchema,
  listAiPlansQuerySchema,
  updateAccountSubscriptionInputSchema,
  updateAiPlanInputSchema,
  upsertAiPlanInputSchema,
} from './index.js'
import {
  aiPlanSchema as contractPlanSchema,
  accountSubscriptionSchema as contractSubscriptionSchema,
} from './contracts.js'
import { aiPlanSchema, accountSubscriptionSchema } from './plan-catalog.js'
import { testCredential } from './test-credential.js'

const planRecord = {
  id: 'aiplan_1',
  tenantId: null,
  shared: true,
  providerKey: 'anthropic',
  modelDeveloperKey: null,
  key: 'max',
  name: 'Max',
  aliases: ['Max 5x'],
  families: [
    { familyKey: 'claude-opus', familyName: 'Claude Opus', notes: null },
  ],
  kind: 'consumer',
  status: 'active',
  prices: [
    {
      amount: '100',
      currency: 'USD',
      period: 'month',
      billing: 'monthly',
      basis: 'plan',
      label: null,
    },
  ],
  buckets: [
    {
      key: 'seven_day_opus',
      kind: 'rolling',
      unit: 'percent',
      windowMinutes: 10080,
      scope: 'model',
      poolKey: null,
      notes: null,
    },
  ],
  trainsOnInputsByDefault: null,
  optOutAvailable: null,
  zeroRetentionAvailable: null,
  supersedesPlanId: 'aiplan_0',
  effectiveFrom: 1762000000,
  effectiveTo: null,
  sourceUrl: 'https://example.test/pricing',
  checkedAt: 1762640000,
  notes: null,
  createdAt: 1762640000,
  updatedAt: 1762640000,
}

const subscriptionRecord = {
  id: 'asub_1',
  accountRef: 'a'.repeat(64),
  planId: 'aiplan_1',
  priceAmount: '100',
  currency: 'USD',
  period: 'month',
  startedAt: 1760000000,
  renewsAt: 1762600000,
  renew: true,
  cancelledAt: null,
  notes: null,
  revision: 1,
  createdAt: 1760000000,
  updatedAt: 1760000000,
}

describe('plan catalog contracts', () => {
  it('exposes the same schemas from index and contracts', () => {
    expect(contractPlanSchema).toBe(aiPlanSchema)
    expect(contractSubscriptionSchema).toBe(accountSubscriptionSchema)
  })

  it('parses a plan with open bucket names and normalizes nullable fields', () => {
    expect(aiPlanSchema.parse(planRecord).buckets[0]?.key).toBe(
      'seven_day_opus'
    )
    const parsed = upsertAiPlanInputSchema.parse({
      providerKey: 'anthropic',
      name: 'Max',
      kind: 'consumer',
      buckets: [
        {
          key: 'new_window',
          kind: 'anything',
          unit: 'requests',
          scope: 'pool',
        },
      ],
      prices: [
        { amount: '17', currency: 'USD', period: 'month', billing: 'annual' },
      ],
    })
    expect(parsed.buckets?.[0]).toMatchObject({
      windowMinutes: null,
      poolKey: null,
      notes: null,
    })
    expect(parsed.prices?.[0]).toMatchObject({ basis: 'plan', label: null })
  })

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

describe('plan catalog client', () => {
  it('wires aiPlans and subscriptions to REST endpoints', async () => {
    const jsonResponse = (data: unknown) =>
      new Response(JSON.stringify({ data, error: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    const fetchMock = vi.fn<typeof fetch>()
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ outcome: 'created', plan: planRecord })
      )
      .mockResolvedValueOnce(
        jsonResponse({ results: [{ outcome: 'unchanged', plan: planRecord }] })
      )
      .mockResolvedValueOnce(jsonResponse({ plans: [planRecord] }))
      .mockResolvedValueOnce(jsonResponse(planRecord))
      .mockResolvedValueOnce(jsonResponse(planRecord))
      .mockResolvedValueOnce(
        jsonResponse({ ...planRecord, status: 'retired' })
      )
      .mockResolvedValueOnce(jsonResponse(subscriptionRecord))
      .mockResolvedValueOnce(
        jsonResponse({ subscriptions: [subscriptionRecord] })
      )
      .mockResolvedValueOnce(
        jsonResponse({ ...subscriptionRecord, history: [] })
      )
      .mockResolvedValueOnce(
        jsonResponse({ ...subscriptionRecord, revision: 2 })
      )

    const client = createProjectsClient({
      baseUrl: 'https://projects.example.test',
      credential: testCredential().credential,
      fetch: fetchMock,
    })
    const plan = {
      providerKey: 'anthropic',
      name: 'Max',
      kind: 'consumer' as const,
    }

    expect(
      (await client.delivery.aiPlans.upsert('org_1', plan)).data?.outcome
    ).toBe('created')
    expect(
      (await client.delivery.aiPlans.import('org_1', { plans: [plan] })).data
        ?.results
    ).toHaveLength(1)
    expect(
      (await client.delivery.aiPlans.list('org_1', { name: 'Max 5x' })).data
        ?.plans
    ).toHaveLength(1)
    expect(
      (await client.delivery.aiPlans.retrieve('org_1', 'aiplan_1')).data?.key
    ).toBe('max')
    expect(
      (
        await client.delivery.aiPlans.update('org_1', 'aiplan_1', {
          name: 'Max Updated',
        })
      ).data?.key
    ).toBe('max')
    expect(
      (await client.delivery.aiPlans.retire('org_1', 'aiplan_1')).data?.status
    ).toBe('retired')
    expect(
      (
        await client.delivery.subscriptions.create('org_1', {
          accountRef: 'a'.repeat(64),
          planId: 'aiplan_1',
          priceAmount: '100',
          currency: 'USD',
          period: 'month',
          startedAt: 1760000000,
        })
      ).data?.id
    ).toBe('asub_1')
    expect(
      (await client.delivery.subscriptions.list('org_1', { state: 'active' }))
        .data?.subscriptions
    ).toHaveLength(1)
    expect(
      (await client.delivery.subscriptions.retrieve('org_1', 'asub_1')).data
        ?.history
    ).toEqual([])
    expect(
      (
        await client.delivery.subscriptions.update('org_1', 'asub_1', {
          renew: false,
        })
      ).data?.revision
    ).toBe(2)

    const root = 'https://projects.example.test/v1/organizations/org_1/delivery'
    const calls = fetchMock.mock.calls.map(([url, init]) => [url, init?.method])
    expect(calls).toEqual([
      [`${root}/ai-plans`, 'POST'],
      [`${root}/ai-plans/import`, 'POST'],
      [`${root}/ai-plans?name=Max+5x`, 'GET'],
      [`${root}/ai-plans/aiplan_1`, 'GET'],
      [`${root}/ai-plans/aiplan_1`, 'PATCH'],
      [`${root}/ai-plans/aiplan_1/retire`, 'POST'],
      [`${root}/subscriptions`, 'POST'],
      [`${root}/subscriptions?state=active`, 'GET'],
      [`${root}/subscriptions/asub_1`, 'GET'],
      [`${root}/subscriptions/asub_1`, 'PATCH'],
    ])
  })
})
