import 'server-only'

import { projectsReportRegistry } from '@876/projects/reports'
import { apiJson } from '@876/projects/shared/core/api'

import { resolveAccessContext } from '@/lib/auth/access-context'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { reportActor } from './load'

/** Authorizes a saved-report route; the report itself is checked per request. */
export async function requireReportActor() {
  const auth = await requireApiAccess({
    module: 'reports',
    anyPermission: [
      ...new Set(
        projectsReportRegistry.list().map((definition) => definition.permission)
      ),
    ],
  })
  if (auth.response) return { response: auth.response }
  const resolution = await resolveAccessContext(auth.userId, auth.orgId)
  if (resolution.status !== 'ok')
    return {
      response: apiJson(
        { error: 'Access could not be verified. Try again shortly.' },
        { status: 503 }
      ),
    }
  return {
    response: null,
    orgId: auth.orgId,
    userId: auth.userId,
    access: resolution.context,
    actor: reportActor(resolution.context, auth.userId),
  }
}
