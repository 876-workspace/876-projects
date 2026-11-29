import type { Request } from 'express'

import { getPrisma } from './customers-db.repository.js'
import type { PrismaClient } from '../../db/generated/prisma/client.js'
import { nowUnixSeconds } from './kernel/timestamps.js'
import type { CustomersBilling } from './billing.js'
import { resolveProjectAccess } from './contact-access.guard.js'
import { CONTACT_SESSION_HEADER } from './contact-portal.routes.js'
import { createContactSessionService } from './contact-session.service.js'

/**
 * Binds the project portal (`@876/projects-portal`) to ContactAccess: resolves
 * the contact session on the request, then the capabilities that contact holds
 * on the project. Returns null for anything without live access.
 */
export function createContactProjectAccessResolver(deps: {
  billing: CustomersBilling
  prisma?: PrismaClient
}) {
  const sessions = createContactSessionService({
    billing: deps.billing,
    prisma: deps.prisma,
  })
  return async function resolveContactProjectAccess(
    req: Request,
    scope: { organizationId: string; tenantId: string; projectId: string }
  ) {
    const session = await sessions.resolveSession(
      scope.organizationId,
      req.header(CONTACT_SESSION_HEADER)?.trim() ?? ''
    )
    if (session.error !== null || session.data.tenantId !== scope.tenantId)
      return null
    const capabilities = await resolveProjectAccess(
      deps.prisma ?? getPrisma(),
      scope.tenantId,
      session.data.contactId,
      session.data.billingCustomerId,
      scope.projectId,
      nowUnixSeconds()
    )
    return capabilities
      ? {
          contactId: session.data.contactId,
          billingCustomerId: session.data.billingCustomerId,
          capabilities,
        }
      : null
  }
}
