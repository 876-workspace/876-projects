import type { Request, Response } from 'express'

import { getSessionPrincipal } from '../../http/session-auth.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import { loadCoreTeamPeople } from '../../platform/team-identity.js'
import { isAgentCaller } from '../delivery/delivery.decision-approval.js'
import type { DocsReadScope } from './docs.reads.tiers.js'

/**
 * The scope of a page detail read (D04, D05).
 *
 * - A verified person session (the mobile client) is a maintainer only when
 *   Core granted it `docs.maintain`.
 * - An agent caller, or a service credential with no person behind it (MCP,
 *   the CLI, collectors), keeps every tier. MCP reads are not changed.
 * - A service credential that attests a person (the web app sends
 *   `x-actor-membership-id`) is judged by that person's Core permissions. A
 *   person who cannot be resolved is a reader.
 */
export async function resolveDocsReadScope(
  req: Request,
  res: Response,
  organizationId: string
): Promise<DocsReadScope> {
  const session = getSessionPrincipal(res)
  if (session)
    return session.permissions.includes('docs.maintain')
      ? 'maintainer'
      : 'reader'
  if (isAgentCaller((name) => req.header(name), res.locals)) return 'maintainer'
  const membershipId = req.header('x-actor-membership-id')?.trim()
  if (!membershipId) return 'maintainer'
  try {
    const people = await loadCoreTeamPeople(organizationId)
    const matches = people.filter(
      (person) => person.membershipId === membershipId
    )
    const actor = matches.length === 1 ? matches[0] : null
    return actor?.status === 'active' &&
      actor.projectsAccess &&
      actor.permissions.includes('docs.maintain')
      ? 'maintainer'
      : 'reader'
  } catch (error) {
    if (error instanceof SessionIdentityUnavailable) return 'reader'
    throw error
  }
}
