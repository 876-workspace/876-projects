import { randomBytes } from 'node:crypto'

import { getPrisma } from './customers-db.repository.js'
import type { PrismaClient } from '../../db/generated/prisma/client.js'
import { getError } from './kernel/errors.js'
import { sha256Hex } from './kernel/hash.js'
import { generateId } from './kernel/ids.js'
import type { ServiceResult } from './kernel/result.js'
import { nowUnixSeconds, toDbUnixSeconds } from './kernel/timestamps.js'
import {
  retrieveBillingContact,
  retrieveBillingCustomer,
  type CustomersBilling,
} from './billing.js'
import { listLiveAccess } from './contact-access.guard.js'
import { resolveTenant } from './host-reads.js'

/**
 * Delivers the one-time sign-in token to the contact. The host owns the link
 * URL and the transport; the API never returns the token to a caller.
 */
export type CustomersContactMailer = {
  sendLoginLink(input: {
    organizationId: string
    contactId: string
    email: string
    name: string
    token: string
    expiresAt: number
  }): Promise<{ ok: true } | { ok: false }>
}

export const LOGIN_LINK_TTL_SECONDS = 15 * 60
export const SESSION_TTL_SECONDS = 8 * 60 * 60
export const LOGIN_LINK_WINDOW_SECONDS = 60 * 60
export const LOGIN_LINK_MAX_PER_WINDOW = 5

export type ContactSessionPrisma = Pick<
  PrismaClient,
  | 'tenant'
  | 'project'
  | 'contactAccess'
  | 'contactLoginToken'
  | 'contactSession'
  | '$transaction'
>

export type ContactSessionServiceDeps = {
  billing: CustomersBilling
  prisma?: ContactSessionPrisma
  mailer?: CustomersContactMailer
  now?: () => number
}

export type VerifiedContactSession = {
  sessionToken: string
  expiresAt: number
  contactId: string
  billingCustomerId: string
}

export type ResolvedContactSession = {
  sessionId: string
  tenantId: string
  organizationId: string
  contactId: string
  billingCustomerId: string
}

export type ContactSessionService = {
  issueLoginLink(
    organizationId: string,
    input: { contactId: string; billingCustomerId: string }
  ): Promise<ServiceResult<{ expiresAt: number }>>
  verifyLoginLink(
    organizationId: string,
    token: string
  ): Promise<ServiceResult<VerifiedContactSession>>
  resolveSession(
    organizationId: string,
    sessionToken: string
  ): Promise<ServiceResult<ResolvedContactSession>>
  endSession(organizationId: string, sessionToken: string): Promise<void>
  revokeSessionsForContact(
    tenantId: string,
    contactId: string
  ): Promise<void>
}

function newToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashContactToken(token: string): string {
  return sha256Hex(token)
}

function displayName(contact: {
  firstName: string | null
  lastName: string | null
  email: string | null
}): string {
  const name = [contact.firstName, contact.lastName].filter(Boolean).join(' ')
  return name || contact.email || 'there'
}

