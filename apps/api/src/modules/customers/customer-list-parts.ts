import type { PrismaClient } from '../../db/generated/prisma/client.js'
import type { PrismaWhere } from '../../platform/views/compile.js'
import { holdsText } from '../../platform/views/list-condition.js'
import { readableProjects } from '../list-views/project-scope.js'
import type { ListRequest } from '../list-views/resource-list.js'
import {
  lookupBillingCustomersMap,
  type CustomersBilling,
  type CustomersBillingCustomer,
} from './billing.js'
import { getPrisma } from './customers-db.repository.js'

/*
 * What the customer lists share: names that billing holds, and the rule that
 * nothing about a project the caller can't open shows or counts.
 */

export type CustomerListDeps = {
  billing: CustomersBilling
  prisma?: PrismaClient
  now?: () => number
}

export const database = (deps: CustomerListDeps): PrismaClient =>
  deps.prisma ?? getPrisma()

export const nameOfCustomer = (
  customer: CustomersBillingCustomer | undefined
): string | null =>
  customer?.name.trim() || customer?.organizationName?.trim() || null

/**
 * Names by customer ID. Billing that can't be reached gives none: the records
 * are ours, so their list still shows.
 */
export async function customerNames(
  { billing }: CustomerListDeps,
  organizationId: string,
  ids: readonly string[]
): Promise<Map<string, string>> {
  const found = await lookupBillingCustomersMap(
    billing,
    organizationId,
    ids
  ).catch(() => null)
  return new Map(
    [...(found?.data?.values() ?? [])].flatMap((customer) => {
      const name = nameOfCustomer(customer)
      return name ? [[customer.id, name] as const] : []
    })
  )
}

