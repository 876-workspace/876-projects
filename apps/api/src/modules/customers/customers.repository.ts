import { getPrisma } from './customers-db.repository.js'
import type {
  Approval,
  CustomerProjectLink,
  Engagement,
  EngagementProject,
  Prisma,
  PrismaClient,
} from '../../db/generated/prisma/client.js'
import { generateId } from './kernel/ids.js'
import type {
  CustomerProjectRole,
  EngagementProjectRole,
  EngagementStatus,
  EngagementType,
} from './customers.schemas.js'
import type { CustomerTenantCounts } from './customers.serializers.js'

export type EngagementWithProjects = Engagement & {
  projects: EngagementProject[]
}

export type CustomersRepositoryPrisma = Pick<
  PrismaClient,
  'customerProjectLink' | 'engagement' | 'engagementProject' | '$transaction'
>

export type LinkMutationResult =
  | { kind: 'ok'; row: CustomerProjectLink }
  | { kind: 'conflict'; reason: 'link_conflict' | 'primary_conflict' }
  | { kind: 'not_found' }

export type EngagementCreateOutcome =
  | { kind: 'ok'; row: EngagementWithProjects }
  | { kind: 'conflict'; reason: 'billing_project_conflict' }

export type EngagementUpdateOutcome =
  | { kind: 'ok'; row: EngagementWithProjects }
  | { kind: 'not_found' }
  | { kind: 'conflict' }

export type EngagementProjectCreateOutcome =
  | { kind: 'ok'; row: EngagementProject }
  | { kind: 'conflict' }

function getPrismaErrorText(error: unknown): string {
  if (!error || typeof error !== 'object') return ''
  const record = error as {
    message?: unknown
    meta?: { target?: unknown; constraint?: unknown; [k: string]: unknown }
  }
  const parts = [
    typeof record.message === 'string' ? record.message : '',
    record.meta ? JSON.stringify(record.meta) : '',
  ]
  return parts.join(' ').toLowerCase()
}

export function isPrismaUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  )
}

function classifyLinkUniqueViolation(
  error: unknown
): 'primary_conflict' | 'link_conflict' {
  const text = getPrismaErrorText(error)
  if (
    text.includes('one_primary') ||
    text.includes('is_primary') ||
    text.includes('isprimary')
  ) {
    return 'primary_conflict'
  }
  return 'link_conflict'
}

export async function summarizeCustomersForTenant(
  tenantId: string,
  billingCustomerIds?: readonly string[],
  prisma: CustomersRepositoryPrisma = getPrisma()
): Promise<Map<string, CustomerTenantCounts>> {
  const counts = new Map<string, CustomerTenantCounts>()
  const ensure = (customerId: string): CustomerTenantCounts => {
    let entry = counts.get(customerId)
    if (!entry) {
      entry = {
        projectLinkCount: 0,
        engagementCount: 0,
        activeEngagementCount: 0,
      }
      counts.set(customerId, entry)
    }
    return entry
  }

  const customerFilter =
    billingCustomerIds && billingCustomerIds.length > 0
      ? { billingCustomerId: { in: [...new Set(billingCustomerIds)] } }
      : {}

  const [links, engagements] = await Promise.all([
    prisma.customerProjectLink.findMany({
      where: { tenantId, ...customerFilter },
      select: { billingCustomerId: true },
    }),
    prisma.engagement.findMany({
      where: { tenantId, ...customerFilter },
      select: { billingCustomerId: true, status: true },
    }),
  ])

  for (const link of links) {
    ensure(link.billingCustomerId).projectLinkCount += 1
  }
  for (const engagement of engagements) {
    const entry = ensure(engagement.billingCustomerId)
    entry.engagementCount += 1
    if (engagement.status === 'active') {
      entry.activeEngagementCount += 1
    }
  }

  return counts
}

