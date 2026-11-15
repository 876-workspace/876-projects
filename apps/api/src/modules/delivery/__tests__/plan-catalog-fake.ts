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
  subscriptions: [] as Row[],
  history: [] as Row[],
  accounts: [] as Row[],
  /** When set, the next subscription update behaves as if another writer won. */
  staleNextUpdate: false,
}

export function resetCatalogState() {
  catalogState.plans = []
  catalogState.aliases = []
  catalogState.subscriptions = []
  catalogState.history = []
  catalogState.accounts = [
    { id: 'acct_1', tenantId: 'tnt_1', accountRef: 'ref_claude' },
    { id: 'acct_2', tenantId: 'tnt_1', accountRef: 'ref_codex' },
  ]
  catalogState.staleNextUpdate = false
}

const withAliases = (row: Row, include?: Row) =>
  include?.aliases
    ? {
        ...row,
        aliases: catalogState.aliases.filter((a) => a.planId === row.id),
      }
    : { ...row }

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

const matchesPlan = (row: Row, where: Row) => {
  if (row.tenantId !== where.tenantId) return false
  for (const field of ['providerKey', 'kind', 'status']) {
    if (where[field] && row[field] !== where[field]) return false
  }
  if (where.OR) {
    const [byName, byAlias] = where.OR
    const nameHit =
      row.name.toLowerCase() === String(byName.name.equals).toLowerCase()
    const aliasHit = catalogState.aliases.some(
      (a) => a.planId === row.id && a.aliasKey === byAlias.aliases.some.aliasKey
    )
    if (!nameHit && !aliasHit) return false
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
  aiPlan: {
    findUnique: async ({ where, include }: Row) => {
      const { tenantId, providerKey, key } = where.tenantId_providerKey_key
      const row = catalogState.plans.find(
        (p) =>
          p.tenantId === tenantId &&
          p.providerKey === providerKey &&
          p.key === key
      )
      return row ? withAliases(row, include) : null
    },
    findFirst: async ({ where, include }: Row) => {
      const row = catalogState.plans.find(
        (p) => p.tenantId === where.tenantId && p.id === where.id
      )
      return row ? withAliases(row, include) : null
    },
    findMany: async ({ where, include }: Row) =>
      catalogState.plans
        .filter((row) => matchesPlan(row, where))
        .map((row) => withAliases(row, include)),
    create: async ({ data, include }: Row) => {
      const row = { ...planDefaults, ...data }
      catalogState.plans.push(row)
      return withAliases(row, include)
    },
    update: async ({ where, data, include }: Row) => {
      const row = catalogState.plans.find((p) => p.id === where.id)
      if (!row) throw new Error('plan missing')
      Object.assign(row, data)
      return withAliases(row, include)
    },
  },
  aiPlanAlias: {
    createMany: async ({ data }: Row) => {
      for (const alias of data as Row[]) {
        const duplicate = catalogState.aliases.some(
          (a) => a.planId === alias.planId && a.aliasKey === alias.aliasKey
        )
        if (!duplicate) catalogState.aliases.push(alias)
      }
      return { count: data.length }
    },
  },
  subscription: {
    create: async ({ data, include }: Row) => {
      const row = toDecimal(data)
      catalogState.subscriptions.push(row)
      return withSubscriptionRelations(row, include)
    },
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
    findUnique: async ({ where }: Row) =>
      where.organizationId === 'org_1'
        ? { id: 'tnt_1', organizationId: 'org_1' }
        : null,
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
