// Loosely typed on purpose: this stands in for Prisma's generated client.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>

/** Stand-in for Prisma's Decimal: the code under test only reads `toFixed()`. */
class FakeDecimal {
  constructor(private readonly value: string) {}
  toFixed() {
    return this.value
  }
}

export const catalogState = {
  plans: [] as Row[],
  aliases: [] as Row[],
  families: [] as Row[],
  modelFamilies: [] as Row[],
  subscriptions: [] as Row[],
  history: [] as Row[],
  accounts: [] as Row[],
  /** When set, the next subscription update behaves as if another writer won. */
  staleNextUpdate: false,
}

export function resetCatalogState() {
  catalogState.plans = []
  catalogState.aliases = []
  catalogState.families = []
  catalogState.modelFamilies = []
  catalogState.subscriptions = []
  catalogState.history = []
  catalogState.accounts = [
    { id: 'acct_1', tenantId: 'tnt_1', accountRef: 'ref_claude' },
    { id: 'acct_2', tenantId: 'tnt_1', accountRef: 'ref_codex' },
    { id: 'acct_3', tenantId: 'tnt_2', accountRef: 'ref_other' },
  ]
  catalogState.staleNextUpdate = false
}

const withPlanRelations = (row: Row, include?: Row) => ({
  ...row,
  ...(include?.aliases
    ? { aliases: catalogState.aliases.filter((a) => a.planId === row.id) }
    : {}),
  ...(include?.families
    ? { families: catalogState.families.filter((f) => f.planId === row.id) }
    : {}),
})

const withSubscriptionRelations = (row: Row, include?: Row) => ({
  ...row,
  ...(include?.account
    ? {
        account: {
          accountRef: catalogState.accounts.find((a) => a.id === row.accountId)
            ?.accountRef,
        },
      }
    : {}),
  ...(include?.history
    ? {
        history: catalogState.history
          .filter((h) => h.subscriptionId === row.id)
          .sort((a, b) => a.revision - b.revision),
      }
    : {}),
})

const toDecimal = (data: Row) =>
  typeof data.priceAmount === 'string'
    ? { ...data, priceAmount: new FakeDecimal(data.priceAmount) }
    : data

const planDefaults = {
  modelDeveloperKey: null,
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
}

function matchesPlanWhere(row: Row, where: Row | undefined): boolean {
  if (!where) return true
  if (where.AND) {
    const list = Array.isArray(where.AND) ? where.AND : [where.AND]
    if (!list.every((clause) => matchesPlanWhere(row, clause))) return false
  }
  if (where.OR) {
    if (!(where.OR as Row[]).some((clause) => matchesPlanWhere(row, clause))) {
      return false
    }
  }
  if ('id' in where && row.id !== where.id) return false
  if ('tenantId' in where) {
    if (
      where.tenantId !== null &&
      typeof where.tenantId === 'object' &&
      'not' in where.tenantId
    ) {
      if (row.tenantId === where.tenantId.not) return false
    } else if (row.tenantId !== where.tenantId) {
      return false
    }
  }
  for (const field of ['providerKey', 'key', 'kind', 'status']) {
    if (field in where && where[field] !== undefined && row[field] !== where[field]) {
      return false
    }
  }
  if (where.name?.equals !== undefined) {
    if (row.name.toLowerCase() !== String(where.name.equals).toLowerCase()) {
      return false
    }
  }
  if (where.aliases?.some?.aliasKey !== undefined) {
    const aliasHit = catalogState.aliases.some(
      (a) => a.planId === row.id && a.aliasKey === where.aliases.some.aliasKey
    )
    if (!aliasHit) return false
  }
  return true
}

