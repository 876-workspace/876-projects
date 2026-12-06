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

function createTestApp() {
  const instance = express()
  instance.use(express.json())
  instance.use('/v1/organizations/:organizationId', createDeliveryRouter())
  instance.use(notFoundHandler)
  instance.use(errorHandler)
  return instance
}

const monthly = (amount: string) => ({
  amount,
  currency: 'USD',
  period: 'month',
  billing: 'monthly',
})

type PlanBody = {
  id: string
  key: string
  status: string
  name: string
  effectiveTo: number | null
  updatedAt: number
}

async function importPlans(plans: unknown[]) {
  return request(createTestApp())
    .post(`${base}/ai-plans/import`)
    .set(hdr)
    .send({ plans })
}

async function listPlans(query: Record<string, string> = {}) {
  const res = await request(createTestApp())
    .get(`${base}/ai-plans`)
    .set(hdr)
    .query(query)
  expect(res.status).toBe(200)
  return res.body.data.plans as PlanBody[]
}

describe('AI plan catalog', () => {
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

  it('requires a service credential', async () => {
    const res = await request(createTestApp()).get(`${base}/ai-plans`)
    expect(res.status).toBe(401)
  })

  it('renames a plan with a new row, a supersedes link and an alias (Max 5x to Max)', async () => {
    const first = await importPlans([
      {
        providerKey: 'anthropic',
        key: 'max-5x',
        name: 'Max 5x',
        kind: 'consumer',
        prices: [monthly('100')],
        sourceUrl: 'https://example.test/pricing',
        checkedAt: 1_760_000_000,
      },
    ])
    expect(first.status).toBe(200)
    expect(first.body.data.results[0].outcome).toBe('created')
    const oldId = first.body.data.results[0].plan.id

    const renamed = await importPlans([
      {
        providerKey: 'anthropic',
        key: 'max',
        name: 'Max',
        kind: 'consumer',
        prices: [monthly('100')],
        supersedesKey: 'max-5x',
        effectiveFrom: 1_762_000_000,
      },
    ])
    expect(renamed.status).toBe(200)
    const next = renamed.body.data.results[0].plan
    expect(next).toMatchObject({
      name: 'Max',
      status: 'active',
      supersedesPlanId: oldId,
      aliases: ['Max 5x'],
    })

    const old = (await listPlans({ providerKey: 'anthropic' })).find(
      (plan) => plan.id === oldId
    )
    expect(old).toMatchObject({
      status: 'renamed',
      name: 'Max 5x',
      effectiveTo: 1_762_000_000,
    })

    const active = await listPlans({ status: 'active', name: 'max 5X' })
    expect(active.map((plan) => plan.key)).toEqual(['max'])

    const again = await importPlans([
      {
        providerKey: 'anthropic',
        key: 'max',
        name: 'Max',
        kind: 'consumer',
        prices: [monthly('100')],
        supersedesKey: 'max-5x',
        effectiveFrom: 1_762_000_000,
      },
    ])
    expect(again.body.data.results[0].outcome).toBe('unchanged')
    expect(catalogState.aliases).toHaveLength(1)
  })

  it('carries earlier names forward when a renamed plan is renamed again', async () => {
    await importPlans([
      {
        providerKey: 'anthropic',
        key: 'max-5x',
        name: 'Max 5x',
        kind: 'consumer',
      },
    ])
    await importPlans([
      {
        providerKey: 'anthropic',
        key: 'max',
        name: 'Max',
        kind: 'consumer',
        supersedesKey: 'max-5x',
      },
    ])
    const third = await importPlans([
      {
        providerKey: 'anthropic',
        key: 'max-plus',
        name: 'Max Plus',
        kind: 'consumer',
        supersedesKey: 'max',
      },
    ])
    expect(third.body.data.results[0].plan.aliases.sort()).toEqual([
      'Max',
      'Max 5x',
    ])
  })

  it('adds a new tier as one new row and leaves existing rows alone (OpenAI Pro 500)', async () => {
    await importPlans([
      {
        providerKey: 'openai',
        key: 'plus',
        name: 'Plus',
        kind: 'consumer',
        prices: [monthly('20')],
      },
      {
        providerKey: 'openai',
        key: 'pro-100',
        name: 'Pro 100',
        kind: 'consumer',
        prices: [monthly('100')],
      },
    ])
    const before = (await listPlans({ providerKey: 'openai' })).map((p) => ({
      id: p.id,
      updatedAt: p.updatedAt,
      status: p.status,
    }))

    const added = await importPlans([
      {
        providerKey: 'openai',
        key: 'plus',
        name: 'Plus',
        kind: 'consumer',
        prices: [monthly('20')],
      },
      {
        providerKey: 'openai',
        key: 'pro-100',
        name: 'Pro 100',
        kind: 'consumer',
        prices: [monthly('100')],
      },
      {
        providerKey: 'openai',
        key: 'pro-500',
        name: 'Pro 500',
        kind: 'consumer',
        prices: [monthly('500')],
        buckets: [
          {
            key: 'codex',
            kind: 'rolling',
            unit: 'percent',
            windowMinutes: 300,
            scope: 'account',
          },
        ],
      },
    ])
    expect(
      added.body.data.results.map((r: { outcome: string }) => r.outcome)
    ).toEqual(['unchanged', 'unchanged', 'created'])

    const after = await listPlans({ providerKey: 'openai' })
    expect(after).toHaveLength(3)
    expect(after.filter((p) => before.some((b) => b.id === p.id))).toEqual(
      expect.arrayContaining(
        before.map((b) =>
          expect.objectContaining({
            id: b.id,
            updatedAt: b.updatedAt,
            status: b.status,
          })
        )
      )
    )
    expect(after.find((p) => p.key === 'pro-500')).toMatchObject({
      status: 'active',
      supersedesPlanId: null,
      buckets: [
        {
          key: 'codex',
          kind: 'rolling',
          unit: 'percent',
          windowMinutes: 300,
          scope: 'account',
          poolKey: null,
          notes: null,
        },
      ],
    })
  })

  it('keeps draft rows as drafts and does not retire the old plan for a draft successor', async () => {
    await importPlans([
      { providerKey: 'google', key: 'pro', name: 'Pro', kind: 'consumer' },
    ])
    const draft = await importPlans([
      {
        providerKey: 'google',
        key: 'ai-pro',
        name: 'AI Pro',
        kind: 'consumer',
        status: 'draft',
        supersedesKey: 'pro',
      },
    ])
    expect(draft.body.data.results[0].plan.status).toBe('draft')
    expect(
      (await listPlans({ providerKey: 'google', status: 'active' })).map(
        (p) => p.key
      )
    ).toEqual(['pro'])

    const approved = await importPlans([
      {
        providerKey: 'google',
        key: 'ai-pro',
        name: 'AI Pro',
        kind: 'consumer',
        status: 'active',
        supersedesKey: 'pro',
      },
    ])
    expect(approved.body.data.results[0].outcome).toBe('updated')
    expect(
      (await listPlans({ providerKey: 'google', status: 'active' })).map(
        (p) => p.key
      )
    ).toEqual(['ai-pro'])
  })

  it('stores data treatment and unknown values as null', async () => {
    const res = await importPlans([
      {
        providerKey: 'meta',
        name: 'Muse Code Plus',
        kind: 'coding',
        modelDeveloperKey: 'meta',
        trainsOnInputsByDefault: true,
        optOutAvailable: false,
      },
    ])
    expect(res.body.data.results[0].plan).toMatchObject({
      key: 'muse-code-plus',
      modelDeveloperKey: 'meta',
      trainsOnInputsByDefault: true,
      optOutAvailable: false,
      zeroRetentionAvailable: null,
    })
  })

  it('retires a plan and stamps the end date', async () => {
    await importPlans([
      { providerKey: 'x', key: 'old', name: 'Old Tier', kind: 'api' },
    ])
    const retired = await request(createTestApp())
      .post(`${base}/ai-plans`)
      .set(hdr)
      .send({
        providerKey: 'x',
        key: 'old',
        name: 'Old Tier',
        kind: 'api',
        status: 'retired',
      })
    expect(retired.status).toBe(200)
    expect(retired.body.data.outcome).toBe('updated')
    expect(retired.body.data.plan.status).toBe('retired')
    expect(retired.body.data.plan.effectiveTo).toBeGreaterThan(0)
  })

  it('applies an import all or nothing', async () => {
    const res = await importPlans([
      { providerKey: 'x', key: 'fine', name: 'Fine', kind: 'api' },
      {
        providerKey: 'x',
        key: 'broken',
        name: 'Broken',
        kind: 'api',
        supersedesKey: 'missing',
      },
    ])
    expect(res.status).toBe(400)
    expect(await listPlans()).toEqual([])
  })

  it('rejects malformed plans', async () => {
    const duplicateBuckets = await importPlans([
      {
        providerKey: 'x',
        name: 'Dup',
        kind: 'api',
        buckets: [
          { key: 'a', kind: 'rolling', unit: 'percent', scope: 'account' },
          { key: 'a', kind: 'weekly', unit: 'percent', scope: 'account' },
        ],
      },
    ])
    expect(duplicateBuckets.status).toBe(400)
    expect(
      (
        await importPlans([
          {
            providerKey: 'x',
            name: 'Bad',
            kind: 'api',
            prices: [{ ...monthly('1.234567'), currency: 'usd' }],
          },
        ])
      ).status
    ).toBe(400)
    expect(
      (await importPlans([{ providerKey: 'x', name: 'Bad', kind: 'made-up' }]))
        .status
    ).toBe(400)
    expect((await importPlans([])).status).toBe(400)
  })

  it('retrieves a plan by id and reports a missing one', async () => {
    const created = await importPlans([
      { providerKey: 'x', key: 'one', name: 'One', kind: 'api' },
    ])
    const id = created.body.data.results[0].plan.id
    const found = await request(createTestApp())
      .get(`${base}/ai-plans/${id}`)
      .set(hdr)
    expect(found.status).toBe(200)
    expect(found.body.data.key).toBe('one')
    const missing = await request(createTestApp())
      .get(`${base}/ai-plans/nope`)
      .set(hdr)
    expect(missing.status).toBe(404)
  })

  it('lists shared and own plans with joined family names, excluding other tenants', async () => {
    catalogState.modelFamilies.push(
      { key: 'claude-opus', name: 'Claude Opus' },
      { key: 'claude-sonnet', name: 'Claude Sonnet' }
    )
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
        sourceUrl: 'https://claude.com/pricing',
        checkedAt: 1_796_515_200n,
        notes: null,
        createdAt: 1_796_515_200n,
        updatedAt: 1_796_515_200n,
      },
      {
        id: 'aiplan_other_tenant',
        tenantId: 'tnt_2',
        providerKey: 'anthropic',
        modelDeveloperKey: 'anthropic',
        key: 'secret-enterprise',
        name: 'Other Tenant Plan',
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
        createdAt: 1_796_515_201n,
        updatedAt: 1_796_515_201n,
      }
    )
    catalogState.families.push(
      {
        id: 'aiplfm_1',
        planId: 'aiplan_shared',
        familyKey: 'claude-opus',
        notes: 'Flagship',
        createdAt: 1_796_515_200n,
      },
      {
        id: 'aiplfm_2',
        planId: 'aiplan_shared',
        familyKey: 'future-family',
        notes: null,
        createdAt: 1_796_515_201n,
      }
    )

    const created = await request(createTestApp())
      .post(`${base}/ai-plans`)
      .set(hdr)
      .send({
        providerKey: 'anthropic',
        key: 'claude-pro',
        name: 'Claude Pro (Enterprise Override)',
        kind: 'organization',
        families: [
          { familyKey: 'claude-sonnet', notes: 'Primary coding tier' },
        ],
      })
    expect(created.status).toBe(200)
    expect(created.body.data.plan).toMatchObject({
      tenantId: 'tnt_1',
      shared: false,
      key: 'claude-pro',
      families: [
        {
          familyKey: 'claude-sonnet',
          familyName: 'Claude Sonnet',
          notes: 'Primary coding tier',
        },
      ],
    })

    const listed = await request(createTestApp())
      .get(`${base}/ai-plans`)
      .set(hdr)
    expect(listed.status).toBe(200)
    const plans = listed.body.data.plans as Array<{
      id: string
      tenantId: string | null
      shared: boolean
      families: Array<{
        familyKey: string
        familyName: string | null
        notes: string | null
      }>
    }>
    expect(plans.map((p) => p.id)).toEqual([
      'aiplan_shared',
      created.body.data.plan.id,
    ])
    expect(plans[0]).toMatchObject({
      id: 'aiplan_shared',
      tenantId: null,
      shared: true,
      families: [
        { familyKey: 'claude-opus', familyName: 'Claude Opus', notes: 'Flagship' },
        { familyKey: 'future-family', familyName: null, notes: null },
      ],
    })
  })

  it('rejects update and retire on shared plans with 403 projects/ai-plan-shared', async () => {
    catalogState.plans.push({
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
    })

    const patchRes = await request(createTestApp())
      .patch(`${base}/ai-plans/aiplan_shared`)
      .set(hdr)
      .send({ name: 'Hacked' })
    expect(patchRes.status).toBe(403)
    expect(patchRes.body.error).toMatchObject({
      code: 'projects/ai-plan-shared',
      message: "Shared plans can't be changed. Create a private plan instead.",
    })

    const retireRes = await request(createTestApp())
      .post(`${base}/ai-plans/aiplan_shared/retire`)
      .set(hdr)
    expect(retireRes.status).toBe(403)
    expect(retireRes.body.error).toMatchObject({
      code: 'projects/ai-plan-shared',
      message: "Shared plans can't be changed. Create a private plan instead.",
    })
  })

  it('updates families and retires a private tenant plan', async () => {
    catalogState.modelFamilies.push(
      { key: 'gpt-sol', name: 'GPT Sol' },
      { key: 'gpt-terra', name: 'GPT Terra' }
    )
    const created = await request(createTestApp())
      .post(`${base}/ai-plans`)
      .set(hdr)
      .send({
        providerKey: 'openai',
        key: 'private-team',
        name: 'Private Team',
        kind: 'organization',
        families: [{ familyKey: 'gpt-sol' }],
      })
    expect(created.status).toBe(200)
    const planId = created.body.data.plan.id as string

    const updated = await request(createTestApp())
      .patch(`${base}/ai-plans/${planId}`)
      .set(hdr)
      .send({
        name: 'Private Team Plus',
        families: [
          { familyKey: 'gpt-sol', notes: 'Standard' },
          { familyKey: 'gpt-terra', notes: 'Heavy' },
        ],
      })
    expect(updated.status).toBe(200)
    expect(updated.body.data).toMatchObject({
      name: 'Private Team Plus',
      shared: false,
      families: [
        { familyKey: 'gpt-sol', familyName: 'GPT Sol', notes: 'Standard' },
        { familyKey: 'gpt-terra', familyName: 'GPT Terra', notes: 'Heavy' },
      ],
    })

    const retired = await request(createTestApp())
      .post(`${base}/ai-plans/${planId}/retire`)
      .set(hdr)
    expect(retired.status).toBe(200)
    expect(retired.body.data.status).toBe('retired')
    expect(retired.body.data.effectiveTo).toBeGreaterThan(0)
  })
})
