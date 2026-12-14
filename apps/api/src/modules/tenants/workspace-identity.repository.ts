import type { WorkspaceIdentity } from '@876/projects/contracts'
import { prisma } from '../../db/index.js'

const select = { name: true, icon: true, urlKey: true } as const

export async function readIdentity(organizationId: string) {
  const tenant = await prisma.tenant.findUnique({
    where: { organizationId },
    select: { workspaceIdentity: { select } },
  })
  return tenant?.workspaceIdentity ?? null
}

/** The key reservation and identity switch commit together. Old keys stay reserved. */
export async function putIdentity(
  organizationId: string,
  input: WorkspaceIdentity
) {
  return prisma.$transaction(async (tx) => {
    const [tenant] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM projects_tenants WHERE organization_id = ${organizationId} FOR UPDATE
    `
    if (!tenant) return { status: 'tenant-missing' } as const
    await tx.workspaceUrlKey.createMany({
      data: { key: input.urlKey, tenantId: tenant.id },
      skipDuplicates: true,
    })
    const owner = await tx.workspaceUrlKey.findUnique({
      where: { key: input.urlKey },
      select: { tenantId: true },
    })
    if (owner?.tenantId !== tenant.id)
      return { status: 'key-unavailable' } as const
    const identity = await tx.workspaceIdentity.upsert({
      where: { tenantId: tenant.id },
      update: input,
      create: { ...input, tenantId: tenant.id },
      select,
    })
    return { status: 'saved', identity } as const
  })
}

/** Resolve aliases only inside the caller's current, verified organization. */
export async function resolveWorkspaceLink(
  organizationId: string,
  key: string
) {
  const matched = await prisma.workspaceUrlKey.findFirst({
    where: { key, tenant: { organizationId } },
    select: {
      tenant: { select: { workspaceIdentity: { select: { urlKey: true } } } },
    },
  })
  return matched?.tenant.workspaceIdentity?.urlKey ?? null
}