const tx = {
  account: {
    findUnique: async ({ where }: Row) => {
      const { tenantId, accountRef } = where.tenantId_accountRef
      return (
        catalogState.accounts.find(
          (a) => a.tenantId === tenantId && a.accountRef === accountRef
        ) ?? null
      )
    },
  },
  aiModelFamily: {
    findMany: async ({ where }: Row) => {
      const keys = (where?.key?.in as string[] | undefined) ?? []
      return catalogState.modelFamilies
        .filter((family) => keys.includes(family.key))
        .map((family) => ({ key: family.key, name: family.name }))
    },
  },
  aiPlan: {
    findUnique: async ({ where, include }: Row) => {
      const { tenantId, providerKey, key } = where.tenantId_providerKey_key
      const row = catalogState.plans.find(
        (p) =>
          p.tenantId === tenantId &&
          p.providerKey === providerKey &&
          p.key === key
      )
      return row ? withPlanRelations(row, include) : null
    },
    findFirst: async ({ where, include }: Row) => {
      const row = catalogState.plans.find((p) => matchesPlanWhere(p, where))
      return row ? withPlanRelations(row, include) : null
    },
    findMany: async ({ where, include }: Row) =>
      catalogState.plans
        .filter((row) => matchesPlanWhere(row, where))
        .map((row) => withPlanRelations(row, include)),
    create: async ({ data, include }: Row) => {
      const row = { ...planDefaults, ...data }
      catalogState.plans.push(row)
      return withPlanRelations(row, include)
    },
    update: async ({ where, data, include }: Row) => {
      const row = catalogState.plans.find((p) => p.id === where.id)
      if (!row) throw new Error('plan missing')
      Object.assign(row, data)
      return withPlanRelations(row, include)
    },
    updateMany: async ({ where, data }: Row) => {
      let count = 0
      for (const row of catalogState.plans) {
        if (
          where?.supersedesPlanId !== undefined &&
          row.supersedesPlanId !== where.supersedesPlanId
        ) {
          continue
        }
        Object.assign(row, data)
        count += 1
      }
      return { count }
    },
    delete: async ({ where }: Row) => {
      const index = catalogState.plans.findIndex((p) => p.id === where.id)
      if (index === -1) throw new Error('plan missing')
      const [removed] = catalogState.plans.splice(index, 1)
      catalogState.aliases = catalogState.aliases.filter(
        (a) => a.planId !== where.id
      )
      catalogState.families = catalogState.families.filter(
        (f) => f.planId !== where.id
      )
      return removed
    },
  },
  aiPlanAlias: {
    findMany: async ({ where }: Row) =>
      catalogState.aliases.filter(
        (a) => !where?.planId || a.planId === where.planId
      ),
    createMany: async ({ data }: Row) => {
      for (const alias of data as Row[]) {
        const duplicate = catalogState.aliases.some(
          (a) => a.planId === alias.planId && a.aliasKey === alias.aliasKey
        )
        if (!duplicate) catalogState.aliases.push(alias)
      }
      return { count: data.length }
    },
    update: async ({ where, data }: Row) => {
      const row = catalogState.aliases.find((a) => a.id === where.id)
      if (!row) throw new Error('alias missing')
      Object.assign(row, data)
      return row
    },
    delete: async ({ where }: Row) => {
      const index = catalogState.aliases.findIndex((a) => a.id === where.id)
      if (index === -1) throw new Error('alias missing')
      const [removed] = catalogState.aliases.splice(index, 1)
      return removed
    },
    deleteMany: async ({ where }: Row) => {
      const before = catalogState.aliases.length
      catalogState.aliases = catalogState.aliases.filter(
        (a) => a.planId !== where?.planId
      )
      return { count: before - catalogState.aliases.length }
    },
  },
  aiPlanModelFamily: {
    createMany: async ({ data }: Row) => {
      for (const entry of data as Row[]) {
        const duplicate = catalogState.families.some(
          (f) =>
            f.planId === entry.planId && f.familyKey === entry.familyKey
        )
        if (!duplicate) catalogState.families.push(entry)
      }
      return { count: data.length }
    },
    deleteMany: async ({ where }: Row) => {
      const before = catalogState.families.length
      catalogState.families = catalogState.families.filter(
        (f) => f.planId !== where?.planId
      )
      return { count: before - catalogState.families.length }
    },
  },
  subscription: {
    create: async ({ data, include }: Row) => {
      const row = toDecimal(data)
      catalogState.subscriptions.push(row)
      return withSubscriptionRelations(row, include)
    },
    count: async ({ where }: Row) =>
      catalogState.subscriptions.filter(
        (s) => !where?.planId || s.planId === where.planId
      ).length,
    findFirst: async ({ where, include }: Row) => {
      const row = catalogState.subscriptions.find(
        (s) => s.tenantId === where.tenantId && s.id === where.id
      )
      return row ? withSubscriptionRelations(row, include) : null
    },
    findMany: async ({ where, include }: Row) =>
      catalogState.subscriptions
        .filter((s) => {
          if (s.tenantId !== where.tenantId) return false
          if (where.planId && s.planId !== where.planId) return false
          if (where.account) {
            const account = catalogState.accounts.find(
              (a) => a.id === s.accountId
            )
            if (account?.accountRef !== where.account.accountRef) return false
          }
          if (where.cancelledAt === null && s.cancelledAt !== null) return false
          if (where.cancelledAt?.not === null && s.cancelledAt === null)
            return false
          return true
        })
        .map((s) => withSubscriptionRelations(s, include)),
    updateMany: async ({ where, data }: Row) => {
      if (where.planId !== undefined && where.id === undefined) {
        let count = 0
        for (const row of catalogState.subscriptions) {
          if (row.planId !== where.planId) continue
          Object.assign(row, toDecimal(data))
          count += 1
        }
        return { count }
      }
      const row = catalogState.subscriptions.find((s) => s.id === where.id)
      if (
        !row ||
        row.revision !== where.revision ||
        catalogState.staleNextUpdate
      ) {
        catalogState.staleNextUpdate = false
        return { count: 0 }
      }
      Object.assign(row, toDecimal(data))
      return { count: 1 }
    },
  },
  subscriptionHistory: {
    create: async ({ data }: Row) => {
      const duplicate = catalogState.history.some(
        (h) =>
          h.subscriptionId === data.subscriptionId &&
          h.revision === data.revision
      )
      if (duplicate) throw new Error('duplicate history revision')
      catalogState.history.push(toDecimal(data))
      return data
    },
  },
}

export const catalogPrisma = {
  ...tx,
  tenant: {
    findUnique: async ({ where }: Row) => {
      if (where.organizationId === 'org_1') {
        return { id: 'tnt_1', organizationId: 'org_1' }
      }
      if (where.organizationId === 'org_2') {
        return { id: 'tnt_2', organizationId: 'org_2' }
      }
      return null
    },
  },
  organizationModule: {
    findFirst: async () => ({ isEnabled: true }),
    findUnique: async () => ({ isEnabled: true }),
  },
  /** Runs the work against the shared state and restores it if the work throws. */
  $transaction: async <T>(work: (client: typeof tx) => Promise<T>) => {
    const snapshot = {
      plans: catalogState.plans.map((r) => ({ ...r })),
      aliases: catalogState.aliases.map((r) => ({ ...r })),
      families: catalogState.families.map((r) => ({ ...r })),
      subscriptions: catalogState.subscriptions.map((r) => ({ ...r })),
      history: catalogState.history.map((r) => ({ ...r })),
    }
    try {
      return await work(tx)
    } catch (error) {
      Object.assign(catalogState, snapshot)
      throw error
    }
  },
}
