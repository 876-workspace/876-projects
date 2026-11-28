import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  const auth = await requireApiAccess({
    module: 'documentation',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response

  const { searchParams } = new URL(request.url)
  const project = searchParams.get('project')?.trim() || undefined
  const sharedParam = searchParams.get('shared')
  const shared =
    sharedParam === 'true' ? true : sharedParam === 'false' ? false : undefined
  const q = searchParams.get('q')?.trim() || undefined
  const after = searchParams.get('after')?.trim() || undefined
  const limitRaw = searchParams.get('limit')
  const limit = limitRaw ? Number.parseInt(limitRaw, 10) : 50

  const result = await projects.knowledge.glossaryTerms.list(auth.orgId, {
    ...(project ? { project } : {}),
    ...(shared !== undefined ? { shared } : {}),
    ...(q ? { q } : {}),
    ...(after ? { after } : {}),
    ...(Number.isFinite(limit) && limit > 0 ? { limit: Math.min(limit, 50) } : {}),
  })

  if (result.error) {
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  }

  return apiJson({ data: result.data, error: null })
}
