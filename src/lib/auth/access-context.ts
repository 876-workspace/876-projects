import 'server-only'

import {
  can,
  hasFeature,
  hasModule,
  type AccessContext,
} from '@876/projects/shared/core/access/index'
import { cache } from 'react'

import { getAccount } from '@/lib/clients/account'
import { resolvePlatformAppId } from '@/lib/clients/platform-app'
import { projects } from '@/lib/clients/projects'
import { resolveEnabledFeatures } from '@/lib/features'
import { timed } from '@/lib/performance/server-timing'
import { resolveProjectsModules } from '@876/projects/settings-catalog'

import type { ProjectsAccessContextResult } from '@/types/access'

/**
 * Resolves one app-access answer per request. Primitive arguments are
 * intentional: React.cache uses Object.is, so an inline options object misses.
 */
export const resolveAccessContext = cache(async function resolveAccessContext(
  userId: string,
  organizationId: string
): Promise<ProjectsAccessContextResult> {
  // The platform app id is generated per environment, so it is resolved from
  // the organization's entitlement rather than hard-coded. A wrong id 404s,
  // which reads as an outage and hides real access.
  const appId = await timed('subscription', () =>
    resolvePlatformAppId(organizationId)
  )
  if (!appId) return { status: 'unavailable', code: 'platform/app-unresolved' }

  const account = await getAccount()
  const membership = await timed('app-membership', () =>
    account.appMemberships.me.retrieve({ organizationId, appId })
  )

  if (membership.error || !membership.data)
    return {
      status: 'unavailable',
      code: membership.error?.code ?? 'platform/unavailable',
    }

  const active =
    membership.data.status === 'active' &&
    membership.data.assigned &&
    membership.data.entitled &&
    membership.data.revoked_at === null

  // A rollout outage disables flagged surfaces without changing entitlement
  // or permissions. Organization-state outages remain unavailable, not denial.
  let [states, features] = active
    ? await Promise.all([
        timed('modules', () => projects.modules.list(organizationId)),
        timed('features', () => resolveEnabledFeatures(userId, organizationId)),
      ])
    : [null, []]

  // A Cloud organization provisioned directly in Core (signup, Enterprise, or
  // Console) holds an active entitlement before its Projects tenant row exists.
  // Self-heal once Core has confirmed active access so first entry creates the
  // tenant, Triage project, and default work-structure preset.
  if (active && states?.error?.code === 'projects/tenant-not-found') {
    const ensured = await timed('modules', () =>
      projects.tenants.ensure(organizationId, { onboarding: true })
    )
    if (ensured.error)
      return { status: 'unavailable', code: ensured.error.code }
    states = await timed('modules', () => projects.modules.list(organizationId))
  }

  if (states?.error) return { status: 'unavailable', code: states.error.code }

  return {
    status: 'ok',
    context: {
      subject: { userId },
      modules: active
        ? resolveProjectsModules(
            membership.data.entitled_modules ?? [],
            states?.data?.data ?? []
          )
        : [],
      permissions: active ? membership.data.effective_permissions : [],
      features,
      // TODO(posthog-experiments): populate variant assignments per §3.7 of
      // the Console access-control standard. Experiments remain presentation-only.
      experiments: {},
    },
  }
})

export function canAccess(context: AccessContext, permission: string): boolean {
  return can(context, permission)
}

export function canAccessModule(
  context: AccessContext,
  module: string
): boolean {
  return hasModule(context, module)
}

export function hasAccessFeature(
  context: AccessContext,
  feature: string
): boolean {
  return hasFeature(context, feature)
}
