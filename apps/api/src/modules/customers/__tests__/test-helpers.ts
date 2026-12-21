import type {
  Agreement,
  Approval,
  ChangeOrder,
  ChangeOrderIssue,
  ClientRequest,
  CustomerProjectLink,
  Deliverable,
  Engagement,
  EngagementProject,
  HandoverChecklistItem,
  Issue,
  IssueAcceptanceCriterion,
  PrismaClient,
  Project,
  ScopeBaseline,
  WorkItemType,
} from '../../../db/generated/prisma/client.js'
import type { HostIssue, HostProject, HostTenant } from '../host-reads.js'
import type {
  CustomersBilling,
  CustomersBillingCustomer,
  CustomersBillingProject,
  CustomersBillingQuote,
  CustomersBillingQuoteCreateParams,
} from '../billing.js'

export class FakePrismaUniqueError extends Error {
  code = 'P2002'
  meta: { target: string[] }
  constructor(message: string, target: string[]) {
    super(message)
    this.meta = { target }
  }
}

export type InMemoryDbState = {
  tenants: HostTenant[]
  projects: Array<HostProject & Pick<Project, 'archivedAt'>>
  workItemTypes: WorkItemType[]
  customerProjectLinks: CustomerProjectLink[]
  engagements: Engagement[]
  engagementProjects: EngagementProject[]
  issues: Array<HostIssue & Partial<Issue>>
  issueAcceptanceCriteria: IssueAcceptanceCriterion[]
  clientRequests: ClientRequest[]
  scopeBaselines: ScopeBaseline[]
  changeOrders: ChangeOrder[]
  changeOrderIssues: ChangeOrderIssue[]
  approvals: Approval[]
  deliverables: Deliverable[]
  agreements: Agreement[]
  handoverChecklistItems: HandoverChecklistItem[]
}

function matchesFieldCondition(value: unknown, condition: unknown): boolean {
  if (condition === undefined) return true
  if (
    typeof condition === 'object' &&
    condition !== null &&
    !Array.isArray(condition)
  ) {
    const cond = condition as Record<string, unknown>
    if ('in' in cond && Array.isArray(cond.in)) {
      return cond.in.includes(value)
    }
    if ('notIn' in cond && Array.isArray(cond.notIn)) {
      return !cond.notIn.includes(value)
    }
    if ('not' in cond) {
      return value !== cond.not
    }
    if ('lt' in cond) {
      if (value === null || value === undefined) return false
      return compareFilterValue(value, cond.lt) < 0
    }
    if ('lte' in cond) {
      if (value === null || value === undefined) return false
      return compareFilterValue(value, cond.lte) <= 0
    }
    if ('gt' in cond) {
      if (value === null || value === undefined) return false
      return compareFilterValue(value, cond.gt) > 0
    }
    if ('gte' in cond) {
      if (value === null || value === undefined) return false
      return compareFilterValue(value, cond.gte) >= 0
    }
    if ('contains' in cond && typeof cond.contains === 'string') {
      const hay = typeof value === 'string' ? value : ''
      if (cond.mode === 'insensitive') {
        return hay.toLowerCase().includes(cond.contains.toLowerCase())
      }
      return hay.includes(cond.contains)
    }
  }
  return value === condition
}

function compareFilterValue(left: unknown, right: unknown): number {
  if (typeof left === 'bigint' && typeof right === 'bigint') {
    return left < right ? -1 : left > right ? 1 : 0
  }
  if (typeof left === 'number' && typeof right === 'number') {
    return left - right
  }
  const sl = String(left ?? '')
  const sr = String(right ?? '')
  return sl < sr ? -1 : sl > sr ? 1 : 0
}

function matchesGenericWhere(
  row: Record<string, unknown>,
  where: Record<string, unknown> | undefined
): boolean {
  if (!where) return true
  for (const [key, expected] of Object.entries(where)) {
    if (expected === undefined) continue
    if (key === 'AND' && Array.isArray(expected)) {
      for (const clause of expected) {
        if (
          clause &&
          typeof clause === 'object' &&
          !matchesGenericWhere(row, clause as Record<string, unknown>)
        ) {
          return false
        }
      }
      continue
    }
    if (key === 'OR' && Array.isArray(expected)) {
      const matched = expected.some(
        (clause) =>
          clause &&
          typeof clause === 'object' &&
          matchesGenericWhere(row, clause as Record<string, unknown>)
      )
      if (!matched) return false
      continue
    }
    if (
      key === 'NOT' &&
      expected &&
      typeof expected === 'object' &&
      !Array.isArray(expected)
    ) {
      if (matchesGenericWhere(row, expected as Record<string, unknown>)) {
        return false
      }
      continue
    }
    if (key === 'tenantId_id' && expected && typeof expected === 'object') {
      const compound = expected as { tenantId: string; id: string }
      if (row.tenantId !== compound.tenantId || row.id !== compound.id) {
        return false
      }
      continue
    }
    if (
      key === 'tenantId_crmRequestId' &&
      expected &&
      typeof expected === 'object'
    ) {
      const compound = expected as { tenantId: string; crmRequestId: string }
      if (
        row.tenantId !== compound.tenantId ||
        row.crmRequestId !== compound.crmRequestId
      ) {
        return false
      }
      continue
    }
    if (!matchesFieldCondition(row[key], expected)) return false
  }
  return true
}

function sortGenericRows<T extends Record<string, unknown>>(
  rows: T[],
  orderBy:
    | Array<Record<string, 'asc' | 'desc'>>
    | Record<string, 'asc' | 'desc'>
    | undefined
): T[] {
  if (!orderBy) return rows
  const specs = Array.isArray(orderBy) ? orderBy : [orderBy]
  return [...rows].sort((left, right) => {
    for (const spec of specs) {
      for (const [field, dir] of Object.entries(spec)) {
        const cmp = compareFilterValue(left[field], right[field])
        if (cmp !== 0) return dir === 'desc' ? -cmp : cmp
      }
    }
    return 0
  })
}

