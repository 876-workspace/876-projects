import 'server-only'

import {
  can,
  hasFeature,
  hasModule,
  type AccessContext,
} from '@876/projects/shared/core/access/index'
import * as Sentry from '@sentry/nextjs'
import { cache } from 'react'

import { projects } from '@/lib/clients/projects'
import { timed } from '@/lib/performance/server-timing'
import { resolveProjectsModules } from '@876/projects/settings-catalog'

import type { ProjectsAccessContextResult } from '@/types/access'

import { getAccessStart } from './access-start.js'

/**
 * Resolves one app-access answer per request. Primitive arguments are
 * intentional: React.cache uses Object.is, so an inline options object misses.
 */
export const resolveAccessContext = cache(async function resolveAccessContext(
  userId: string,
  organizationId: string
): Promise<ProjectsAccessContextResult> {
  const start = await getAccessStart()
  if (start.error) return { status: 'unavailable', code: start.error.code }

  const { user, subscription, membership } = start.data
  // The answer describes one person in one organization; it is never used for
  // another.
  if (user.id !== userId || start.data.organizationId !== organizationId)
    return { status: 'unavailable', code: 'platform/unavailable' }
  // Without an entitlement there is no app membership to speak of. Reporting it
  // as unavailable keeps it apart from a denial.
  if (!subscription?.app_id)
    return { status: 'unavailable', code: 'platform/app-unresolved' }
  if (!membership)
    return { status: 'unavailable', code: 'platform/unavailable' }

  const active =
    membership.status === 'active' &&
    membership.assigned &&
    membership.entitled &&
    membership.revoked_at === null

  // A rollout outage disables flagged surfaces without changing entitlement
  // or permissions. Organization-state outages remain unavailable, not denial.
  if (active && start.data.featuresUnavailable)
    Sentry.captureMessage('Projects feature evaluation unavailable', {
      level: 'error',
    })

  let { modules: states, modulesErrorCode } = start.data

  // A Cloud organization provisioned directly in Core (signup, Enterprise, or
  // Console) holds an active entitlement before its Projects tenant row exists.
  // Self-heal once Core has confirmed active access so first entry creates the
  // tenant, Triage project, and default work-structure preset.
  if (active && modulesErrorCode === 'projects/tenant-not-found') {
    const ensured = await timed('modules', () =>
      projects.tenants.ensure(organizationId, { onboarding: true })
    )
    if (ensured.error)
      return { status: 'unavailable', code: ensured.error.code }
    const listed = await timed('modules', () =>
      projects.modules.list(organizationId)
    )
    states = listed.data?.data ?? null
    modulesErrorCode = listed.error?.code ?? null
  }

  if (active && (modulesErrorCode || !states))
    return {
      status: 'unavailable',
      code: modulesErrorCode ?? 'platform/unavailable',
    }

  return {
    status: 'ok',
    context: {
      subject: { userId },
      modules: active
        ? resolveProjectsModules(
            membership.entitled_modules ?? [],
            states ?? []
          )
        : [],
      permissions: active ? membership.effective_permissions : [],
      features: active ? start.data.features.map(({ slug }) => slug) : [],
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
