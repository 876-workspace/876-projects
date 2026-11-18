import { agentSessionActivity } from '../modules/agent-sessions/agent-session.activity.js'
import type { Request } from 'express'

import type {
  ProviderServiceAuthDecision as ServiceAuthDecision,
  ProviderServiceAuthenticator as ServiceAuthenticator,
} from '@876/projects/providers'
import { providers } from '../providers/index.js'

export type ProjectsServiceAuthenticator = ServiceAuthenticator
export type { ServiceAuthDecision }

let override: ProjectsServiceAuthenticator | null = null

export function getServiceAuthenticator(): ProjectsServiceAuthenticator {
  return override ?? providers.identity.serviceAuthenticator
}

export function setServiceAuthenticatorForTests(
  value: ProjectsServiceAuthenticator | null
): void {
  override = value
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
  if (decision.ok) await agentSessionActivity(req, undefined, () => {})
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
      await agentSessionActivity(req, undefined, () => {})
      return decision
    }
    last = decision
  }
  return last
}
