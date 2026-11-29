import { getPrisma } from './customers-db.repository.js'
import type { PrismaClient } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from './kernel/errors.js'
import { generateId } from './kernel/ids.js'
import type { ListPayload, ServiceResult } from './kernel/result.js'
import { nowUnixSeconds, toDbUnixSeconds } from './kernel/timestamps.js'
import {
  retrieveBillingContact,
  retrieveBillingCustomer,
  type CustomersBilling,
} from './billing.js'
import {
  inviteContactAccessSchema,
  listContactAccessQuerySchema,
  updateContactAccessSchema,
  type InviteContactAccessInput,
  type ListContactAccessQuery,
  type UpdateContactAccessInput,
} from './contact-access.schemas.js'
import {
  serializeContactAccess,
  type ContactAccessDto,
} from './contact-access.serializers.js'
import { isLiveAccess } from './contact-access.guard.js'
import type { ContactSessionService } from './contact-session.service.js'
import { resolveTenant } from './host-reads.js'

export type ContactAccessServicePrisma = Pick<
  PrismaClient,
  | 'tenant'
  | 'project'
  | 'contactAccess'
  | 'engagement'
  | 'engagementProject'
  | 'customerProjectLink'
>

export type ContactAccessActor = {
  userId?: string | null
  isAgent?: boolean
  authorizeProject?: (projectId: string) => Promise<ProjectsError | null>
}

export type ContactAccessService = {
  list(
    organizationId: string,
    query?: ListContactAccessQuery,
    readableProjectIds?: readonly string[]
  ): Promise<ServiceResult<ListPayload<ContactAccessDto>>>
  invite(
    organizationId: string,
    input: InviteContactAccessInput,
    actor: ContactAccessActor
  ): Promise<ServiceResult<{ access: ContactAccessDto; linkSent: boolean }>>
  update(
    organizationId: string,
    accessId: string,
    input: UpdateContactAccessInput,
    actor: ContactAccessActor
  ): Promise<ServiceResult<ContactAccessDto>>
  revoke(
    organizationId: string,
    accessId: string,
    actor: ContactAccessActor
  ): Promise<ServiceResult<ContactAccessDto>>
  sendLink(
    organizationId: string,
    accessId: string,
    actor: ContactAccessActor
  ): Promise<ServiceResult<{ expiresAt: number }>>
}

export type ContactAccessServiceDeps = {
  billing: CustomersBilling
  sessions: ContactSessionService
  prisma?: ContactAccessServicePrisma
  now?: () => number
}

function invalid(error: { issues: { message: string; path: PropertyKey[] }[] }) {
  const first = error.issues[0]
  return getError('projects/invalid-request', {
    description: first?.message ?? 'Invalid contact access payload.',
    ...(first && first.path.length > 0
      ? { param: first.path.map(String).join('.') }
      : {}),
  })
}

