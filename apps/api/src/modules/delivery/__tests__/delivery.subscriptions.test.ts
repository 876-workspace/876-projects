import { readFileSync } from 'node:fs'
import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler, notFoundHandler } from '../../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import { catalogState, resetCatalogState } from './plan-catalog-fake.js'

vi.mock('../../../db/index.js', async () => {
  const fake = await import('./plan-catalog-fake.js')
  return { prisma: fake.catalogPrisma }
})

import { createDeliveryRouter } from '../delivery.routes.js'

const base = '/v1/organizations/org_1/delivery'
const hdr = { 'x-876-service-token': 'platform' }

function app() {
  const instance = express()
  instance.use(express.json())
  instance.use('/v1/organizations/:organizationId', createDeliveryRouter())
  instance.use(notFoundHandler)
  instance.use(errorHandler)
  return instance
}

async function createPlan(key: string, name: string, extra: object = {}) {
  const res = await request(app())
    .post(`${base}/ai-plans`)
    .set(hdr)
    .send({ providerKey: 'anthropic', key, name, kind: 'consumer', ...extra })
  expect(res.status).toBe(200)
  return res.body.data.plan.id as string
}

const subscriptionBody = (planId: string, extra: object = {}) => ({
  accountRef: 'ref_claude',
  planId,
  priceAmount: '100.0000',
  currency: 'USD',
  period: 'month',
  startedAt: 1_760_000_000,
  renewsAt: 1_762_600_000,
  ...extra,
})

