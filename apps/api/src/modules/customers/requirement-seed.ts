import { getPrisma } from './customers-db.repository.js'
import type { Prisma, PrismaClient, WorkItemType } from '../../db/generated/prisma/client.js'
import { getError } from './kernel/errors.js'
import { generateId } from './kernel/ids.js'
import type { ServiceResult } from './kernel/result.js'
import { fromDbUnixSeconds, nowUnixSeconds, toDbUnixSeconds } from './kernel/timestamps.js'
import { isPrismaUniqueViolation } from './customers.repository.js'
import { resolveTenant, type HostReadsPrisma } from './host-reads.js'

export const REQUIREMENT_WORK_ITEM_TYPE_DEFAULTS = {
  key: 'requirement',
  name: 'Requirement',
  iconKey: 'file-check',
  color: '#0d9488',
  hierarchyLevel: 1,
  description:
    'Approved client requirement tracked against a customer engagement.',
  isDefault: false,
} as const

export type RequirementWorkItemTypeRecord = {
  object: 'projects.work-item-type'
  id: string
  tenantId: string
  key: string
  name: string
  iconKey: string
  color: string
  hierarchyLevel: number
  description: string | null
  isDefault: boolean
  position: number
  createdAt: number
  updatedAt: number
  created: boolean
}

export type CustomersBootstrapResult = {
  object: 'projects.customers-bootstrap'
  tenantId: string
  requirementWorkItemType: RequirementWorkItemTypeRecord
}

export type RequirementSeedTx = Pick<Prisma.TransactionClient, 'workItemType'>

export type RequirementSeedPrisma = Pick<
  PrismaClient,
  'workItemType' | '$transaction'
> &
  Partial<HostReadsPrisma>

function serializeWorkItemType(
  row: WorkItemType,
  created: boolean
): RequirementWorkItemTypeRecord {
  return {
    object: 'projects.work-item-type',
    id: row.id,
    tenantId: row.tenantId,
    key: row.key,
    name: row.name,
    iconKey: row.iconKey,
    color: row.color,
    hierarchyLevel: row.hierarchyLevel,
    description: row.description,
    isDefault: row.isDefault,
    position: row.position,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
    created,
  }
}

/**
 * Idempotently ensures the `requirement` WorkItemType exists for a tenant in
 * `projects_work_item_types` (Phase 02d). Safe to invoke on module enable,
 * bootstrap, or tests. Restores an archived `requirement` type if present.
 */
export async function ensureRequirementWorkItemType(
  tenantId: string,
  deps?: { prisma?: Pick<PrismaClient, 'workItemType' | '$transaction'> }
): Promise<RequirementWorkItemTypeRecord> {
  const prisma = deps?.prisma ?? getPrisma()
  const now = toDbUnixSeconds(nowUnixSeconds())

  return prisma.$transaction(async (tx: RequirementSeedTx) => {
    const existing = await tx.workItemType.findUnique({
      where: {
        tenantId_key: {
          tenantId,
          key: REQUIREMENT_WORK_ITEM_TYPE_DEFAULTS.key,
        },
      },
    })

    if (existing) {
      if (existing.archivedAt !== null) {
        const restored = await tx.workItemType.update({
          where: { id: existing.id },
          data: { archivedAt: null, updatedAt: now },
        })
        return serializeWorkItemType(restored, false)
      }
      return serializeWorkItemType(existing, false)
    }

    const agg = await tx.workItemType.aggregate({
      where: { tenantId },
      _max: { position: true },
    })
    const position = (agg._max.position ?? -1) + 1

    try {
      const created = await tx.workItemType.create({
        data: {
          id: generateId('workItemType'),
          tenantId,
          ...REQUIREMENT_WORK_ITEM_TYPE_DEFAULTS,
          position,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      })
      return serializeWorkItemType(created, true)
    } catch (error) {
      if (!isPrismaUniqueViolation(error)) throw error
      const concurrent = await tx.workItemType.findUnique({
        where: {
          tenantId_key: {
            tenantId,
            key: REQUIREMENT_WORK_ITEM_TYPE_DEFAULTS.key,
          },
        },
      })
      if (!concurrent) throw error
      return serializeWorkItemType(concurrent, false)
    }
  })
}

export async function ensureRequirementWorkItemTypeForOrganization(
  organizationId: string,
  deps?: { prisma?: PrismaClient }
): Promise<ServiceResult<CustomersBootstrapResult>> {
  const prisma = deps?.prisma ?? getPrisma()
  const tenant = await resolveTenant(organizationId, prisma)
  if (!tenant) {
    return {
      data: null,
      error: getError('projects/tenant-not-found', {
        details: { organizationId },
      }),
    }
  }

  const requirementWorkItemType = await ensureRequirementWorkItemType(
    tenant.id,
    { prisma }
  )

  return {
    data: {
      object: 'projects.customers-bootstrap',
      tenantId: tenant.id,
      requirementWorkItemType,
    },
    error: null,
  }
}