function queryGenericRows<T>(
  rows: T[],
  args?: {
    where?: Record<string, unknown>
    orderBy?:
      | Array<Record<string, 'asc' | 'desc'>>
      | Record<string, 'asc' | 'desc'>
    skip?: number
    take?: number
  }
): T[] {
  const filtered = rows.filter((row) =>
    matchesGenericWhere(row as unknown as Record<string, unknown>, args?.where)
  )
  const sorted = sortGenericRows(
    filtered as unknown as Array<Record<string, unknown>>,
    args?.orderBy
  ) as unknown as T[]
  const skip = args?.skip ?? 0
  const take = args?.take
  return take !== undefined ? sorted.slice(skip, skip + take) : sorted.slice(skip)
}

export function createFakePrisma(initial?: Partial<InMemoryDbState>) {
  const state: InMemoryDbState = {
    tenants: [...(initial?.tenants ?? [])],
    projects: [...(initial?.projects ?? [])],
    workItemTypes: [...(initial?.workItemTypes ?? [])],
    customerProjectLinks: [...(initial?.customerProjectLinks ?? [])],
    engagements: [...(initial?.engagements ?? [])],
    engagementProjects: [...(initial?.engagementProjects ?? [])],
    issues: [...(initial?.issues ?? [])],
    issueAcceptanceCriteria: [...(initial?.issueAcceptanceCriteria ?? [])],
    clientRequests: [...(initial?.clientRequests ?? [])],
    scopeBaselines: [...(initial?.scopeBaselines ?? [])],
    changeOrders: [...(initial?.changeOrders ?? [])],
    changeOrderIssues: [...(initial?.changeOrderIssues ?? [])],
    approvals: [...(initial?.approvals ?? [])],
    deliverables: [...(initial?.deliverables ?? [])],
    agreements: [...(initial?.agreements ?? [])],
    handoverChecklistItems: [...(initial?.handoverChecklistItems ?? [])],
  }

  function matchesLinkWhere(
    row: CustomerProjectLink,
    where: Record<string, unknown>
  ): boolean {
    if (where.id !== undefined && row.id !== where.id) return false
    if (where.tenantId !== undefined && row.tenantId !== where.tenantId)
      return false
    if (where.projectId !== undefined && row.projectId !== where.projectId)
      return false
    if (where.billingCustomerId !== undefined) {
      const cond = where.billingCustomerId
      if (typeof cond === 'string' && row.billingCustomerId !== cond)
        return false
      if (
        typeof cond === 'object' &&
        cond !== null &&
        'in' in cond &&
        Array.isArray((cond as { in: string[] }).in) &&
        !(cond as { in: string[] }).in.includes(row.billingCustomerId)
      ) {
        return false
      }
    }
    if (where.role !== undefined && row.role !== where.role) return false
    if (where.isPrimary !== undefined && row.isPrimary !== where.isPrimary)
      return false
    if (where.NOT && typeof where.NOT === 'object') {
      const notObj = where.NOT as Record<string, unknown>
      if (notObj.id !== undefined && row.id === notObj.id) return false
    }
    return true
  }

  function matchesEngagementWhere(
    row: Engagement,
    where: Record<string, unknown>
  ): boolean {
    if (where.id !== undefined && !matchesFieldCondition(row.id, where.id))
      return false
    if (
      where.tenantId !== undefined &&
      !matchesFieldCondition(row.tenantId, where.tenantId)
    )
      return false
    if (
      where.billingProjectId !== undefined &&
      !matchesFieldCondition(row.billingProjectId, where.billingProjectId)
    )
      return false
    if (
      where.billingCustomerId !== undefined &&
      !matchesFieldCondition(row.billingCustomerId, where.billingCustomerId)
    )
      return false
    if (
      where.status !== undefined &&
      !matchesFieldCondition(row.status, where.status)
    )
      return false
    if (
      where.type !== undefined &&
      !matchesFieldCondition(row.type, where.type)
    )
      return false
    if (
      where.warrantyEndsAt !== undefined &&
      !matchesFieldCondition(row.warrantyEndsAt, where.warrantyEndsAt)
    )
      return false
    if (where.projects && typeof where.projects === 'object') {
      const some = (where.projects as { some?: { tenantId?: string; projectId?: string } }).some
      if (some) {
        const linked = state.engagementProjects.some(
          (ep) =>
            ep.engagementId === row.id &&
            (some.tenantId === undefined || ep.tenantId === some.tenantId) &&
            (some.projectId === undefined || ep.projectId === some.projectId)
        )
        if (!linked) return false
      }
    }
    if (Array.isArray(where.AND)) {
      const allMatched = where.AND.every((clause: Record<string, unknown>) =>
        matchesEngagementWhere(row, clause)
      )
      if (!allMatched) return false
    }
    if (Array.isArray(where.OR)) {
      const matched = where.OR.some((clause: Record<string, unknown>) => {
        if (clause.number !== undefined && row.number === clause.number)
          return true
        if (
          clause.name &&
          typeof clause.name === 'object' &&
          'contains' in clause.name
        ) {
          const needle = String(
            (clause.name as { contains: string }).contains
          ).toLowerCase()
          return row.name.toLowerCase().includes(needle)
        }
        return matchesEngagementWhere(row, clause)
      })
      if (!matched) return false
    }
    return true
  }

  function attachProjects(row: Engagement) {
    const projects = state.engagementProjects
      .filter((ep) => ep.engagementId === row.id && ep.tenantId === row.tenantId)
      .sort((a, b) => {
        if (a.role !== b.role) return a.role === 'primary' ? -1 : 1
        return Number(a.createdAt - b.createdAt)
      })
    return { ...row, projects }
  }

  const client = {
    tenant: {
      async findUnique({
        where,
      }: {
        where: { organizationId?: string; id?: string }
      }) {
        return (
          state.tenants.find(
            (t) =>
              (where.organizationId === undefined ||
                t.organizationId === where.organizationId) &&
              (where.id === undefined || t.id === where.id)
          ) ?? null
        )
      },
    },
    project: {
      async findFirst({
        where,
      }: {
        where: { id?: string; tenantId?: string; archivedAt?: null }
      }) {
        return (
          state.projects.find(
            (p) =>
              (where.id === undefined || p.id === where.id) &&
              (where.tenantId === undefined || p.tenantId === where.tenantId) &&
              (where.archivedAt === undefined || p.archivedAt === where.archivedAt)
          ) ?? null
        )
      },
      async findMany({
        where,
      }: {
        where: { tenantId: string; id: { in: string[] } }
      }) {
        return state.projects.filter(
          (p) => p.tenantId === where.tenantId && where.id.in.includes(p.id)
        )
      },
    },
    workItemType: {
      async findUnique({
        where,
      }: {
        where: { tenantId_key?: { tenantId: string; key: string }; id?: string }
      }) {
        if (where.id) {
          return state.workItemTypes.find((w) => w.id === where.id) ?? null
        }
        if (where.tenantId_key) {
          return (
            state.workItemTypes.find(
              (w) =>
                w.tenantId === where.tenantId_key!.tenantId &&
                w.key === where.tenantId_key!.key
            ) ?? null
          )
        }
        return null
      },
      async aggregate({ where }: { where: { tenantId: string } }) {
        const positions = state.workItemTypes
          .filter((w) => w.tenantId === where.tenantId)
          .map((w) => w.position)
        return {
          _max: {
            position: positions.length > 0 ? Math.max(...positions) : null,
          },
        }
      },
      async create({ data }: { data: WorkItemType }) {
        const dup = state.workItemTypes.some(
          (w) => w.tenantId === data.tenantId && w.key === data.key
        )
        if (dup) {
          throw new FakePrismaUniqueError(
            'Unique constraint failed on projects_work_item_types',
            ['tenant_id', 'key']
          )
        }
        const row = { ...data }
        state.workItemTypes.push(row)
        return row
      },
      async update({
        where,
        data,
      }: {
        where: { id: string }
        data: Partial<WorkItemType>
      }) {
        const index = state.workItemTypes.findIndex((w) => w.id === where.id)
        if (index === -1) throw new Error('WorkItemType not found')
        const updated = { ...state.workItemTypes[index], ...data }
        state.workItemTypes[index] = updated
        return updated
      },
    },
    customerProjectLink: {
      async findMany({
        where = {},
        skip = 0,
        take,
      }: {
        where?: Record<string, unknown>
        skip?: number
        take?: number
      }) {
        const matched = state.customerProjectLinks
          .filter((row) => matchesLinkWhere(row, where))
          .sort((a, b) => {
            if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1
            return Number(a.createdAt - b.createdAt)
          })
        return take === undefined
          ? matched.slice(skip)
          : matched.slice(skip, skip + take)
      },
      async findFirst({ where }: { where: Record<string, unknown> }) {
        return (
          state.customerProjectLinks.find((row) =>
            matchesLinkWhere(row, where)
          ) ?? null
        )
      },
      async count({ where = {} }: { where?: Record<string, unknown> }) {
        return state.customerProjectLinks.filter((row) =>
          matchesLinkWhere(row, where)
        ).length
      },
      async create({ data }: { data: CustomerProjectLink }) {
        if (
          state.customerProjectLinks.some(
            (l) =>
              l.tenantId === data.tenantId &&
              l.projectId === data.projectId &&
              l.billingCustomerId === data.billingCustomerId
          )
        ) {
          throw new FakePrismaUniqueError(
            'projects_customer_project_links_unique',
            ['tenant_id', 'project_id', 'billing_customer_id']
          )
        }
        if (
          data.isPrimary &&
          state.customerProjectLinks.some(
            (l) =>
              l.tenantId === data.tenantId &&
              l.projectId === data.projectId &&
              l.isPrimary
          )
        ) {
          throw new FakePrismaUniqueError(
            'projects_customer_project_links_one_primary_idx',
            ['tenant_id', 'project_id']
          )
        }
        const row = { ...data }
        state.customerProjectLinks.push(row)
        return row
      },
      async update({
        where,
        data,
      }: {
        where: { id: string }
        data: Partial<CustomerProjectLink>
      }) {
        const index = state.customerProjectLinks.findIndex(
          (l) => l.id === where.id
        )
        if (index === -1) throw new Error('CustomerProjectLink not found')
        const next = { ...state.customerProjectLinks[index], ...data }
        if (
          next.isPrimary &&
          state.customerProjectLinks.some(
            (l) =>
              l.id !== next.id &&
              l.tenantId === next.tenantId &&
              l.projectId === next.projectId &&
              l.isPrimary
          )
        ) {
          throw new FakePrismaUniqueError(
            'projects_customer_project_links_one_primary_idx',
            ['tenant_id', 'project_id']
          )
        }
        state.customerProjectLinks[index] = next
        return next
      },
      async deleteMany({ where }: { where: Record<string, unknown> }) {
        const before = state.customerProjectLinks.length
        state.customerProjectLinks = state.customerProjectLinks.filter(
          (row) => !matchesLinkWhere(row, where)
        )
        return { count: before - state.customerProjectLinks.length }
      },
    },
    engagement: {
      async findMany({
        where = {},
        include,
        orderBy,
        skip = 0,
        take,
      }: {
        where?: Record<string, unknown>
        include?: { projects?: unknown }
        orderBy?:
          | Array<Record<string, 'asc' | 'desc'>>
          | Record<string, 'asc' | 'desc'>
        skip?: number
        take?: number
      }) {
        const matched = state.engagements.filter((row) =>
          matchesEngagementWhere(row, where)
        )
        const sorted = orderBy
          ? sortGenericRows(
              matched as unknown as Array<Record<string, unknown>>,
              orderBy
            ) as unknown as Engagement[]
          : [...matched].sort((a, b) => b.number - a.number)
        const sliced =
          take === undefined
            ? sorted.slice(skip)
            : sorted.slice(skip, skip + take)
        return include?.projects ? sliced.map(attachProjects) : sliced
      },
      async findFirst({
        where,
        include,
      }: {
        where: Record<string, unknown>
        include?: { projects?: unknown }
      }) {
        const row =
          state.engagements.find((item) =>
            matchesEngagementWhere(item, where)
          ) ?? null
        if (!row) return null
        return include?.projects ? attachProjects(row) : row
      },
      async count({ where = {} }: { where?: Record<string, unknown> }) {
        return state.engagements.filter((row) =>
          matchesEngagementWhere(row, where)
        ).length
      },
      async aggregate({ where }: { where: { tenantId: string } }) {
        const numbers = state.engagements
          .filter((e) => e.tenantId === where.tenantId)
          .map((e) => e.number)
        return {
          _max: {
            number: numbers.length > 0 ? Math.max(...numbers) : null,
          },
        }
      },
      async create({
        data,
        include,
      }: {
        data: Engagement & {
          projects?: {
            create: Array<Omit<EngagementProject, 'engagementId'>>
          }
        }
        include?: { projects?: unknown }
      }) {
        if (
          state.engagements.some(
            (e) => e.tenantId === data.tenantId && e.number === data.number
          )
        ) {
          throw new FakePrismaUniqueError(
            'projects_engagements_tenant_number_key',
            ['tenant_id', 'number']
          )
        }
        if (
          data.billingProjectId !== null &&
          state.engagements.some(
            (e) =>
              e.tenantId === data.tenantId &&
              e.billingProjectId === data.billingProjectId
          )
        ) {
          throw new FakePrismaUniqueError(
            'projects_engagements_tenant_billing_project_key',
            ['tenant_id', 'billing_project_id']
          )
        }
        const { projects, ...rowFields } = data
        const row: Engagement = { ...rowFields }
        state.engagements.push(row)
        if (projects?.create) {
          for (const link of projects.create) {
            state.engagementProjects.push({ ...link, engagementId: row.id })
          }
        }
        return include?.projects ? attachProjects(row) : row
      },
      async update({
        where,
        data,
        include,
      }: {
        where: { tenantId_id: { tenantId: string; id: string } }
        data: Partial<Engagement>
        include?: { projects?: unknown }
      }) {
        const index = state.engagements.findIndex(
          (e) =>
            e.tenantId === where.tenantId_id.tenantId &&
            e.id === where.tenantId_id.id
        )
        if (index === -1) throw new Error('Engagement not found')
        const next = { ...state.engagements[index], ...data }
        if (
          next.billingProjectId !== null &&
          state.engagements.some(
            (e) =>
              e.id !== next.id &&
              e.tenantId === next.tenantId &&
              e.billingProjectId === next.billingProjectId
          )
        ) {
          throw new FakePrismaUniqueError(
            'projects_engagements_tenant_billing_project_key',
            ['tenant_id', 'billing_project_id']
          )
        }
        state.engagements[index] = next
        return include?.projects ? attachProjects(next) : next
      },
    },
    engagementProject: {
      async findMany({
        where,
      }: {
        where: { tenantId?: string; engagementId?: string }
      }) {
        return state.engagementProjects
          .filter(
            (ep) =>
              (where.tenantId === undefined || ep.tenantId === where.tenantId) &&
              (where.engagementId === undefined ||
                ep.engagementId === where.engagementId)
          )
          .sort((a, b) => {
            if (a.role !== b.role) return a.role === 'primary' ? -1 : 1
            return Number(a.createdAt - b.createdAt)
          })
      },
      async findFirst({
        where,
      }: {
        where: { tenantId?: string; engagementId?: string; projectId?: string }
      }) {
        return (
          state.engagementProjects.find(
            (ep) =>
              (where.tenantId === undefined || ep.tenantId === where.tenantId) &&
              (where.engagementId === undefined ||
                ep.engagementId === where.engagementId) &&
              (where.projectId === undefined || ep.projectId === where.projectId)
          ) ?? null
        )
      },
      async create({ data }: { data: EngagementProject }) {
        if (
          state.engagementProjects.some(
            (ep) =>
              ep.engagementId === data.engagementId &&
              ep.projectId === data.projectId
          )
        ) {
          throw new FakePrismaUniqueError(
            'projects_engagement_projects_pkey',
            ['engagement_id', 'project_id']
          )
        }
        const row = { ...data }
        state.engagementProjects.push(row)
        return row
      },
      async deleteMany({
        where,
      }: {
        where: { tenantId?: string; engagementId?: string; projectId?: string }
      }) {
        const before = state.engagementProjects.length
        state.engagementProjects = state.engagementProjects.filter(
          (ep) =>
            !(
              (where.tenantId === undefined || ep.tenantId === where.tenantId) &&
              (where.engagementId === undefined ||
                ep.engagementId === where.engagementId) &&
              (where.projectId === undefined || ep.projectId === where.projectId)
            )
        )
        return { count: before - state.engagementProjects.length }
      },
    },
    issue: {
      async findFirst(args?: { where?: Record<string, unknown> }) {
        return queryGenericRows(state.issues, args)[0] ?? null
      },
      async findMany(args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
      }) {
        return queryGenericRows(state.issues, args)
      },
    },
    issueAcceptanceCriterion: {
      async findMany(args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
      }) {
        return queryGenericRows(state.issueAcceptanceCriteria, args)
      },
    },
    clientRequest: {
      async aggregate(args?: { where?: Record<string, unknown> }) {
        const rows = queryGenericRows(state.clientRequests, { where: args?.where })
        const maxNum = rows.reduce<number | null>(
          (max, row) => (max === null || row.number > max ? row.number : max),
          null
        )
        return { _max: { number: maxNum } }
      },
      async findUnique(args: { where: Record<string, unknown> }) {
        return queryGenericRows(state.clientRequests, { where: args.where })[0] ?? null
      },
      async findFirst(args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
      }) {
        return queryGenericRows(state.clientRequests, args)[0] ?? null
      },
      async findMany(args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
        skip?: number
        take?: number
      }) {
        return queryGenericRows(state.clientRequests, args)
      },
      async count(args?: { where?: Record<string, unknown> }) {
        return queryGenericRows(state.clientRequests, { where: args?.where }).length
      },
      async create(args: { data: ClientRequest }) {
        if (
          state.clientRequests.some(
            (r) =>
              r.tenantId === args.data.tenantId &&
              r.number === args.data.number
          )
        ) {
          throw new FakePrismaUniqueError(
            'projects_client_requests_tenant_number_key',
            ['tenant_id', 'number']
          )
        }
        if (
          args.data.crmRequestId !== null &&
          args.data.crmRequestId !== undefined &&
          state.clientRequests.some(
            (r) =>
              r.tenantId === args.data.tenantId &&
              r.crmRequestId === args.data.crmRequestId
          )
        ) {
          throw new FakePrismaUniqueError(
            'projects_client_requests_tenant_crm_request_key',
            ['tenant_id', 'crm_request_id']
          )
        }
        const row: ClientRequest = {
          ...args.data,
          aiAssessment: args.data.aiAssessment ?? null,
        }
        state.clientRequests.push(row)
        return row
      },
      async update(args: {
        where: { tenantId_id?: { tenantId: string; id: string }; id?: string }
        data: Partial<ClientRequest>
      }) {
        const index = state.clientRequests.findIndex((r) =>
          args.where.tenantId_id
            ? r.tenantId === args.where.tenantId_id.tenantId &&
              r.id === args.where.tenantId_id.id
            : r.id === args.where.id
        )
        if (index === -1) throw new Error('ClientRequest not found')
        const next: ClientRequest = {
          ...state.clientRequests[index],
          ...args.data,
        }
        state.clientRequests[index] = next
        return next
      },
    },
    scopeBaseline: {
      async findFirst(args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
      }) {
        return queryGenericRows(state.scopeBaselines, args)[0] ?? null
      },
      async findMany(args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
        skip?: number
        take?: number
      }) {
        return queryGenericRows(state.scopeBaselines, args)
      },
      async count(args?: { where?: Record<string, unknown> }) {
        return queryGenericRows(state.scopeBaselines, { where: args?.where }).length
      },
      async create(args: { data: ScopeBaseline }) {
        if (
          state.scopeBaselines.some(
            (b) =>
              b.tenantId === args.data.tenantId &&
              b.engagementId === args.data.engagementId &&
              b.sequence === args.data.sequence
          )
        ) {
          throw new FakePrismaUniqueError(
            'projects_scope_baselines_tenant_engagement_seq_key',
            ['tenant_id', 'engagement_id', 'sequence']
          )
        }
        const row: ScopeBaseline = { ...args.data }
        state.scopeBaselines.push(row)
        return row
      },
      async update(args: {
        where: { tenantId_id?: { tenantId: string; id: string }; id?: string }
        data: Partial<ScopeBaseline>
      }) {
        const index = state.scopeBaselines.findIndex((b) =>
          args.where.tenantId_id
            ? b.tenantId === args.where.tenantId_id.tenantId &&
              b.id === args.where.tenantId_id.id
            : b.id === args.where.id
        )
        if (index === -1) throw new Error('ScopeBaseline not found')
        const next: ScopeBaseline = {
          ...state.scopeBaselines[index],
          ...args.data,
        }
        state.scopeBaselines[index] = next
        return next
      },
      async updateMany(args: {
        where?: Record<string, unknown>
        data: Partial<ScopeBaseline>
      }) {
        let count = 0
        state.scopeBaselines = state.scopeBaselines.map((row) => {
          if (
            matchesGenericWhere(
              row as unknown as Record<string, unknown>,
              args.where
            )
          ) {
            count += 1
            return { ...row, ...args.data }
          }
          return row
        })
        return { count }
      },
    },
    changeOrder: {
      async findFirst(args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
      }) {
        return queryGenericRows(state.changeOrders, args)[0] ?? null
      },
      async findMany(args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
        skip?: number
        take?: number
      }) {
        return queryGenericRows(state.changeOrders, args)
      },
      async count(args?: { where?: Record<string, unknown> }) {
        return queryGenericRows(state.changeOrders, { where: args?.where }).length
      },
      async create(args: { data: ChangeOrder }) {
        if (
          state.changeOrders.some(
            (co) =>
              co.tenantId === args.data.tenantId && co.number === args.data.number
          )
        ) {
          throw new FakePrismaUniqueError(
            'projects_change_orders_tenant_number_key',
            ['tenant_id', 'number']
          )
        }
        const row: ChangeOrder = { ...args.data }
        state.changeOrders.push(row)
        return row
      },
      async update(args: {
        where: { tenantId_id?: { tenantId: string; id: string }; id?: string }
        data: Partial<ChangeOrder>
      }) {
        const index = state.changeOrders.findIndex((co) =>
          args.where.tenantId_id
            ? co.tenantId === args.where.tenantId_id.tenantId &&
              co.id === args.where.tenantId_id.id
            : co.id === args.where.id
        )
        if (index === -1) throw new Error('ChangeOrder not found')
        const next: ChangeOrder = {
          ...state.changeOrders[index],
          ...args.data,
        }
        state.changeOrders[index] = next
        return next
      },
      async updateMany(args: {
        where?: Record<string, unknown>
        data: Partial<ChangeOrder>
      }) {
        let count = 0
        state.changeOrders = state.changeOrders.map((row) => {
          if (
            matchesGenericWhere(
              row as unknown as Record<string, unknown>,
              args.where
            )
          ) {
            count += 1
            return { ...row, ...args.data }
          }
          return row
        })
        return { count }
      },
    },
    changeOrderIssue: {
      async findMany(args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
      }) {
        return queryGenericRows(state.changeOrderIssues, args)
      },
      async create(args: { data: ChangeOrderIssue }) {
        if (
          state.changeOrderIssues.some(
            (link) =>
              link.changeOrderId === args.data.changeOrderId &&
              link.issueId === args.data.issueId
          )
        ) {
          throw new FakePrismaUniqueError(
            'projects_change_order_issues_pkey',
            ['change_order_id', 'issue_id']
          )
        }
        const row: ChangeOrderIssue = { ...args.data }
        state.changeOrderIssues.push(row)
        return row
      },
      async deleteMany(args?: { where?: Record<string, unknown> }) {
        const before = state.changeOrderIssues.length
        state.changeOrderIssues = state.changeOrderIssues.filter(
          (row) =>
            !matchesGenericWhere(
              row as unknown as Record<string, unknown>,
              args?.where
            )
        )
        return { count: before - state.changeOrderIssues.length }
      },
    },
    approval: {
      async findFirst(args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
      }) {
        return queryGenericRows(state.approvals, args)[0] ?? null
      },
      async findMany(args?: {
        where?: Record<string, unknown>
        orderBy?: Array<Record<string, 'asc' | 'desc'>>
        skip?: number
        take?: number
      }) {
        return queryGenericRows(state.approvals, args)
      },
      async count(args?: { where?: Record<string, unknown> }) {
        return queryGenericRows(state.approvals, { where: args?.where }).length
      },
      async create(args: { data: Approval }) {
        const row: Approval = { ...args.data }
        state.approvals.push(row)
        return row
      },
      async updateMany(args: {
        where?: Record<string, unknown>
        data: Partial<Approval>
      }) {
        let count = 0
        state.approvals = state.approvals.map((row) => {
          if (
            matchesGenericWhere(
              row as unknown as Record<string, unknown>,
              args.where
            )
          ) {
            count += 1
            return { ...row, ...args.data }
          }
          return row
        })
        return { count }
      },
    },
    deliverable: {
      async findFirst(args?: {
        where?: Record<string, unknown>
        orderBy?:
          | Array<Record<string, 'asc' | 'desc'>>
          | Record<string, 'asc' | 'desc'>
      }) {
        return queryGenericRows(state.deliverables, args)[0] ?? null
      },
      async findMany(args?: {
        where?: Record<string, unknown>
        orderBy?:
          | Array<Record<string, 'asc' | 'desc'>>
          | Record<string, 'asc' | 'desc'>
        skip?: number
        take?: number
      }) {
        return queryGenericRows(state.deliverables, args)
      },
      async count(args?: { where?: Record<string, unknown> }) {
        return queryGenericRows(state.deliverables, { where: args?.where }).length
      },
      async create(args: { data: Deliverable }) {
        if (
          state.deliverables.some(
            (d) => d.tenantId === args.data.tenantId && d.id === args.data.id
          )
        ) {
          throw new FakePrismaUniqueError(
            'projects_deliverables_tenant_id_key',
            ['tenant_id', 'id']
          )
        }
        const row: Deliverable = { ...args.data }
        state.deliverables.push(row)
        return row
      },
      async update(args: {
        where: { tenantId_id?: { tenantId: string; id: string }; id?: string }
        data: Partial<Deliverable>
      }) {
        const index = state.deliverables.findIndex((d) =>
          args.where.tenantId_id
            ? d.tenantId === args.where.tenantId_id.tenantId &&
              d.id === args.where.tenantId_id.id
            : d.id === args.where.id
        )
        if (index === -1) throw new Error('Deliverable not found')
        const next: Deliverable = {
          ...state.deliverables[index],
          ...args.data,
        }
        state.deliverables[index] = next
        return next
      },
      async updateMany(args: {
        where?: Record<string, unknown>
        data: Partial<Deliverable>
      }) {
        let count = 0
        state.deliverables = state.deliverables.map((row) => {
          if (
            matchesGenericWhere(
              row as unknown as Record<string, unknown>,
              args.where
            )
          ) {
            count += 1
            return { ...row, ...args.data }
          }
          return row
        })
        return { count }
      },
    },
    agreement: {
      async aggregate(args?: { where?: Record<string, unknown> }) {
        const rows = queryGenericRows(state.agreements, { where: args?.where })
        const maxNum = rows.reduce<number | null>(
          (max, row) => (max === null || row.number > max ? row.number : max),
          null
        )
        return { _max: { number: maxNum } }
      },
      async findFirst(args?: {
        where?: Record<string, unknown>
        orderBy?:
          | Array<Record<string, 'asc' | 'desc'>>
          | Record<string, 'asc' | 'desc'>
      }) {
        return queryGenericRows(state.agreements, args)[0] ?? null
      },
      async findMany(args?: {
        where?: Record<string, unknown>
        orderBy?:
          | Array<Record<string, 'asc' | 'desc'>>
          | Record<string, 'asc' | 'desc'>
        skip?: number
        take?: number
      }) {
        return queryGenericRows(state.agreements, args)
      },
      async count(args?: { where?: Record<string, unknown> }) {
        return queryGenericRows(state.agreements, { where: args?.where }).length
      },
      async create(args: { data: Agreement }) {
        if (
          state.agreements.some(
            (a) =>
              a.tenantId === args.data.tenantId && a.number === args.data.number
          )
        ) {
          throw new FakePrismaUniqueError(
            'projects_agreements_tenant_number_key',
            ['tenant_id', 'number']
          )
        }
        if (
          state.agreements.some(
            (a) => a.tenantId === args.data.tenantId && a.id === args.data.id
          )
        ) {
          throw new FakePrismaUniqueError(
            'projects_agreements_tenant_id_key',
            ['tenant_id', 'id']
          )
        }
        const row: Agreement = { ...args.data }
        state.agreements.push(row)
        return row
      },
      async update(args: {
        where: { tenantId_id?: { tenantId: string; id: string }; id?: string }
        data: Partial<Agreement>
      }) {
        const index = state.agreements.findIndex((a) =>
          args.where.tenantId_id
            ? a.tenantId === args.where.tenantId_id.tenantId &&
              a.id === args.where.tenantId_id.id
            : a.id === args.where.id
        )
        if (index === -1) throw new Error('Agreement not found')
        const next: Agreement = {
          ...state.agreements[index],
          ...args.data,
        }
        state.agreements[index] = next
        return next
      },
      async updateMany(args: {
        where?: Record<string, unknown>
        data: Partial<Agreement>
      }) {
        let count = 0
        state.agreements = state.agreements.map((row) => {
          if (
            matchesGenericWhere(
              row as unknown as Record<string, unknown>,
              args.where
            )
          ) {
            count += 1
            return { ...row, ...args.data }
          }
          return row
        })
        return { count }
      },
    },
    handoverChecklistItem: {
      async findFirst(args?: {
        where?: Record<string, unknown>
        orderBy?:
          | Array<Record<string, 'asc' | 'desc'>>
          | Record<string, 'asc' | 'desc'>
      }) {
        return queryGenericRows(state.handoverChecklistItems, args)[0] ?? null
      },
      async findMany(args?: {
        where?: Record<string, unknown>
        orderBy?:
          | Array<Record<string, 'asc' | 'desc'>>
          | Record<string, 'asc' | 'desc'>
        skip?: number
        take?: number
      }) {
        return queryGenericRows(state.handoverChecklistItems, args)
      },
      async count(args?: { where?: Record<string, unknown> }) {
        return queryGenericRows(state.handoverChecklistItems, {
          where: args?.where,
        }).length
      },
      async create(args: { data: HandoverChecklistItem }) {
        if (
          state.handoverChecklistItems.some(
            (item) =>
              item.tenantId === args.data.tenantId && item.id === args.data.id
          )
        ) {
          throw new FakePrismaUniqueError(
            'projects_handover_checklist_items_tenant_id_key',
            ['tenant_id', 'id']
          )
        }
        const row: HandoverChecklistItem = { ...args.data }
        state.handoverChecklistItems.push(row)
        return row
      },
      async update(args: {
        where: { tenantId_id?: { tenantId: string; id: string }; id?: string }
        data: Partial<HandoverChecklistItem>
      }) {
        const index = state.handoverChecklistItems.findIndex((item) =>
          args.where.tenantId_id
            ? item.tenantId === args.where.tenantId_id.tenantId &&
              item.id === args.where.tenantId_id.id
            : item.id === args.where.id
        )
        if (index === -1) throw new Error('HandoverChecklistItem not found')
        const next: HandoverChecklistItem = {
          ...state.handoverChecklistItems[index],
          ...args.data,
        }
        state.handoverChecklistItems[index] = next
        return next
      },
      async updateMany(args: {
        where?: Record<string, unknown>
        data: Partial<HandoverChecklistItem>
      }) {
        let count = 0
        state.handoverChecklistItems = state.handoverChecklistItems.map((row) => {
          if (
            matchesGenericWhere(
              row as unknown as Record<string, unknown>,
              args.where
            )
          ) {
            count += 1
            return { ...row, ...args.data }
          }
          return row
        })
        return { count }
      },
      async deleteMany(args?: { where?: Record<string, unknown> }) {
        const before = state.handoverChecklistItems.length
        state.handoverChecklistItems = state.handoverChecklistItems.filter(
          (row) =>
            !matchesGenericWhere(
              row as unknown as Record<string, unknown>,
              args?.where
            )
        )
        return { count: before - state.handoverChecklistItems.length }
      },
    },
    async $transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      return fn(client)
    },
  }

  return {
    state,
    prisma: client as unknown as PrismaClient,
  }
}

