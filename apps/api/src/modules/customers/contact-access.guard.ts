import type {
  ContactAccess,
  Engagement,
  PrismaClient,
} from '../../db/generated/prisma/client.js'
import type { ContactCapability } from './contact-access.schemas.js'

export type ContactAccessPrisma = Pick<
  PrismaClient,
  'contactAccess' | 'engagement' | 'engagementProject' | 'customerProjectLink'
>

export type EngagementAccess = {
  engagement: Engagement
  capabilities: Set<ContactCapability>
}

/** Live means not revoked and not past its expiry; checked on every request. */
export function isLiveAccess(row: ContactAccess, nowSeconds: number): boolean {
  if (row.revokedAt !== null) return false
  return row.expiresAt === null || Number(row.expiresAt) > nowSeconds
}

export async function listLiveAccess(
  prisma: Pick<ContactAccessPrisma, 'contactAccess'>,
  tenantId: string,
  contactId: string,
  nowSeconds: number
): Promise<ContactAccess[]> {
  const rows = await prisma.contactAccess.findMany({
    where: { tenantId, contactId, revokedAt: null },
  })
  return rows.filter((row) => isLiveAccess(row, nowSeconds))
}

function grants(
  row: ContactAccess,
  engagement: Engagement,
  projectIds: ReadonlySet<string>
): boolean {
  // Authority comes only from an explicit row for this contact's own customer;
  // never from email domain or customer membership.
  if (row.billingCustomerId !== engagement.billingCustomerId) return false
  if (row.scopeType === 'engagement') return row.scopeId === engagement.id
  return row.scopeType === 'project' && projectIds.has(row.scopeId)
}

/**
 * Capabilities a contact holds on one engagement, or null when the contact has
 * no live access that covers it. Callers report null as not found so
 * engagement existence never leaks across contacts, customers or tenants.
 */
export async function resolveEngagementAccess(
  prisma: ContactAccessPrisma,
  tenantId: string,
  contactId: string,
  engagementId: string,
  nowSeconds: number
): Promise<EngagementAccess | null> {
  const engagement = await prisma.engagement.findFirst({
    where: { tenantId, id: engagementId },
  })
  if (!engagement) return null
  const rows = await listLiveAccess(prisma, tenantId, contactId, nowSeconds)
  if (rows.length === 0) return null
  const links = await prisma.engagementProject.findMany({
    where: { tenantId, engagementId },
  })
  const projectIds = new Set(links.map((link) => link.projectId))
  const capabilities = new Set<ContactCapability>()
  for (const row of rows)
    if (grants(row, engagement, projectIds))
      for (const capability of row.capabilities)
        capabilities.add(capability as ContactCapability)
  return capabilities.size > 0 ? { engagement, capabilities } : null
}

/** Every engagement the contact can currently reach, with its capabilities. */
export async function listAccessibleEngagements(
  prisma: ContactAccessPrisma,
  tenantId: string,
  contactId: string,
  nowSeconds: number
): Promise<EngagementAccess[]> {
  const rows = await listLiveAccess(prisma, tenantId, contactId, nowSeconds)
  if (rows.length === 0) return []
  const engagementIds = new Set(
    rows.filter((row) => row.scopeType === 'engagement').map((row) => row.scopeId)
  )
  const projectScopeIds = rows
    .filter((row) => row.scopeType === 'project')
    .map((row) => row.scopeId)
  if (projectScopeIds.length > 0) {
    const links = await prisma.engagementProject.findMany({
      where: { tenantId, projectId: { in: projectScopeIds } },
    })
    for (const link of links) engagementIds.add(link.engagementId)
  }
  if (engagementIds.size === 0) return []
  const engagements = await prisma.engagement.findMany({
    where: { tenantId, id: { in: [...engagementIds] } },
    orderBy: { number: 'asc' },
  })
  const result: EngagementAccess[] = []
  for (const engagement of engagements) {
    const access = await resolveEngagementAccess(
      prisma,
      tenantId,
      contactId,
      engagement.id,
      nowSeconds
    )
    if (access) result.push(access)
  }
  return result
}

/** Reusable capability check: every named capability must be held. */
export function hasCapabilities(
  access: Pick<EngagementAccess, 'capabilities'>,
  required: readonly ContactCapability[]
): boolean {
  return required.every((capability) => access.capabilities.has(capability))
}

/**
 * Capabilities a contact holds on one project, via a project-scoped grant or an
 * engagement-scoped grant for an engagement that includes the project. Each
 * grant must belong to the customer that owns the project link, so a grant
 * never reaches another customer's project.
 */
export async function resolveProjectAccess(
  prisma: ContactAccessPrisma,
  tenantId: string,
  contactId: string,
  projectId: string,
  nowSeconds: number
): Promise<Set<ContactCapability> | null> {
  const rows = await listLiveAccess(prisma, tenantId, contactId, nowSeconds)
  if (rows.length === 0) return null
  const links = await prisma.engagementProject.findMany({
    where: { tenantId, projectId },
  })
  const engagements =
    links.length === 0
      ? []
      : await prisma.engagement.findMany({
          where: { tenantId, id: { in: links.map((link) => link.engagementId) } },
        })
  const customerLinks = await prisma.customerProjectLink.findMany({
    where: { tenantId, projectId },
  })
  const customersOfProject = new Set([
    ...engagements.map((engagement) => engagement.billingCustomerId),
    ...customerLinks.map((link) => link.billingCustomerId),
  ])
  const engagementIds = new Set(engagements.map((engagement) => engagement.id))
  const capabilities = new Set<ContactCapability>()
  for (const row of rows) {
    const reaches =
      (row.scopeType === 'project' && row.scopeId === projectId) ||
      (row.scopeType === 'engagement' && engagementIds.has(row.scopeId))
    if (!reaches || !customersOfProject.has(row.billingCustomerId)) continue
    if (
      row.scopeType === 'engagement' &&
      engagements.find((item) => item.id === row.scopeId)?.billingCustomerId !==
        row.billingCustomerId
    )
      continue
    for (const capability of row.capabilities)
      capabilities.add(capability as ContactCapability)
  }
  return capabilities.size > 0 ? capabilities : null
}