export function createContactSessionService(
  deps: ContactSessionServiceDeps
): ContactSessionService {
  const db = (): ContactSessionPrisma => deps.prisma ?? getPrisma()
  const now = (): number => (deps.now ?? nowUnixSeconds)()

  return {
    async issueLoginLink(organizationId, input) {
      const prisma = db()
      const tenant = await resolveTenant(organizationId, prisma)
      if (!tenant)
        return { data: null, error: getError('projects/tenant-not-found') }
      const at = now()

      const live = await listLiveAccess(
        prisma,
        tenant.id,
        input.contactId,
        at
      )
      if (!live.some((row) => row.billingCustomerId === input.billingCustomerId))
        return {
          data: null,
          error: getError('projects/customers-contact-access-not-found'),
        }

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
      const email = contact.data.email?.trim()
      if (!email)
        return {
          data: null,
          error: getError('projects/customers-contact-not-found', {
            description: 'The contact has no email address.',
          }),
        }

      const token = newToken()
      const expiresAt = at + LOGIN_LINK_TTL_SECONDS
      // The count and the insert share one transaction behind a per-contact
      // advisory lock, so concurrent requests cannot all pass the count.
      const issued = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contact-login-link:${tenant.id}:${input.contactId}`}))`
        const recent = await tx.contactLoginToken.count({
          where: {
            tenantId: tenant.id,
            contactId: input.contactId,
            createdAt: { gte: toDbUnixSeconds(at - LOGIN_LINK_WINDOW_SECONDS) },
          },
        })
        if (recent >= LOGIN_LINK_MAX_PER_WINDOW) return null
        return tx.contactLoginToken.create({
          data: {
            id: generateId('contactLoginToken'),
            tenantId: tenant.id,
            contactId: input.contactId,
            billingCustomerId: input.billingCustomerId,
            tokenHash: hashContactToken(token),
            expiresAt: toDbUnixSeconds(expiresAt),
            createdAt: toDbUnixSeconds(at),
          },
        })
      })
      if (issued === null)
        return {
          data: null,
          error: getError('projects/customers-portal-link-rate-limited'),
        }
      const row = issued

      const sent = deps.mailer
        ? await deps.mailer
            .sendLoginLink({
              organizationId,
              contactId: input.contactId,
              email,
              name: displayName(contact.data),
              token,
              expiresAt,
            })
            .catch(() => ({ ok: false as const }))
        : { ok: false as const }
      if (!sent.ok) {
        // An undelivered token must not stay usable.
        await prisma.contactLoginToken.updateMany({
          where: { id: row.id, tenantId: tenant.id, usedAt: null },
          data: { usedAt: toDbUnixSeconds(at) },
        })
        return {
          data: null,
          error: getError('projects/customers-mailer-unavailable'),
        }
      }
      return { data: { expiresAt }, error: null }
    },

    async verifyLoginLink(organizationId, token) {
      const prisma = db()
      const invalid = {
        data: null,
        error: getError('projects/customers-portal-link-invalid'),
      } as const
      const tenant = await resolveTenant(organizationId, prisma)
      if (!tenant || !token) return invalid
      const at = now()
      const row = await prisma.contactLoginToken.findFirst({
        where: { tenantId: tenant.id, tokenHash: hashContactToken(token) },
      })
      if (!row) return invalid

      // Single use: only one caller can flip usedAt from null.
      const consumed = await prisma.contactLoginToken.updateMany({
        where: {
          id: row.id,
          tenantId: tenant.id,
          usedAt: null,
          expiresAt: { gt: toDbUnixSeconds(at) },
        },
        data: { usedAt: toDbUnixSeconds(at) },
      })
      if (consumed.count !== 1) return invalid

      const live = await listLiveAccess(prisma, tenant.id, row.contactId, at)
      if (live.length === 0) return invalid

      const sessionToken = newToken()
      const expiresAt = at + SESSION_TTL_SECONDS
      await prisma.contactSession.create({
        data: {
          id: generateId('contactSession'),
          tenantId: tenant.id,
          contactId: row.contactId,
          billingCustomerId: row.billingCustomerId,
          tokenHash: hashContactToken(sessionToken),
          expiresAt: toDbUnixSeconds(expiresAt),
          createdAt: toDbUnixSeconds(at),
        },
      })
      return {
        data: {
          sessionToken,
          expiresAt,
          contactId: row.contactId,
          billingCustomerId: row.billingCustomerId,
        },
        error: null,
      }
    },

    async resolveSession(organizationId, sessionToken) {
      const prisma = db()
      const required = {
        data: null,
        error: getError('projects/customers-portal-session-required'),
      } as const
      if (!sessionToken) return required
      const tenant = await resolveTenant(organizationId, prisma)
      if (!tenant) return required
      const at = now()
      const row = await prisma.contactSession.findFirst({
        where: {
          tenantId: tenant.id,
          tokenHash: hashContactToken(sessionToken),
        },
      })
      if (!row || row.revokedAt !== null || Number(row.expiresAt) <= at)
        return required
      return {
        data: {
          sessionId: row.id,
          tenantId: tenant.id,
          organizationId,
          contactId: row.contactId,
          billingCustomerId: row.billingCustomerId,
        },
        error: null,
      }
    },

    async endSession(organizationId, sessionToken) {
      const prisma = db()
      const tenant = await resolveTenant(organizationId, prisma)
      if (!tenant || !sessionToken) return
      await prisma.contactSession.updateMany({
        where: {
          tenantId: tenant.id,
          tokenHash: hashContactToken(sessionToken),
          revokedAt: null,
        },
        data: { revokedAt: toDbUnixSeconds(now()) },
      })
    },

    async revokeSessionsForContact(tenantId, contactId) {
      await db().contactSession.updateMany({
        where: { tenantId, contactId, revokedAt: null },
        data: { revokedAt: toDbUnixSeconds(now()) },
      })
    },
  }
}
