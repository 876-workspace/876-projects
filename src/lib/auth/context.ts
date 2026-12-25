import 'server-only'

import type { PlatformRoutingMembership } from '@876/projects/shared/core/platform/types'
import * as Sentry from '@sentry/nextjs'
import { cache } from 'react'

import { isLocalIdentity } from '@/lib/configuration'
import { timed } from '@/lib/performance/server-timing'
import type {
  AccessStatus,
  ProjectsContext,
  CrmContextResult,
} from '@/types/auth'

import { getAccessStart } from './access-start.js'
import { shouldReauthenticate } from './reauth.js'
import { normalizeOrgRole } from './roles.js'
import { getAuthSession, isSignedSession } from './session.js'

function toAccessStatus(status: string | null | undefined): AccessStatus {
  if (status === 'active' || status === 'trialing') return status
  return status ? 'blocked' : 'none'
}

function isUsable(membership: PlatformRoutingMembership): boolean {
  return (
    membership.status === 'active' &&
    membership.organization.status === 'active'
  )
}

export const getProjectsContextResult = cache(
  async function getProjectsContextResult(): Promise<CrmContextResult> {
    const session = await timed('session', () => getAuthSession())
    if (!isSignedSession(session)) return { status: 'signed-out' }

    const start = await getAccessStart()
    if (start.error) {
      const { code } = start.error
      if (code === 'user/not-found') return { status: 'signed-out' }
      // An ended session, or an account Core no longer lets use one.
      if (shouldReauthenticate(code, session.accessToken))
        return { status: 'signed-out', rejected: true }
      Sentry.captureMessage('Projects context: access start failed', {
        level: 'error',
        tags: { category: 'platform-client', stage: 'crm-context' },
        extra: { errorCode: code, userId: session.user.id },
      })
      return { status: 'unavailable' }
    }

    const { user, organizationId, subscription } = start.data
    // Account state is checked before the organization, as it always was.
    if (user.status !== null && user.status !== 'active')
      return { status: 'signed-out' }

    const memberships = start.data.memberships.filter(isUsable)
    // The identity provider chose the organization the answer describes: the
    // one last chosen, else the session's own, else the first usable one.
    const selected = memberships.find(
      (membership) => membership.organization.id === organizationId
    )
    if (!selected) return { status: 'no-organization' }

    const context: ProjectsContext = {
      userId: session.user.id,
      orgId: selected.organization.id,
      orgName: selected.organization.name ?? 'Organization',
      orgSlug: selected.organization.slug,
      role: normalizeOrgRole(selected.role),
      organizations: memberships.map((membership) => ({
        id: membership.organization.id,
        name: membership.organization.name ?? 'Organization',
        slug: membership.organization.slug,
        role: normalizeOrgRole(membership.role),
      })),
      // A local directory has no subscription states of its own.
      accessStatus: isLocalIdentity()
        ? 'active'
        : toAccessStatus(subscription?.status),
    }

    return { status: 'ok', context }
  }
)

export async function getCrmContext(): Promise<ProjectsContext | null> {
  const result = await getProjectsContextResult()
  return result.status === 'ok' ? result.context : null
}
