import 'server-only'

import type { AccessContext } from '@876/projects/shared/core/access/index'
import { projectsReportRegistry } from '@876/projects/reports'

import { canAccess } from '@/lib/auth/access-context'
import { projects } from '@/lib/clients/projects'
import { readReportViews, type ReportViews } from './model'

/**
 * The service call uses the app's credential, so it must be told who is acting
 * and which of the permissions report views depend on they hold.
 */
export function reportActor(access: AccessContext, userId: string) {
  const relevant = new Set([
    'projects.view',
    'projects.edit',
    ...projectsReportRegistry.list().map((definition) => definition.permission),
  ])
  return {
    actorUserId: userId,
    actorPermissions: [...relevant].filter((permission) =>
      canAccess(access, permission)
    ),
  }
}

export async function loadReportViews(
  orgId: string,
  userId: string,
  access: AccessContext
): Promise<{ data: ReportViews; error: null } | { data: null; error: string }> {
  const result = await projects.savedViews.list(orgId, {
    subjectType: 'report',
    ...reportActor(access, userId),
  })
  if (result.error) return { data: null, error: result.error.message }
  return { data: readReportViews(result.data.data, userId), error: null }
}
