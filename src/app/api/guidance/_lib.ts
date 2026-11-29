import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'

import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'

export const runtime = 'nodejs'

export async function authorizeGuidanceMutation(
  paramsPromise: Promise<{ guidanceId: string }>
) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'settings.edit',
  })
  if (auth.response) return { response: auth.response }

  const { guidanceId } = await paramsPromise
  const trimmedId = guidanceId.trim()
  if (!trimmedId) {
    return {
      response: apiJson({ error: 'Guidance ID is required.' }, { status: 422 }),
    }
  }

  return { response: null, orgId: auth.orgId, guidanceId: trimmedId }
}

export function respondGuidanceResult<T>(
  result:
    | { data: T; error: null }
    | { data: null; error: { code: string; message: string } },
  status = 200
) {
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status })
}
