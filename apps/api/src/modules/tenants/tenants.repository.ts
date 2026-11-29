import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import type { TenantRow } from './tenants.serializers.js'
import type { WorkStructurePreset } from '../work-structure/presets.js'

export async function retrieveByOrganization(
  organizationId: string
): Promise<TenantRow | null> {
  return prisma.tenant.findUnique({
    where: { organizationId },
  })
}

export async function retrieveBySlug(
  organizationSlug: string
): Promise<TenantRow | null> {
  const direct = await prisma.tenant.findUnique({
    where: { organizationSlug },
  })
  if (direct) return direct
  const localOrg = await prisma.localOrganization.findUnique({
    where: { slug: organizationSlug },
    select: { id: true },
  })
  if (!localOrg) return null
  return prisma.tenant.findUnique({
    where: { organizationId: localOrg.id },
  })
}

export async function retrieveSlugByOrganization(
  organizationId: string
): Promise<string | null> {
  const tenant = await prisma.tenant.findUnique({
    where: { organizationId },
    select: { organizationSlug: true },
  })
  if (tenant?.organizationSlug) return tenant.organizationSlug
  const localOrg = await prisma.localOrganization.findUnique({
    where: { id: organizationId },
    select: { slug: true },
  })
  return localOrg?.slug ?? null
}

export async function retrieveById(id: string): Promise<TenantRow | null> {
  return prisma.tenant.findUnique({
    where: { id },
  })
}

export async function ensureAccountRefSalt(
  tenantId: string,
  candidateSalt: string,
  updatedAt: bigint
): Promise<string> {
  await prisma.tenant.updateMany({
    where: { id: tenantId, accountRefSalt: null },
    data: { accountRefSalt: candidateSalt, updatedAt },
  })
  const row = await prisma.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { accountRefSalt: true },
  })
  return row.accountRefSalt ?? candidateSalt
}

export async function updatePresetKey(
  id: string,
  presetKey: string,
  updatedAt: bigint
): Promise<TenantRow> {
  return prisma.tenant.update({ where: { id }, data: { presetKey, updatedAt } })
}

export async function createTenant(params: {
  tenantId: string
  organizationId: string
  now: bigint
}): Promise<TenantRow> {
  return prisma.tenant.create({
    data: {
      id: params.tenantId,
      organizationId: params.organizationId,
      triageProjectId: null,
      createdAt: params.now,
      updatedAt: params.now,
    },
  })
}

/** Onboarding may follow an earlier bare ensure; serialize it per tenant. */
export async function ensureTriageProject(
  tenantId: string,
  now: bigint
): Promise<TenantRow> {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM projects_tenants WHERE id = ${tenantId} FOR UPDATE`
    const tenant = await tx.tenant.findUniqueOrThrow({
      where: { id: tenantId },
    })
    if (tenant.triageProjectId) return tenant
    const project = await tx.project.create({
      data: {
        id: generateId('project'),
        tenantId,
        name: 'Triage',
        key: 'TRI',
        slug: 'triage',
        status: 'active',
        health: 'no-signal',
        nextIssueNumber: 1,
        position: 0,
        createdAt: now,
        updatedAt: now,
      },
    })
    return tx.tenant.update({
      where: { id: tenantId },
      data: { triageProjectId: project.id, updatedAt: now },
    })
  })
}

export async function createWithTriageProject(params: {
  tenantId: string
  organizationId: string
  triageProjectId: string
  triageProjectKey: string
  triageProjectSlug: string
  now: bigint
  preset: WorkStructurePreset
}): Promise<TenantRow> {
  return prisma.$transaction(async (tx) => {
    const tenant = await tx.tenant.create({
      data: {
        id: params.tenantId,
        organizationId: params.organizationId,
        triageProjectId: null,
        createdAt: params.now,
        updatedAt: params.now,
      },
    })

    await tx.project.create({
      data: {
        id: params.triageProjectId,
        tenantId: tenant.id,
        name: 'Triage',
        key: params.triageProjectKey,
        slug: params.triageProjectSlug,
        status: 'active',
        health: 'no-signal',
        nextIssueNumber: 1,
        position: 0,
        createdAt: params.now,
        updatedAt: params.now,
      },
    })

    await tx.workItemType.createMany({
      data: params.preset.workItemTypes.map((item) => ({
        id: generateId('workItemType'),
        tenantId: tenant.id,
        ...item,
        description: null,
        archivedAt: null,
        createdAt: params.now,
        updatedAt: params.now,
      })),
    })
    await tx.workflowState.createMany({
      data: params.preset.workflowStates.map((item) => ({
        id: generateId('workflowState'),
        tenantId: tenant.id,
        ...item,
        description: null,
        archivedAt: null,
        createdAt: params.now,
        updatedAt: params.now,
      })),
    })
    if (params.preset.customFields.length > 0) {
      await tx.customField.createMany({
        data: params.preset.customFields.map((item) => ({
          id: generateId('customField'),
          tenantId: tenant.id,
          ...item,
          options: undefined,
          required: false,
          description: null,
          archivedAt: null,
          createdAt: params.now,
          updatedAt: params.now,
        })),
      })
    }

    return tx.tenant.update({
      where: { id: tenant.id },
      data: {
        triageProjectId: params.triageProjectId,
        updatedAt: params.now,
      },
    })
  })
}