export function createFakeBilling(initial?: {
  customersByOrg?: Record<string, CustomersBillingCustomer[]>
  projectsByOrg?: Record<string, CustomersBillingProject[]>
  quotesByOrg?: Record<string, CustomersBillingQuote[]>
}) {
  const customersByOrg = new Map<string, CustomersBillingCustomer[]>(
    Object.entries(initial?.customersByOrg ?? {})
  )
  const projectsByOrg = new Map<string, CustomersBillingProject[]>(
    Object.entries(initial?.projectsByOrg ?? {})
  )
  const quotesByOrg = new Map<string, CustomersBillingQuote[]>(
    Object.entries(initial?.quotesByOrg ?? {})
  )
  const quoteIdempotencyMap = new Map<string, CustomersBillingQuote>()
  const createdBillingProjects: Array<{
    organizationId: string
    project: CustomersBillingProject
  }> = []
  const createdBillingQuotes: Array<{
    organizationId: string
    quote: CustomersBillingQuote
    params: CustomersBillingQuoteCreateParams
    idempotencyKey: string
  }> = []

  const billing: CustomersBilling = {
    createClient() {
      return {
        customers: {
          async list(organizationId, params = {}) {
            let items = [...(customersByOrg.get(organizationId) ?? [])]
            if (params.ids && params.ids.length > 0) {
              const idSet = new Set(params.ids)
              items = items.filter((c) => idSet.has(c.id))
            }
            if (params.status) {
              items = items.filter((c) => c.status === params.status)
            }
            if (params.q) {
              const needle = params.q.toLowerCase()
              items = items.filter(
                (c) =>
                  c.name.toLowerCase().includes(needle) ||
                  (c.organizationName?.toLowerCase().includes(needle) ?? false) ||
                  (c.email?.toLowerCase().includes(needle) ?? false)
              )
            }
            const totalCount = items.length
            const limit = params.limit ?? 50
            const page = items.slice(0, limit)
            return {
              data: {
                object: 'list',
                data: page,
                has_more: items.length > page.length,
                total_count: totalCount,
                url: '/v1/customers',
              },
              error: null,
            }
          },
          async retrieve(organizationId, customerId) {
            const list = customersByOrg.get(organizationId) ?? []
            const found = list.find((c) => c.id === customerId)
            if (!found) {
              return {
                data: null,
                error: {
                  code: 'customer_not_found',
                  message: `Customer ${customerId} not found`,
                },
              }
            }
            return { data: found, error: null }
          },
        },
        billingProjects: {
          async retrieve(organizationId, projectId) {
            const list = projectsByOrg.get(organizationId) ?? []
            const found = list.find((p) => p.id === projectId)
            if (!found) {
              return {
                data: null,
                error: {
                  code: 'billing_project_not_found',
                  message: `Billing project ${projectId} not found`,
                },
              }
            }
            return { data: found, error: null }
          },
          async create(organizationId, params) {
            const id = `bprj_${createdBillingProjects.length + 1}`
            const project: CustomersBillingProject = {
              object: 'billing-project',
              id,
              customerId: params.customerId,
              name: params.name,
              description: params.description ?? null,
              status: params.status ?? 'active',
              billingBasis: params.billingBasis,
              currency: params.currency,
              projectsProjectId: params.projectsProjectId ?? null,
              requiresCustomerApproval: params.requiresCustomerApproval ?? false,
            }
            const existing = projectsByOrg.get(organizationId) ?? []
            projectsByOrg.set(organizationId, [...existing, project])
            createdBillingProjects.push({ organizationId, project })
            return { data: project, error: null }
          },
        },
        quotes: {
          async list(organizationId, params = {}) {
            let items = [...(quotesByOrg.get(organizationId) ?? [])]
            if (params.status) {
              items = items.filter((q) => q.status === params.status)
            }
            if (params.billingProjectId) {
              items = items.filter(
                (q) => q.billingProjectId === params.billingProjectId
              )
            }
            return {
              data: {
                object: 'list',
                data: items,
                has_more: false,
                total_count: items.length,
                url: '/v1/quotes',
              },
              error: null,
            }
          },
          async retrieve(organizationId, quoteId) {
            const list = quotesByOrg.get(organizationId) ?? []
            const found = list.find((q) => q.id === quoteId)
            if (!found) {
              return {
                data: null,
                error: {
                  code: 'billing/quote-not-found',
                  message: `Quote ${quoteId} not found`,
                  httpStatus: 404,
                },
              }
            }
            return { data: found, error: null }
          },
          async create(organizationId, params, options) {
            const idemKey = `${organizationId}:${options.idempotencyKey}`
            const existingIdempotent = quoteIdempotencyMap.get(idemKey)
            if (existingIdempotent) {
              return { data: existingIdempotent, error: null }
            }
            const id = `qt_${createdBillingQuotes.length + 1}`
            const quote: CustomersBillingQuote = {
              object: 'quote',
              id,
              customerId: params.customerId,
              billingProjectId: params.billingProjectId ?? null,
              currency: params.currency ?? 'USD',
              status: 'DRAFT',
              lines: params.lines,
            }
            quoteIdempotencyMap.set(idemKey, quote)
            const existing = quotesByOrg.get(organizationId) ?? []
            quotesByOrg.set(organizationId, [...existing, quote])
            createdBillingQuotes.push({
              organizationId,
              quote,
              params,
              idempotencyKey: options.idempotencyKey,
            })
            return { data: quote, error: null }
          },
          async send(organizationId, quoteId) {
            const list = quotesByOrg.get(organizationId) ?? []
            const index = list.findIndex((q) => q.id === quoteId)
            if (index === -1) {
              return {
                data: null,
                error: {
                  code: 'billing/quote-not-found',
                  message: `Quote ${quoteId} not found`,
                  httpStatus: 404,
                },
              }
            }
            const updated: CustomersBillingQuote = {
              ...list[index],
              status: 'SENT',
            }
            const nextList = [...list]
            nextList[index] = updated
            quotesByOrg.set(organizationId, nextList)
            return { data: updated, error: null }
          },
        },
      }
    },
  }

  return {
    billing,
    createdBillingProjects,
    customersByOrg,
    projectsByOrg,
    quotesByOrg,
    createdBillingQuotes,
  }
}