/** The customers of some records, as choices of a filter. */
export async function customerOptions(
  deps: CustomerListDeps,
  organizationId: string,
  rows: ReadonlyArray<{ billingCustomerId: string }>
) {
  const names = await customerNames(
    deps,
    organizationId,
    rows.map((row) => row.billingCustomerId)
  )
  return [...names]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

type EngagementName = { id: string; number: number; name: string }
export const ENGAGEMENT_NAME = { id: true, number: true, name: true } as const

export const engagementKey = (number: number) => `ENG-${number}`

export const engagementRef = (engagement: EngagementName | null) =>
  engagement && {
    id: engagement.id,
    key: engagementKey(engagement.number),
    name: engagement.name,
  }

/** The engagements some records belong to, as choices of a filter. */
export async function engagementOptions(
  deps: CustomerListDeps,
  where: PrismaWhere
) {
  const rows = await database(deps).engagement.findMany({
    where,
    orderBy: { number: 'desc' },
    select: ENGAGEMENT_NAME,
  })
  return rows.map(({ id, number, name }) => ({
    value: id,
    label: `${engagementKey(number)} ${name}`,
  }))
}

/** Text in some columns, or the record's number, alone or as "ENG-12". */
export function searchRecords(
  q: string | undefined,
  prefix: string,
  ...columns: string[]
): PrismaWhere {
  if (!q) return {}
  const number = new RegExp(`^(?:${prefix}-|#)?(\\d{1,9})$`, 'i').exec(q)?.[1]
  return {
    OR: [
      ...columns.map((column) => ({
        [column]: holdsText(q),
      })),
      ...(number ? [{ number: Number(number) }] : []),
    ],
  }
}

/** Leaves out rows that belong to a project the caller can't open. */
export function visibleProject(request: ListRequest): PrismaWhere {
  const readable = readableProjects(request)
  return readable
    ? { OR: [{ projectId: null }, { projectId: { in: readable } }] }
    : {}
}

/** Leaves out rows about a project, or a deliverable of one, they can't open. */
export async function visibleSubject(
  deps: CustomerListDeps,
  request: ListRequest
): Promise<PrismaWhere> {
  const readable = readableProjects(request)
  if (!readable) return {}
  const hidden = await database(deps).deliverable.findMany({
    where: { tenantId: request.tenantId, projectId: { notIn: readable } },
    select: { id: true },
  })
  return {
    NOT: {
      OR: [
        { subjectType: 'project', subjectId: { notIn: readable } },
        {
          subjectType: 'deliverable',
          subjectId: { in: hidden.map(({ id }) => id) },
        },
      ],
    },
  }
}

type Subject = { subjectType: string; subjectId: string }
export type SubjectName = {
  name: string
  engagement: EngagementName | null
}
const subjectKey = ({ subjectType, subjectId }: Subject) =>
  `${subjectType}:${subjectId}`

/** What approvals and documents are about, by type and ID, in one read each. */
export async function subjectNames(
  deps: CustomerListDeps,
  request: ListRequest,
  subjects: readonly Subject[]
): Promise<(subject: Subject) => SubjectName | null> {
  const { tenantId, organizationId } = request
  const db = database(deps)
  const names = new Map<string, SubjectName>()
  const read = async (
    subjectType: string,
    load: (
      ids: string[]
    ) => Promise<Array<{ id: string } & Partial<SubjectName>>>
  ) => {
    const ids = subjects.flatMap((subject) =>
      subject.subjectType === subjectType ? [subject.subjectId] : []
    )
    if (ids.length === 0) return
    for (const { id, name, engagement } of await load([...new Set(ids)]))
      if (name)
        names.set(subjectKey({ subjectType, subjectId: id }), {
          name,
          engagement: engagement ?? null,
        })
  }
  const engagement = { select: ENGAGEMENT_NAME }
  const among = (ids: string[]) => ({ where: { tenantId, id: { in: ids } } })
  const ofEngagements = async (ids: string[], label = '') =>
    (
      await db.engagement.findMany({ ...among(ids), select: ENGAGEMENT_NAME })
    ).map((row) => ({
      id: row.id,
      name: `${label}${engagementKey(row.number)} ${row.name}`,
      engagement: row,
    }))
  await Promise.all([
    read('engagement', (ids) => ofEngagements(ids)),
    read('handover', (ids) => ofEngagements(ids, 'Handover of ')),
    read('scope_baseline', async (ids) =>
      (
        await db.scopeBaseline.findMany({
          ...among(ids),
          select: { id: true, sequence: true, engagement },
        })
      ).map((row) => ({ ...row, name: `Scope baseline ${row.sequence}` }))
    ),
    read('change_order', async (ids) =>
      (
        await db.changeOrder.findMany({
          ...among(ids),
          select: { id: true, number: true, title: true, engagement },
        })
      ).map((row) => ({ ...row, name: `CO-${row.number} ${row.title}` }))
    ),
    read('deliverable', (ids) =>
      db.deliverable.findMany({
        ...among(ids),
        select: { id: true, name: true, engagement },
      })
    ),
    read('agreement', async (ids) =>
      (
        await db.agreement.findMany({
          ...among(ids),
          select: { id: true, title: true, engagement },
        })
      ).map((row) => ({ ...row, name: row.title }))
    ),
    read('project', (ids) =>
      db.project.findMany({ ...among(ids), select: { id: true, name: true } })
    ),
    read('customer', async (ids) =>
      [...(await customerNames(deps, organizationId, ids))].map(
        ([id, name]) => ({ id, name })
      )
    ),
  ])
  return (subject) => names.get(subjectKey(subject)) ?? null
}

/** Rows about a record whose own name holds the search text. */
export async function searchSubjects(
  deps: CustomerListDeps,
  { tenantId }: ListRequest,
  q: string | undefined
): Promise<PrismaWhere> {
  if (!q) return {}
  const db = database(deps)
  const text = holdsText(q)
  const select = { id: true }
  const [engagements, changeOrders, deliverables, agreements] =
    await Promise.all([
      db.engagement.findMany({ where: { tenantId, name: text }, select }),
      db.changeOrder.findMany({ where: { tenantId, title: text }, select }),
      db.deliverable.findMany({ where: { tenantId, name: text }, select }),
      db.agreement.findMany({ where: { tenantId, title: text }, select }),
    ])
  const about = (subjectType: string, rows: Array<{ id: string }>) => ({
    subjectType,
    subjectId: { in: rows.map(({ id }) => id) },
  })
  return {
    OR: [
      about('handover', engagements),
      about('change_order', changeOrders),
      about('deliverable', deliverables),
      about('agreement', agreements),
    ],
  }
}
