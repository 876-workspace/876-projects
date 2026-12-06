import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function GET(request: Request) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.platform.manage',
  })
  if (auth.response) return auth.response

  const { searchParams } = new URL(request.url)
  const source = searchParams.get('source')?.trim() || undefined
  const rawLimit = searchParams.get('limit')
  const parsedLimit = rawLimit ? Number.parseInt(rawLimit, 10) : undefined
  const limit =
    parsedLimit !== undefined &&
    Number.isFinite(parsedLimit) &&
    parsedLimit >= 1
      ? Math.min(parsedLimit, 200)
      : undefined

  const result = await projects.aiCatalogAdmin.syncRuns({ source, limit })
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
