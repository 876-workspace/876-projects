import type {
  CatalogBilling,
  CatalogBillingItem,
} from '../catalog/billing.js'
import type { CatalogEngagements, CatalogPrisma } from '../catalog/service.js'
import type { GenerationClients } from '../generator/index.js'
import type { PinnedLibraryResource } from '../types.js'

type Row = Record<string, unknown>
type Where = Record<string, unknown>

function matches(row: Row, where: Where | undefined): boolean {
  if (!where) return true
  return Object.entries(where).every(([key, condition]) => {
    if (condition && typeof condition === 'object' && !Array.isArray(condition)) {
      const spec = condition as { in?: unknown[]; not?: unknown }
      if (spec.in) return spec.in.includes(row[key])
      if ('not' in spec) return row[key] !== spec.not
    }
    return row[key] === condition
  })
}

function sorted(rows: Row[], orderBy: Record<string, 'asc' | 'desc'> | undefined): Row[] {
  if (!orderBy) return rows
  const [[field, direction]] = Object.entries(orderBy) as [[string, 'asc' | 'desc']]
  return [...rows].sort((a, b) => {
    const left = a[field] as bigint
    const right = b[field] as bigint
    const order = left < right ? -1 : left > right ? 1 : 0
    return direction === 'asc' ? order : -order
  })
}

/** An in-memory delegate that applies every `where` the service sends, tenant filters included. */
function delegate(rows: Row[]) {
  return {
    rows,
    async findFirst(args: { where?: Where; orderBy?: Record<string, 'asc' | 'desc'> }) {
      return sorted(rows.filter((row) => matches(row, args.where)), args.orderBy)[0] ?? null
    },
    async findUnique(args: { where: Where }) {
      return rows.find((row) => matches(row, args.where)) ?? null
    },
    async findMany(args: { where?: Where; orderBy?: Record<string, 'asc' | 'desc'> } = {}) {
      return sorted(rows.filter((row) => matches(row, args.where)), args.orderBy)
    },
    async count(args: { where?: Where } = {}) {
      return rows.filter((row) => matches(row, args.where)).length
    },
    async create(args: { data: Row }) {
      rows.push({ ...args.data })
      return { ...args.data }
    },
    async upsert(args: { where: Where; create: Row }) {
      if (!rows.some((row) => matches(row, args.where))) rows.push({ ...args.create })
    },
    async updateMany(args: { where: Where; data: Row }) {
      let count = 0
      for (const row of rows) {
        if (!matches(row, args.where)) continue
        for (const [key, value] of Object.entries(args.data)) {
          // Prisma.DbNull is the only non-plain object a service writes for null JSON.
          row[key] = value && typeof value === 'object' && value.constructor?.name === 'DbNull' ? null : value
        }
        count += 1
      }
      return { count }
    },
    async deleteMany(args: { where: Where }) {
      let count = 0
      for (let index = rows.length - 1; index >= 0; index -= 1) {
        if (matches(rows[index]!, args.where)) {
          rows.splice(index, 1)
          count += 1
        }
      }
      return { count }
    },
  }
}

export function createFakePrisma(organizations: Record<string, string> = { org_a: 'ten_a', org_b: 'ten_b' }) {
  const tenant = delegate(
    Object.entries(organizations).map(([organizationId, id]) => ({ id, organizationId }))
  )
  const tables = {
    offering: delegate([]),
    capability: delegate([]),
    capabilityPrice: delegate([]),
    capabilityStarter: delegate([]),
    engagementSelection: delegate([]),
  }
  const prisma = { tenant, ...tables } as Record<string, unknown>
  // The in-memory store applies writes immediately, so a transaction is the same client.
  prisma.$transaction = async (run: (tx: unknown) => Promise<unknown>) => run(prisma)
  return {
    prisma: prisma as unknown as CatalogPrisma,
    tables,
  }
}

export type FakeBilling = ReturnType<typeof createFakeBilling>

export function createFakeBilling(items: CatalogBillingItem[]) {
  const catalog = new Map(items.map((item) => [item.id, item]))
  const quoteCalls: Array<{ organizationId: string; params: Record<string, unknown>; idempotencyKey: string }> = []
  let quoteSeq = 1
  const billing: CatalogBilling = {
    createClient: () => ({
      items: {
        async retrieve(_org, itemId) {
          const item = catalog.get(itemId)
          return item
            ? { data: item, error: null }
            : { data: null, error: { code: 'billing/item-not-found', message: 'Item not found' } }
        },
      },
      quotes: {
        async list() {
          throw new Error('not used')
        },
        async retrieve(_org, quoteId) {
          const call = quoteCalls.find((entry) => entry.params.__id === quoteId)
          return {
            data: {
              object: 'quote' as const,
              id: quoteId,
              customerId: call?.params.customerId,
              billingProjectId: call?.params.billingProjectId,
            },
            error: null,
          }
        },
        async create(organizationId, params, options) {
          const id = `quo_${quoteSeq++}`
          quoteCalls.push({
            organizationId,
            params: { ...params, __id: id } as unknown as Record<string, unknown>,
            idempotencyKey: options.idempotencyKey,
          })
          return { data: { object: 'quote' as const, id }, error: null }
        },
        async send() {
          throw new Error('not used')
        },
      },
    }),
  }
  return {
    billing,
    quoteCalls,
    setItem: (item: CatalogBillingItem) => catalog.set(item.id, item),
  }
}

export const item = (
  id: string,
  amount: string | null,
  overrides: Partial<CatalogBillingItem> = {}
): CatalogBillingItem => ({
  id,
  name: `Item ${id}`,
  unit: null,
  status: 'active',
  defaultSellingAmount: amount,
  defaultSellingCurrency: amount === null ? null : 'USD',
  ...overrides,
})

