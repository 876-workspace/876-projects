import { agentSessionActivity } from '../modules/agent-sessions/agent-session.activity.js'
import type { Request } from 'express'

import {
  getScopedAuthenticator,
  setScopedAuthenticatorForTests as setCoreAuthenticatorForTests,
  type ScopedServiceAuthenticator,
} from '../providers/core/service-auth/scoped.js'
import type { ServiceAuthDecision } from '../providers/core/service-auth/authenticate.js'
import { localServiceAuthenticator } from '../providers/identity/local-service.js'
import { providerSelections } from '../configuration/providers.js'

export type ProjectsServiceAuthenticator = ScopedServiceAuthenticator

export function getServiceAuthenticator(): ProjectsServiceAuthenticator {
  if (providerSelections().identity === 'local')
    return localServiceAuthenticator
  return getScopedAuthenticator('projects')
}

export function setServiceAuthenticatorForTests(
  value: ProjectsServiceAuthenticator | null
): void {
  setCoreAuthenticatorForTests('projects', value)
}

function readHeader(req: Request) {
  return (name: string): string | undefined => {
    const value = req.header(name)?.trim()
    return value ? value : undefined
  }
}

/**
 * Authorize a scoped service credential for one Projects tier scope. The
 * operator tier is platform-bound, so the organization requirement is null;
 * an organization-bound token is refused here.
 */
export async function authorizeProjectsScope(
  req: Request,
  scope: string
): Promise<ServiceAuthDecision> {
  const decision = await getServiceAuthenticator().authorize(readHeader(req), {
    scope,
    organizationId: null,
  })
  if (decision.ok) agentSessionActivity(req, undefined, () => {})
  return decision
}

export async function authorizeAnyProjectsScope(
  req: Request,
  scopes: readonly string[]
): Promise<ServiceAuthDecision> {
  let last: ServiceAuthDecision = { ok: false, reason: 'unauthenticated' }
  for (const scope of scopes) {
    const decision = await getServiceAuthenticator().authorize(
      readHeader(req),
      {
        scope,
        organizationId: null,
      }
    )
    if (decision.ok) {
      agentSessionActivity(req, undefined, () => {})
      return decision
    }
    last = decision
  }
  return last
}
