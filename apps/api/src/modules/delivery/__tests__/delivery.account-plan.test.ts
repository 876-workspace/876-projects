import { describe, expect, it, vi } from 'vitest'
import { SEED_PLANS } from '@876/projects/ai-catalog/seed'
import {
  PLAN_KEY_BY_PROVIDER_LABEL,
  loadAccountPlansByIds,
  mapAccountPlanKey,
  resolveAccountPlan,
  type AccountPlanDb,
} from '../delivery.account-plan.js'
import { normalizeAliasKey } from '../delivery.plan-catalog-service.js'

type FakePlanRecord = {
  id: string
  tenantId: string | null
  providerKey: string
  key: string
  name: string
  prices: unknown
  buckets: unknown
  aliasKeys: string[]
}

function buildSeededFakeDb(extraPlans: FakePlanRecord[] = []) {
  const plans: FakePlanRecord[] = [
    ...SEED_PLANS.map((plan, index) => ({
      id: `aipl_seed_${index}_${plan.key}`,
      tenantId: null,
      providerKey: plan.providerKey,
      key: plan.key,
      name: plan.name,
      prices: plan.prices,
      buckets: plan.buckets,
      aliasKeys: plan.aliases.map(normalizeAliasKey),
    })),
    ...extraPlans,
  ]

  const findFirst = vi.fn(
    async ({
      where,
    }: {
      where: {
        tenantId?: string | null
        providerKey?: string
        key?: string
        aliases?: { some?: { aliasKey?: string | { in?: string[] } } }
      }
    }) => {
      const match = plans.find((row) => {
        if ('tenantId' in where && row.tenantId !== where.tenantId) return false
        if (where.providerKey && row.providerKey !== where.providerKey)
          return false
        if (where.key && row.key !== where.key) return false
        const aliasFilter = where.aliases?.some?.aliasKey
        if (typeof aliasFilter === 'string') {
          if (!row.aliasKeys.includes(aliasFilter)) return false
        } else if (aliasFilter?.in) {
          if (!aliasFilter.in.some((candidate) => row.aliasKeys.includes(candidate))) {
            return false
          }
        }
        return true
      })
      return match ?? null
    }
  )

  const findMany = vi.fn(
    async ({
      where,
    }: {
      where: {
        id?: { in?: string[] }
        OR?: Array<{ tenantId: string | null }>
      }
    }) => {
      const ids = where.id?.in ?? []
      const allowedTenants = where.OR?.map((clause) => clause.tenantId)
      return plans.filter((row) => {
        if (!ids.includes(row.id)) return false
        if (allowedTenants && !allowedTenants.includes(row.tenantId))
          return false
        return true
      })
    }
  )

  return {
    plans,
    db: { aiPlan: { findFirst, findMany } } as unknown as AccountPlanDb,
    findFirst,
    findMany,
  }
}