export function createEngagements(
  engagements: Record<string, { billingProjectId: string | null; projects?: Array<{ projectId: string; role: string }> }> = {
    eng_1: { billingProjectId: 'bpr_1', projects: [{ projectId: 'prj_1', role: 'primary' }] },
  }
): CatalogEngagements {
  return {
    async getEngagement(_org, engagementId) {
      const found = engagements[engagementId]
      if (!found) {
        return { data: null, error: { code: 'projects/customers-engagement-not-found', message: 'Engagement not found', httpStatus: 404 } }
      }
      return {
        data: {
          id: engagementId,
          name: 'Bistro build',
          billingCustomerId: 'cus_1',
          billingProjectId: found.billingProjectId,
          projects: found.projects ?? [],
        },
        error: null,
      }
    },
  }
}

/** Phase 03 baselines service double that records what generation asks for. */
export function createBaselinesDouble() {
  const baselines: Array<{ id: string; engagementId: string; input: Record<string, unknown> }> = []
  const changeOrders: Array<{ id: string; input: Record<string, unknown>; quoteInput?: Record<string, unknown> }> = []
  const double = {
    async createScopeBaseline(_org: string, engagementId: string, input: Record<string, unknown>) {
      const id = `sbl_${baselines.length + 1}`
      baselines.push({ id, engagementId, input })
      return { data: { id } as never, error: null }
    },
    async createChangeOrder(_org: string, input: Record<string, unknown>) {
      const id = `cho_${changeOrders.length + 1}`
      changeOrders.push({ id, input })
      return { data: { id } as never, error: null }
    },
    async createChangeOrderQuote(_org: string, changeOrderId: string, input: Record<string, unknown>) {
      const found = changeOrders.find((entry) => entry.id === changeOrderId)
      if (found) found.quoteInput = input
      return { data: { quote: { id: 'quo_co_1' } } as never, error: null }
    },
  }
  return { double: double as never, baselines, changeOrders }
}

export function createFakeSdk() {
  let seq = 1
  const next = (prefix: string) => `${prefix}_${seq++}`
  const state = {
    goals: [] as Array<{ id: string; key: string; projectId: string; name: string }>,
    issues: [] as Array<{ id: string; projectId: string; title: string; goalId: string | null; description: string | null }>,
    criteria: [] as Array<{ issueId: string; description: string }>,
    pins: [] as Array<{ id: string; projectId: string; url: string; title: string }>,
    projects: [] as Array<{ id: string; name: string }>,
    failNextPin: false,
    failIssueAt: null as number | null,
  }
  const clients = {
    workItemTypes: {
      async list() {
        return { data: { data: [{ id: 'wit_1', key: 'requirement', name: 'Requirement', archivedAt: null }] }, error: null }
      },
      async create() {
        return { data: { id: 'wit_1', key: 'requirement', name: 'Requirement' }, error: null }
      },
    },
    projects: {
      async create(_org: string, input: { name: string }) {
        const project = { id: next('prj'), name: input.name }
        state.projects.push(project)
        return { data: { ...project, key: 'P' }, error: null }
      },
    },
    goals: {
      async create(_org: string, input: { projectId: string; key: string; name: string }) {
        if (state.goals.some((entry) => entry.key === input.key && entry.projectId === input.projectId)) {
          return { data: null, error: { code: 'projects/goal-key-conflict', message: 'Goal key already exists' } }
        }
        const goal = { id: next('goal'), key: input.key, projectId: input.projectId, name: input.name }
        state.goals.push(goal)
        return { data: goal, error: null }
      },
    },
    issues: {
      async create(
        _org: string,
        input: { title: string; projectId?: string | null; goalId?: string | null; description?: string | null }
      ) {
        if (state.failIssueAt !== null && state.issues.length + 1 === state.failIssueAt) {
          state.failIssueAt = null
          return { data: null, error: { code: 'projects/unavailable', message: 'issue store down' } }
        }
        const issue = {
          id: next('iss'),
          projectId: input.projectId ?? '',
          title: input.title,
          goalId: input.goalId ?? null,
          description: input.description ?? null,
        }
        state.issues.push(issue)
        return { data: { id: issue.id, identifier: `REQ-${state.issues.length}`, title: issue.title, typeKey: 'requirement' }, error: null }
      },
    },
    delivery: {
      acceptanceCriteria: {
        async create(_org: string, issueRef: string, input: { description: string }) {
          state.criteria.push({ issueId: issueRef, description: input.description })
          return {
            data: { id: next('ac'), issueId: issueRef, description: input.description, position: 0, status: 'pending' },
            error: null,
          }
        },
      },
    },
    resourcePins: {
      async create(_org: string, projectId: string, input: { kind: string; url?: string; title?: string }) {
        if (state.failNextPin) {
          state.failNextPin = false
          return { data: null, error: { code: 'projects/unavailable', message: 'pin store down' } }
        }
        const pin = { id: next('pin'), projectId, url: input.url ?? '', title: input.title ?? '' }
        state.pins.push(pin)
        return { data: { id: pin.id, kind: 'external-link' as const, title: pin.title, url: pin.url, target: null, position: 0 }, error: null }
      },
      async list() {
        return { data: { data: [] }, error: null }
      },
    },
    extensions: {
      engagements: {
        async linkProject() {
          return { data: {}, error: null }
        },
      },
    },
  }
  return { clients: clients as unknown as GenerationClients, state }
}

export const fakePin = (path: string, commitSha: string): PinnedLibraryResource => ({
  kind: 'starter',
  key: path.split('/').filter(Boolean).slice(-2, -1)[0] ?? 'starter',
  path,
  commitSha,
  checksum: `sha256:${'a'.repeat(64)}`,
  sourceRepositoryId: 'delivery-library',
})