export async function listCustomerProjectLinks(
  tenantId: string,
  filter: {
    projectId?: string
    billingCustomerId?: string
    role?: CustomerProjectRole
    isPrimary?: boolean
    limit: number
    offset: number
  },
  prisma: CustomersRepositoryPrisma = getPrisma()
): Promise<{ items: CustomerProjectLink[]; totalCount: number; hasMore: boolean }> {
  const where: Prisma.CustomerProjectLinkWhereInput = {
    tenantId,
    ...(filter.projectId ? { projectId: filter.projectId } : {}),
    ...(filter.billingCustomerId
      ? { billingCustomerId: filter.billingCustomerId }
      : {}),
    ...(filter.role ? { role: filter.role } : {}),
    ...(filter.isPrimary !== undefined ? { isPrimary: filter.isPrimary } : {}),
  }

  const [items, totalCount] = await Promise.all([
    prisma.customerProjectLink.findMany({
      where,
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
      skip: filter.offset,
      take: filter.limit,
    }),
    prisma.customerProjectLink.count({ where }),
  ])

  return {
    items,
    totalCount,
    hasMore: filter.offset + items.length < totalCount,
  }
}

export async function findCustomerProjectLinkById(
  tenantId: string,
  projectId: string,
  linkId: string,
  prisma: CustomersRepositoryPrisma = getPrisma()
): Promise<CustomerProjectLink | null> {
  return prisma.customerProjectLink.findFirst({
    where: { id: linkId, tenantId, projectId },
  })
}

export async function createCustomerProjectLink(
  tenantId: string,
  input: {
    projectId: string
    billingCustomerId: string
    role: CustomerProjectRole
    isPrimary: boolean
    createdAt: bigint
  },
  prisma: CustomersRepositoryPrisma = getPrisma()
): Promise<LinkMutationResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      const existingCustomerLink = await tx.customerProjectLink.findFirst({
        where: {
          tenantId,
          projectId: input.projectId,
          billingCustomerId: input.billingCustomerId,
        },
      })
      if (existingCustomerLink) {
        return { kind: 'conflict', reason: 'link_conflict' } as const
      }

      if (input.isPrimary) {
        const existingPrimary = await tx.customerProjectLink.findFirst({
          where: {
            tenantId,
            projectId: input.projectId,
            isPrimary: true,
          },
        })
        if (existingPrimary) {
          return { kind: 'conflict', reason: 'primary_conflict' } as const
        }
      }

      const created = await tx.customerProjectLink.create({
        data: {
          id: generateId('customerProjectLink'),
          tenantId,
          projectId: input.projectId,
          billingCustomerId: input.billingCustomerId,
          role: input.role,
          isPrimary: input.isPrimary,
          createdAt: input.createdAt,
        },
      })
      return { kind: 'ok', row: created } as const
    })
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      return { kind: 'conflict', reason: classifyLinkUniqueViolation(error) }
    }
    throw error
  }
}

export async function updateCustomerProjectLink(
  tenantId: string,
  projectId: string,
  linkId: string,
  patch: {
    role?: CustomerProjectRole
    isPrimary?: boolean
  },
  prisma: CustomersRepositoryPrisma = getPrisma()
): Promise<LinkMutationResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.customerProjectLink.findFirst({
        where: { id: linkId, tenantId, projectId },
      })
      if (!existing) {
        return { kind: 'not_found' } as const
      }

      if (patch.isPrimary === true && !existing.isPrimary) {
        const existingPrimary = await tx.customerProjectLink.findFirst({
          where: {
            tenantId,
            projectId,
            isPrimary: true,
            NOT: { id: linkId },
          },
        })
        if (existingPrimary) {
          return { kind: 'conflict', reason: 'primary_conflict' } as const
        }
      }

      const updated = await tx.customerProjectLink.update({
        where: { id: existing.id },
        data: {
          ...(patch.role !== undefined ? { role: patch.role } : {}),
          ...(patch.isPrimary !== undefined ? { isPrimary: patch.isPrimary } : {}),
        },
      })
      return { kind: 'ok', row: updated } as const
    })
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      return { kind: 'conflict', reason: classifyLinkUniqueViolation(error) }
    }
    throw error
  }
}

export async function deleteCustomerProjectLink(
  tenantId: string,
  projectId: string,
  linkId: string,
  prisma: CustomersRepositoryPrisma = getPrisma()
): Promise<boolean> {
  const result = await prisma.customerProjectLink.deleteMany({
    where: { id: linkId, tenantId, projectId },
  })
  return result.count > 0
}