describe('resolveAccountPlan', () => {
  it.each([
    ['anthropic', 'pro', 'claude-pro', 'Claude Pro'],
    ['anthropic', 'max', 'claude-max', 'Claude Max'],
    ['anthropic', 'ultra', 'claude-ultra', 'Claude Ultra'],
    ['anthropic', 'team', 'claude-team-standard', 'Claude Team Standard'],
    ['openai', 'go', 'chatgpt-go', 'ChatGPT Go'],
    ['openai', 'plus', 'chatgpt-plus', 'ChatGPT Plus'],
    ['openai', 'pro-100', 'chatgpt-pro-100', 'ChatGPT Pro 100'],
    ['openai', 'pro-200', 'chatgpt-pro-200', 'ChatGPT Pro 200'],
    ['openai', 'pro-500', 'chatgpt-pro-500', 'ChatGPT Pro 500'],
    ['openai', 'pro', 'chatgpt-pro-200', 'ChatGPT Pro 200'],
    ['google', 'plus', 'google-ai-plus', 'Google AI Plus'],
    ['google', 'pro', 'google-ai-pro', 'Google AI Pro'],
    ['google', 'ultra', 'google-ai-ultra-5x', 'Google AI Ultra 5x'],
  ])(
    'resolves %s / %s to seeded shared plan %s',
    async (providerKey, planLabel, expectedKey, expectedName) => {
      const { db } = buildSeededFakeDb()
      expect(mapAccountPlanKey(providerKey, planLabel)).toBe(expectedKey)

      const plan = await resolveAccountPlan({ providerKey, planLabel }, db)
      expect(plan).not.toBeNull()
      expect(plan).toMatchObject({
        key: expectedKey,
        name: expectedName,
      })
      expect(plan!.prices.length).toBeGreaterThan(0)
      expect(Object.keys(plan!.prices[0]!).sort()).toEqual([
        'amount',
        'currency',
        'period',
      ])
      expect(plan!.buckets.length).toBeGreaterThan(0)
      expect(Object.keys(plan!.buckets[0]!).sort()).toEqual([
        'key',
        'notes',
        'windowMinutes',
      ])
    }
  )

  it('maps every non-null key in PLAN_KEY_BY_PROVIDER_LABEL to a plan present in SEED_PLANS', () => {
    const seededByProviderAndKey = new Set(
      SEED_PLANS.map((plan) => `${plan.providerKey}:${plan.key}`)
    )
    for (const [providerKey, labels] of Object.entries(
      PLAN_KEY_BY_PROVIDER_LABEL
    )) {
      for (const [label, planKey] of Object.entries(labels)) {
        if (planKey === null) continue
        expect(
          seededByProviderAndKey.has(`${providerKey}:${planKey}`),
          `Missing seeded plan for ${providerKey}/${label} -> ${planKey}`
        ).toBe(true)
      }
    }
  })

  it('returns null for google / free without querying the catalogue', async () => {
    const { db, findFirst } = buildSeededFakeDb()
    expect(mapAccountPlanKey('google', 'free')).toBeNull()
    expect(
      await resolveAccountPlan({ providerKey: 'google', planLabel: 'free' }, db)
    ).toBeNull()
    expect(findFirst).not.toHaveBeenCalled()
  })

  it('normalizes case and whitespace on provider and label', async () => {
    const { db } = buildSeededFakeDb()
    const plan = await resolveAccountPlan(
      { providerKey: ' OpenAI ', planLabel: '  PRO-200  ' },
      db
    )
    expect(plan?.key).toBe('chatgpt-pro-200')
  })

  it('falls back to a shared AiPlanAlias match when not in the static table', async () => {
    const { db } = buildSeededFakeDb()
    const plan = await resolveAccountPlan(
      { providerKey: 'anthropic', planLabel: 'Max 20x' },
      db
    )
    expect(plan).toMatchObject({
      key: 'claude-ultra',
      name: 'Claude Ultra',
    })
  })

  it('returns null for unknown labels, empty labels, and tenant-private plans', async () => {
    const { db } = buildSeededFakeDb([
      {
        id: 'aipl_private',
        tenantId: 'tnt_1',
        providerKey: 'anthropic',
        key: 'custom-tier',
        name: 'Custom Tier',
        prices: [],
        buckets: [],
        aliasKeys: ['secret-tier'],
      },
    ])
    expect(
      await resolveAccountPlan(
        { providerKey: 'anthropic', planLabel: 'unknown-tier' },
        db
      )
    ).toBeNull()
    expect(
      await resolveAccountPlan(
        { providerKey: 'anthropic', planLabel: 'secret-tier' },
        db
      )
    ).toBeNull()
    expect(
      await resolveAccountPlan({ providerKey: 'anthropic', planLabel: '   ' }, db)
    ).toBeNull()
    expect(
      await resolveAccountPlan({ providerKey: 'anthropic', planLabel: null }, db)
    ).toBeNull()
  })
})

describe('loadAccountPlansByIds', () => {
  it('skips querying when no plan ids are passed', async () => {
    const { db, findMany } = buildSeededFakeDb()
    const loaded = await loadAccountPlansByIds('tnt_1', [], db)
    expect(loaded.size).toBe(0)
    expect(findMany).not.toHaveBeenCalled()
  })

  it('loads shared and same-tenant plans while excluding other tenants', async () => {
    const { db, plans } = buildSeededFakeDb([
      {
        id: 'aipl_t1',
        tenantId: 'tnt_1',
        providerKey: 'anthropic',
        key: 'team-custom',
        name: 'Team Custom',
        prices: [{ amount: '40', currency: 'USD', period: 'month' }],
        buckets: [{ key: 'weekly', windowMinutes: 10080, notes: 'Custom pool' }],
        aliasKeys: [],
      },
      {
        id: 'aipl_t2',
        tenantId: 'tnt_2',
        providerKey: 'anthropic',
        key: 'other-custom',
        name: 'Other Custom',
        prices: [],
        buckets: [],
        aliasKeys: [],
      },
    ])
    const sharedPro = plans.find((plan) => plan.key === 'claude-pro')!
    const loaded = await loadAccountPlansByIds(
      'tnt_1',
      [sharedPro.id, 'aipl_t1', 'aipl_t2', sharedPro.id],
      db
    )
    expect([...loaded.keys()].sort()).toEqual([sharedPro.id, 'aipl_t1'].sort())
    expect(loaded.get(sharedPro.id)).toMatchObject({
      id: sharedPro.id,
      key: 'claude-pro',
      name: 'Claude Pro',
    })
    expect(loaded.get('aipl_t1')).toEqual({
      id: 'aipl_t1',
      key: 'team-custom',
      name: 'Team Custom',
      prices: [{ amount: '40', currency: 'USD', period: 'month' }],
      buckets: [{ key: 'weekly', windowMinutes: 10080, notes: 'Custom pool' }],
    })
    expect(loaded.has('aipl_t2')).toBe(false)
  })
})
