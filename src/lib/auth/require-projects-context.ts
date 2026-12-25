import 'server-only'

import { redirect } from 'next/navigation'

import type { ProjectsContext } from '@/types/auth'

import {
  canAccess,
  canAccessModule,
  hasAccessFeature,
  resolveAccessContext,
} from './access-context.js'
import { getProjectsContextResult } from './context.js'
import { signInPath } from './reauth.js'

/**
 * Refuses an organization whose subscription does not admit it. The signed-in
 * frame and every page guard apply this, because a page renders beside its
 * layout.
 */
export function requireSubscription({
  accessStatus,
  role,
}: Pick<ProjectsContext, 'accessStatus' | 'role'>) {
  if (accessStatus === 'blocked') redirect('/no-access')
  if (accessStatus !== 'active' && accessStatus !== 'trialing') {
    if (role === 'super-admin' || role === 'admin') redirect('/onboarding')
    redirect('/no-access')
  }
}

export async function requireProjectsContext() {
  const result = await getProjectsContextResult()
  if (result.status === 'signed-out') redirect(signInPath(result.rejected))
  if (result.status === 'no-organization') redirect('/onboarding')
  if (result.status !== 'ok') redirect('/unavailable')
  requireSubscription(result.context)

  return result.context
}

/** Requires an in-app permission after the organization context is established. */
export async function requireAppPermission(permission: string) {
  const context = await requireProjectsContext()
  const result = await resolveAccessContext(context.userId, context.orgId)

  if (result.status === 'unavailable') redirect('/unavailable')
  if (!canAccess(result.context, permission)) redirect('/no-access')

  return result.context
}

/**
 * Requires an organization module entitlement and the acting user's app
 * permission. Use this for routes belonging to a commercially gated module.
 * Cross-module aggregation surfaces pass anyPermission instead of a single
 * permission; the module stays optional there so no single capability gates
 * shared personal work. A composed report may list several modules; every
 * listed module is required.
 */
export async function requireAppAccess(requirement: {
  module?: string | readonly string[]
  permission?: string
  anyPermission?: readonly string[]
  feature?: string
}) {
  const context = await requireProjectsContext()
  const result = await resolveAccessContext(context.userId, context.orgId)

  if (result.status === 'unavailable') redirect('/unavailable')
  if (requirement.module) {
    const modules = [requirement.module].flat()
    if (!modules.every((module) => canAccessModule(result.context, module)))
      redirect('/no-access')
  }
  if (
    requirement.permission &&
    !canAccess(result.context, requirement.permission)
  )
    redirect('/no-access')
  if (
    requirement.anyPermission !== undefined &&
    !requirement.anyPermission.some((permission) =>
      canAccess(result.context, permission)
    )
  )
    redirect('/no-access')
  if (
    requirement.feature &&
    !hasAccessFeature(result.context, requirement.feature)
  )
    redirect('/no-access')

  return result.context
}