describe('account subscriptions', () => {
  beforeEach(() => {
    resetCatalogState()
    setServiceAuthenticatorForTests(
      createFakeServiceAuthenticator({
        platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      })
    )
  })

  afterEach(() => {
    setServiceAuthenticatorForTests(null)
  })

  it('creates a subscription with its first history row', async () => {
    const planId = await createPlan('max-5x', 'Max 5x')
    const created = await request(app())
      .post(`${base}/subscriptions`)
      .set(hdr)
      .send(subscriptionBody(planId))
    expect(created.status).toBe(200)
    expect(created.body.data).toMatchObject({
      accountRef: 'ref_claude',
      planId,
      priceAmount: '100',
      currency: 'USD',
      period: 'month',
      renew: true,
      cancelledAt: null,
      revision: 1,
    })

    const detail = await request(app())
      .get(`${base}/subscriptions/${created.body.data.id}`)
      .set(hdr)
    expect(detail.body.data.history).toEqual([
      expect.objectContaining({
        revision: 1,
        changeKind: 'created',
        priceAmount: '100',
        planId,
      }),
    ])
  })

  it('appends history for each change and keeps earlier rows as they were', async () => {
    const planId = await createPlan('max-5x', 'Max 5x')
    const created = await request(app())
      .post(`${base}/subscriptions`)
      .set(hdr)
      .send(subscriptionBody(planId))
    const id = created.body.data.id as string

    const repriced = await request(app())
      .patch(`${base}/subscriptions/${id}`)
      .set(hdr)
      .send({ priceAmount: '90.50', renewsAt: 1_765_200_000 })
    expect(repriced.status).toBe(200)
    expect(repriced.body.data).toMatchObject({
      priceAmount: '90.5',
      revision: 2,
    })

    const cancelled = await request(app())
      .patch(`${base}/subscriptions/${id}`)
      .set(hdr)
      .send({ renew: false, cancelledAt: 1_763_000_000 })
    expect(cancelled.body.data).toMatchObject({
      renew: false,
      cancelledAt: 1_763_000_000,
      revision: 3,
    })

    const detail = await request(app())
      .get(`${base}/subscriptions/${id}`)
      .set(hdr)
    expect(
      detail.body.data.history.map(
        (h: { revision: number; changeKind: string; priceAmount: string }) => [
          h.revision,
          h.changeKind,
          h.priceAmount,
        ]
      )
    ).toEqual([
      [1, 'created', '100'],
      [2, 'updated', '90.5'],
      [3, 'cancelled', '90.5'],
    ])
    expect(detail.body.data.history[0].renewsAt).toBe(1_762_600_000)
    expect(detail.body.data.history[2].cancelledAt).toBe(1_763_000_000)
  })

  it('does not write a revision when nothing changed', async () => {
    const planId = await createPlan('max-5x', 'Max 5x')
    const created = await request(app())
      .post(`${base}/subscriptions`)
      .set(hdr)
      .send(subscriptionBody(planId))
    const same = await request(app())
      .patch(`${base}/subscriptions/${created.body.data.id}`)
      .set(hdr)
      .send({ priceAmount: '100', currency: 'USD' })
    expect(same.status).toBe(200)
    expect(same.body.data.revision).toBe(1)
    expect(catalogState.history).toHaveLength(1)
  })

  it('keeps the plan it was bought on when the plan is renamed', async () => {
    const oldPlan = await createPlan('max-5x', 'Max 5x')
    const created = await request(app())
      .post(`${base}/subscriptions`)
      .set(hdr)
      .send(subscriptionBody(oldPlan))
    await request(app()).post(`${base}/ai-plans`).set(hdr).send({
      providerKey: 'anthropic',
      key: 'max',
      name: 'Max',
      kind: 'consumer',
      supersedesKey: 'max-5x',
    })

    const unchanged = await request(app())
      .get(`${base}/subscriptions/${created.body.data.id}`)
      .set(hdr)
    expect(unchanged.body.data.planId).toBe(oldPlan)

    const newPlan = (
      await request(app())
        .get(`${base}/ai-plans`)
        .set(hdr)
        .query({ status: 'active' })
    ).body.data.plans[0].id
    const moved = await request(app())
      .patch(`${base}/subscriptions/${created.body.data.id}`)
      .set(hdr)
      .send({ planId: newPlan })
    expect(moved.body.data.planId).toBe(newPlan)
    const detail = await request(app())
      .get(`${base}/subscriptions/${created.body.data.id}`)
      .set(hdr)
    expect(
      detail.body.data.history.map((h: { planId: string }) => h.planId)
    ).toEqual([oldPlan, newPlan])
  })

  it('lists by account, plan and state', async () => {
    const planId = await createPlan('max-5x', 'Max 5x')
    const first = await request(app())
      .post(`${base}/subscriptions`)
      .set(hdr)
      .send(subscriptionBody(planId))
    await request(app())
      .post(`${base}/subscriptions`)
      .set(hdr)
      .send(
        subscriptionBody(planId, { accountRef: 'ref_codex', priceAmount: '20' })
      )
    await request(app())
      .patch(`${base}/subscriptions/${first.body.data.id}`)
      .set(hdr)
      .send({ cancelledAt: 1_763_000_000 })

    const list = async (query: Record<string, string>) =>
      (await request(app()).get(`${base}/subscriptions`).set(hdr).query(query))
        .body.data.subscriptions as Array<{ accountRef: string }>

    expect(await list({})).toHaveLength(2)
    expect((await list({ state: 'active' })).map((s) => s.accountRef)).toEqual([
      'ref_codex',
    ])
    expect(
      (await list({ state: 'cancelled' })).map((s) => s.accountRef)
    ).toEqual(['ref_claude'])
    expect(
      (await list({ accountRef: 'ref_codex' })).map((s) => s.accountRef)
    ).toEqual(['ref_codex'])
    expect(await list({ planId: 'other' })).toEqual([])
  })

  it('rejects unknown accounts, plans and subscriptions', async () => {
    const planId = await createPlan('max-5x', 'Max 5x')
    const noAccount = await request(app())
      .post(`${base}/subscriptions`)
      .set(hdr)
      .send(subscriptionBody(planId, { accountRef: 'ref_missing' }))
    expect(noAccount.status).toBe(404)
    const noPlan = await request(app())
      .post(`${base}/subscriptions`)
      .set(hdr)
      .send(subscriptionBody('aiplan_missing'))
    expect(noPlan.status).toBe(404)
    expect(catalogState.subscriptions).toHaveLength(0)
    const noSubscription = await request(app())
      .patch(`${base}/subscriptions/asub_missing`)
      .set(hdr)
      .send({ renew: false })
    expect(noSubscription.status).toBe(404)
    expect(
      (await request(app()).get(`${base}/subscriptions/asub_missing`).set(hdr))
        .status
    ).toBe(404)
  })

  it('allows subscribing to a shared plan and rejects another tenant plan with 404', async () => {
    catalogState.plans.push(
      {
        id: 'aiplan_shared',
        tenantId: null,
        providerKey: 'anthropic',
        modelDeveloperKey: 'anthropic',
        key: 'claude-pro',
        name: 'Claude Pro',
        kind: 'consumer',
        status: 'active',
        prices: [],
        buckets: [],
        trainsOnInputsByDefault: null,
        optOutAvailable: null,
        zeroRetentionAvailable: null,
        supersedesPlanId: null,
        effectiveFrom: null,
        effectiveTo: null,
        sourceUrl: null,
        checkedAt: null,
        notes: null,
        createdAt: 1_796_515_200n,
        updatedAt: 1_796_515_200n,
      },
      {
        id: 'aiplan_other_tenant',
        tenantId: 'tnt_2',
        providerKey: 'anthropic',
        modelDeveloperKey: 'anthropic',
        key: 'private-other',
        name: 'Other Private',
        kind: 'organization',
        status: 'active',
        prices: [],
        buckets: [],
        trainsOnInputsByDefault: null,
        optOutAvailable: null,
        zeroRetentionAvailable: null,
        supersedesPlanId: null,
        effectiveFrom: null,
        effectiveTo: null,
        sourceUrl: null,
        checkedAt: null,
        notes: null,
        createdAt: 1_796_515_200n,
        updatedAt: 1_796_515_200n,
      }
    )

    const otherTenantRes = await request(app())
      .post(`${base}/subscriptions`)
      .set(hdr)
      .send(subscriptionBody('aiplan_other_tenant'))
    expect(otherTenantRes.status).toBe(404)
    expect(otherTenantRes.body.error.code).toBe('projects/ai-plan-not-found')

    const sharedRes = await request(app())
      .post(`${base}/subscriptions`)
      .set(hdr)
      .send(subscriptionBody('aiplan_shared'))
    expect(sharedRes.status).toBe(200)
    expect(sharedRes.body.data.planId).toBe('aiplan_shared')

    const updateToOther = await request(app())
      .patch(`${base}/subscriptions/${sharedRes.body.data.id}`)
      .set(hdr)
      .send({ planId: 'aiplan_other_tenant' })
    expect(updateToOther.status).toBe(404)
    expect(updateToOther.body.error.code).toBe('projects/ai-plan-not-found')
  })

  it('validates amounts, currencies and empty updates', async () => {
    const planId = await createPlan('max-5x', 'Max 5x')
    for (const bad of [
      { priceAmount: '-5' },
      { priceAmount: '1e3' },
      { currency: 'usd' },
      { period: 'fortnight' },
    ]) {
      const res = await request(app())
        .post(`${base}/subscriptions`)
        .set(hdr)
        .send(subscriptionBody(planId, bad))
      expect(res.status).toBe(400)
    }
    const created = await request(app())
      .post(`${base}/subscriptions`)
      .set(hdr)
      .send(subscriptionBody(planId))
    const empty = await request(app())
      .patch(`${base}/subscriptions/${created.body.data.id}`)
      .set(hdr)
      .send({})
    expect(empty.status).toBe(400)
  })

  it('reports a conflict when another writer changed the subscription first', async () => {
    const planId = await createPlan('max-5x', 'Max 5x')
    const created = await request(app())
      .post(`${base}/subscriptions`)
      .set(hdr)
      .send(subscriptionBody(planId))
    catalogState.staleNextUpdate = true
    const res = await request(app())
      .patch(`${base}/subscriptions/${created.body.data.id}`)
      .set(hdr)
      .send({ priceAmount: '120' })
    expect(res.status).toBe(409)
    expect(catalogState.history).toHaveLength(1)
  })

  it('makes history rows immutable in the database', () => {
    const sql = readFileSync(
      new URL(
        '../../../../prisma/migrations/20261115140000_ai_plans_and_subscriptions/migration.sql',
        import.meta.url
      ),
      'utf8'
    )
    expect(sql).toMatch(
      /CREATE TRIGGER projects_subscription_history_immutable BEFORE UPDATE ON "projects_subscription_history"/
    )
  })
})