export async function listEngagements(
  tenantId: string,
  filter: {
    billingCustomerId?: string
    projectId?: string
    status?: EngagementStatus
    type?: EngagementType
    q?: string
    limit: number
    offset: number
  },
  prisma: CustomersRepositoryPrisma = getPrisma()
): Promise<{ items: EngagementWithProjects[]; totalCount: number; hasMore: boolean }> {
  const q = filter.q?.trim()
  const parsedNumberMatch = q?.match(/^(?:ENG-)?(\d+)$/i)
  const parsedNumber = parsedNumberMatch
    ? Number.parseInt(parsedNumberMatch[1], 10)
    : null

  const searchFilter: Prisma.EngagementWhereInput = q
    ? {
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          ...(parsedNumber !== null && Number.isSafeInteger(parsedNumber)
            ? [{ number: parsedNumber }]
            : []),
        ],
      }
    : {}

  const where: Prisma.EngagementWhereInput = {
    tenantId,
    ...(filter.billingCustomerId
      ? { billingCustomerId: filter.billingCustomerId }
      : {}),
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.type ? { type: filter.type } : {}),
    ...(filter.projectId
      ? { projects: { some: { tenantId, projectId: filter.projectId } } }
      : {}),
    ...searchFilter,
  }

  const [items, totalCount] = await Promise.all([
    prisma.engagement.findMany({
      where,
      include: {
        projects: { orderBy: [{ role: 'desc' }, { createdAt: 'asc' }] },
      },
      orderBy: [{ number: 'desc' }],
      skip: filter.offset,
      take: filter.limit,
    }),
    prisma.engagement.count({ where }),
  ])

  return {
    items,
    totalCount,
    hasMore: filter.offset + items.length < totalCount,
  }
}

export async function findEngagementById(
  tenantId: string,
  engagementId: string,
  prisma: CustomersRepositoryPrisma = getPrisma()
): Promise<EngagementWithProjects | null> {
  return prisma.engagement.findFirst({
    where: { id: engagementId, tenantId },
    include: {
      projects: { orderBy: [{ role: 'desc' }, { createdAt: 'asc' }] },
    },
  })
}

export async function findEngagementByBillingProjectId(
  tenantId: string,
  billingProjectId: string,
  prisma: CustomersRepositoryPrisma = getPrisma()
): Promise<Engagement | null> {
  return prisma.engagement.findFirst({
    where: { tenantId, billingProjectId },
  })
}

export async function createEngagement(
  tenantId: string,
  input: {
    billingCustomerId: string
    billingProjectId: string | null
    name: string
    type: EngagementType
    status: EngagementStatus
    ownerUserId: string
    primaryContactId: string | null
    startsAt: bigint | null
    targetEndAt: bigint | null
    completedAt: bigint | null
    warrantyEndsAt: bigint | null
    coverageNotes: string | null
    projects: Array<{ projectId: string; role: EngagementProjectRole }>
    now: bigint
  },
  prisma: CustomersRepositoryPrisma = getPrisma()
): Promise<EngagementCreateOutcome> {
  const maxAttempts = 5
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const created = await prisma.$transaction(async (tx) => {
        const agg = await tx.engagement.aggregate({
          where: { tenantId },
          _max: { number: true },
        })
        const nextNumber = (agg._max.number ?? 0) + 1

        return tx.engagement.create({
          data: {
            id: generateId('engagement'),
            tenantId,
            number: nextNumber,
            billingCustomerId: input.billingCustomerId,
            billingProjectId: input.billingProjectId,
            name: input.name,
            type: input.type,
            status: input.status,
            ownerUserId: input.ownerUserId,
            primaryContactId: input.primaryContactId,
            startsAt: input.startsAt,
            targetEndAt: input.targetEndAt,
            completedAt: input.completedAt,
            warrantyEndsAt: input.warrantyEndsAt,
            coverageNotes: input.coverageNotes,
            createdAt: input.now,
            updatedAt: input.now,
            ...(input.projects.length > 0
              ? {
                  projects: {
                    create: input.projects.map((link) => ({
                      tenantId,
                      projectId: link.projectId,
                      role: link.role,
                      createdAt: input.now,
                    })),
                  },
                }
              : {}),
          },
          include: {
            projects: { orderBy: [{ role: 'desc' }, { createdAt: 'asc' }] },
          },
        })
      })
      return { kind: 'ok', row: created }
    } catch (error) {
      if (!isPrismaUniqueViolation(error)) throw error
      const text = getPrismaErrorText(error)
      if (text.includes('billing_project') || text.includes('billingprojectid')) {
        return { kind: 'conflict', reason: 'billing_project_conflict' }
      }
      if (attempt === maxAttempts - 1) throw error
    }
  }
  throw new Error('Exhausted engagement number allocation attempts.')
}