export function createContactAccessService(
  deps: ContactAccessServiceDeps
): ContactAccessService {
  const db = (): ContactAccessServicePrisma => deps.prisma ?? getPrisma()
  const now = (): number => (deps.now ?? nowUnixSeconds)()

  /** Granting client authority is a human decision, never an agent's. */
  function requireHuman(actor: ContactAccessActor) {
    const userId = actor.userId?.trim()
    if (!userId || actor.isAgent === true)
      return {
        data: null,
        error: getError('projects/forbidden', {
          description: 'Only a signed-in person can manage client access.',
        }),
      } as const
    return { data: userId, error: null } as const
  }

  async function scopeBelongsToCustomer(
    prisma: ContactAccessServicePrisma,
    tenantId: string,
    customerId: string,
    scopeType: string,
    scopeId: string
  ): Promise<boolean> {
    if (scopeType === 'engagement') {
      const engagement = await prisma.engagement.findFirst({
        where: { tenantId, id: scopeId },
      })
      return engagement?.billingCustomerId === customerId
    }
    const link = await prisma.customerProjectLink.findFirst({
      where: { tenantId, projectId: scopeId, billingCustomerId: customerId },
    })
    if (link) return true
    const engagements = await prisma.engagementProject.findMany({
      where: { tenantId, projectId: scopeId },
    })
    if (engagements.length === 0) return false
    const owners = await prisma.engagement.findMany({
      where: {
        tenantId,
        billingCustomerId: customerId,
        id: { in: engagements.map((row) => row.engagementId) },
      },
    })
    return owners.length > 0
  }

  async function load(organizationId: string, accessId: string) {
    const prisma = db()
    const tenant = await resolveTenant(organizationId, prisma)
    if (!tenant)
      return {
        data: null,
        error: getError('projects/tenant-not-found'),
      } as const
    const row = await prisma.contactAccess.findFirst({
      where: { tenantId: tenant.id, id: accessId.trim() },
    })
    if (!row)
      return {
        data: null,
        error: getError('projects/customers-contact-access-not-found'),
      } as const
    return { data: { prisma, tenant, row }, error: null } as const
  }

  function authorizeProject(
    actor: ContactAccessActor,
    scopeType: string,
    scopeId: string
  ) {
    return scopeType === 'project' ? actor.authorizeProject?.(scopeId) : null
  }

  return {
    async list(organizationId, rawQuery = {}, readableProjectIds) {
      const parsed = listContactAccessQuerySchema.safeParse(rawQuery)
      if (!parsed.success) return { data: null, error: invalid(parsed.error) }
      const prisma = db()
      const tenant = await resolveTenant(organizationId, prisma)
      if (!tenant)
        return { data: null, error: getError('projects/tenant-not-found') }
      const q = parsed.data
      const rows = await prisma.contactAccess.findMany({
        where: {
          tenantId: tenant.id,
          ...(q.billingCustomerId ? { billingCustomerId: q.billingCustomerId } : {}),
          ...(q.contactId ? { contactId: q.contactId } : {}),
          ...(q.scopeType ? { scopeType: q.scopeType } : {}),
          ...(q.scopeId ? { scopeId: q.scopeId } : {}),
          ...(q.includeRevoked ? {} : { revokedAt: null }),
          ...(readableProjectIds
            ? {
                OR: [
                  { scopeType: { not: 'project' } },
                  {
                    scopeType: 'project',
                    scopeId: { in: [...readableProjectIds] },
                  },
                ],
              }
            : {}),
        },
        orderBy: { createdAt: 'asc' },
      })
      return {
        data: {
          items: rows.map(serializeContactAccess),
          hasMore: false,
          totalCount: rows.length,
        },
        error: null,
      }
    },

    async invite(organizationId, rawInput, actor) {
      const human = requireHuman(actor)
      if (human.error) return human
      const parsed = inviteContactAccessSchema.safeParse(rawInput)
      if (!parsed.success) return { data: null, error: invalid(parsed.error) }
      const input = parsed.data
      const denied = await authorizeProject(
        actor,
        input.scopeType,
        input.scopeId
      )
      if (denied) return { data: null, error: denied }
      const prisma = db()
      const tenant = await resolveTenant(organizationId, prisma)
      if (!tenant)
        return { data: null, error: getError('projects/tenant-not-found') }

      // The contact must exist under this Billing customer; Billing is the
      // owner of contacts and the only source of the contact's identity.
      const customer = await retrieveBillingCustomer(
        deps.billing,
        organizationId,
        input.billingCustomerId
      )
      if (customer.error !== null) return customer
      const contact = await retrieveBillingContact(
        deps.billing,
        organizationId,
        customer.data,
        input.contactId
      )
      if (contact.error !== null) return contact

      if (
        !(await scopeBelongsToCustomer(
          prisma,
          tenant.id,
          customer.data.id,
          input.scopeType,
          input.scopeId
        ))
      )
        return {
          data: null,
          error: getError('projects/customers-contact-access-invalid-scope', {
            param: 'scopeId',
          }),
        }

      const at = now()
      const unrevoked = await prisma.contactAccess.findMany({
        where: {
          tenantId: tenant.id,
          contactId: input.contactId,
          scopeType: input.scopeType,
          scopeId: input.scopeId,
          revokedAt: null,
        },
      })
      if (unrevoked.some((row) => isLiveAccess(row, at)))
        return {
          data: null,
          error: getError('projects/customers-contact-access-conflict'),
        }
      // An expired grant is renewed by replacing it.
      for (const row of unrevoked)
        await prisma.contactAccess.updateMany({
          where: { id: row.id, tenantId: tenant.id, revokedAt: null },
          data: { revokedAt: toDbUnixSeconds(at), updatedAt: toDbUnixSeconds(at) },
        })

      const created = await prisma.contactAccess.create({
        data: {
          id: generateId('contactAccess'),
          tenantId: tenant.id,
          contactId: input.contactId,
          billingCustomerId: customer.data.id,
          scopeType: input.scopeType,
          scopeId: input.scopeId,
          capabilities: input.capabilities,
          expiresAt:
            input.expiresAt === undefined || input.expiresAt === null
              ? null
              : toDbUnixSeconds(input.expiresAt),
          revokedAt: null,
          invitedByUserId: human.data,
          createdAt: toDbUnixSeconds(at),
          updatedAt: toDbUnixSeconds(at),
        },
      })
      const link = await deps.sessions.issueLoginLink(organizationId, {
        contactId: input.contactId,
        billingCustomerId: customer.data.id,
      })
      return {
        data: { access: serializeContactAccess(created), linkSent: link.error === null },
        error: null,
      }
    },

    async update(organizationId, accessId, rawInput, actor) {
      const human = requireHuman(actor)
      if (human.error) return human
      const parsed = updateContactAccessSchema.safeParse(rawInput)
      if (!parsed.success) return { data: null, error: invalid(parsed.error) }
      const found = await load(organizationId, accessId)
      if (found.error) return found
      const { prisma, tenant, row } = found.data
      const denied = await authorizeProject(actor, row.scopeType, row.scopeId)
      if (denied) return { data: null, error: denied }
      if (row.revokedAt !== null)
        return {
          data: null,
          error: getError('projects/customers-contact-access-not-found'),
        }
      const input = parsed.data
      const at = toDbUnixSeconds(now())
      const changed = await prisma.contactAccess.updateMany({
        where: { id: row.id, tenantId: tenant.id, revokedAt: null },
        data: {
          ...(input.capabilities ? { capabilities: input.capabilities } : {}),
          ...(input.expiresAt !== undefined
            ? {
                expiresAt:
                  input.expiresAt === null ? null : toDbUnixSeconds(input.expiresAt),
              }
            : {}),
          updatedAt: at,
        },
      })
      if (changed.count !== 1)
        return {
          data: null,
          error: getError('projects/customers-contact-access-not-found'),
        }
      const fresh = await prisma.contactAccess.findFirst({
        where: { id: row.id, tenantId: tenant.id },
      })
      return fresh
        ? { data: serializeContactAccess(fresh), error: null }
        : {
            data: null,
            error: getError('projects/customers-contact-access-not-found'),
          }
    },

    async revoke(organizationId, accessId, actor) {
      const human = requireHuman(actor)
      if (human.error) return human
      const found = await load(organizationId, accessId)
      if (found.error) return found
      const { prisma, tenant, row } = found.data
      const denied = await authorizeProject(actor, row.scopeType, row.scopeId)
      if (denied) return { data: null, error: denied }
      const at = toDbUnixSeconds(now())
      if (row.revokedAt === null)
        await prisma.contactAccess.updateMany({
          where: { id: row.id, tenantId: tenant.id, revokedAt: null },
          data: { revokedAt: at, updatedAt: at },
        })
      // Every request re-resolves access, so revocation is already immediate;
      // closing sessions once nothing is left keeps the table tidy.
      const remaining = await prisma.contactAccess.findMany({
        where: { tenantId: tenant.id, contactId: row.contactId, revokedAt: null },
      })
      if (!remaining.some((item) => isLiveAccess(item, now())))
        await deps.sessions.revokeSessionsForContact(tenant.id, row.contactId)
      const fresh = await prisma.contactAccess.findFirst({
        where: { id: row.id, tenantId: tenant.id },
      })
      return fresh
        ? { data: serializeContactAccess(fresh), error: null }
        : {
            data: null,
            error: getError('projects/customers-contact-access-not-found'),
          }
    },

    async sendLink(organizationId, accessId, actor) {
      const human = requireHuman(actor)
      if (human.error) return human
      const found = await load(organizationId, accessId)
      if (found.error) return found
      const denied = await authorizeProject(
        actor,
        found.data.row.scopeType,
        found.data.row.scopeId
      )
      if (denied) return { data: null, error: denied }
      return deps.sessions.issueLoginLink(organizationId, {
        contactId: found.data.row.contactId,
        billingCustomerId: found.data.row.billingCustomerId,
      })
    },
  }
}
