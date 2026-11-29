import 'server-only'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

import { respondGuidanceResult } from './_lib'

export const runtime = 'nodejs'

/**
 * Lists guidance artifacts and revision metadata for the active organization.
 */
export async function GET() {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'settings.view',
  })
  if (auth.response) return auth.response

  const result = await projects.guidanceAdmin.list(auth.orgId)
  return respondGuidanceResult(result)
}