export async function updateEngagement(
  tenantId: string,
  engagementId: string,
  patch: Prisma.EngagementUncheckedUpdateInput,
  prisma: CustomersRepositoryPrisma = getPrisma()
): Promise<EngagementUpdateOutcome> {
  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.engagement.findFirst({
        where: { id: engagementId, tenantId },
        select: { id: true },
      })
      if (!existing) return { kind: 'not_found' } as const

      const row = await tx.engagement.update({
        where: { tenantId_id: { tenantId, id: engagementId } },
        data: patch,
        include: {
          projects: { orderBy: [{ role: 'desc' }, { createdAt: 'asc' }] },
        },
      })
      return { kind: 'ok', row } as const
    })
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      return { kind: 'conflict' }
    }
    throw error
  }
}

export async function listEngagementProjects(
  tenantId: string,
  engagementId: string,
  prisma: CustomersRepositoryPrisma = getPrisma()
): Promise<EngagementProject[]> {
  return prisma.engagementProject.findMany({
    where: { tenantId, engagementId },
    orderBy: [{ role: 'desc' }, { createdAt: 'asc' }],
  })
}

export async function linkEngagementProject(
  tenantId: string,
  engagementId: string,
  projectId: string,
  role: EngagementProjectRole,
  createdAt: bigint,
  prisma: CustomersRepositoryPrisma = getPrisma()
): Promise<EngagementProjectCreateOutcome> {
  try {
    const existing = await prisma.engagementProject.findFirst({
      where: { tenantId, engagementId, projectId },
    })
    if (existing) {
      return { kind: 'conflict' }
    }

    const row = await prisma.engagementProject.create({
      data: {
        tenantId,
        engagementId,
        projectId,
        role,
        createdAt,
      },
    })
    return { kind: 'ok', row }
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      return { kind: 'conflict' }
    }
    throw error
  }
}

export async function unlinkEngagementProject(
  tenantId: string,
  engagementId: string,
  projectId: string,
  prisma: CustomersRepositoryPrisma = getPrisma()
): Promise<boolean> {
  const result = await prisma.engagementProject.deleteMany({
    where: { tenantId, engagementId, projectId },
  })
  return result.count > 0
}

export type CloseReadinessPendingRequestRecord = {
  id: string
  number: number
  subject: string | null
  classification: string
}

export async function listPendingClientRequests(
  tenantId: string,
  engagementId: string,
  prisma: Pick<PrismaClient, 'clientRequest'> = getPrisma()
): Promise<CloseReadinessPendingRequestRecord[]> {
  const rows = await prisma.clientRequest.findMany({
    where: {
      tenantId,
      engagementId,
      disposition: 'pending',
    },
    select: {
      id: true,
      number: true,
      subject: true,
      classification: true,
    },
    orderBy: [{ number: 'asc' }, { id: 'asc' }],
  })
  return rows.map((row) => ({
    id: row.id,
    number: row.number,
    subject: row.subject,
    classification: row.classification,
  }))
}

export async function findLatestHandoverApproval(
  tenantId: string,
  engagementId: string,
  prisma: Pick<PrismaClient, 'approval'> = getPrisma()
): Promise<Approval | null> {
  return prisma.approval.findFirst({
    where: {
      tenantId,
      subjectType: 'handover',
      subjectId: engagementId,
    },
    orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }],
  })
}
