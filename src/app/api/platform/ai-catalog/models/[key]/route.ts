import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { aiCatalogModelUpdateInputSchema } from '@876/projects/contracts'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.platform.manage',
  })
  if (auth.response) return auth.response

  const { key } = await params
  const result = await projects.delivery.catalog.model(auth.orgId, key)
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ key: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.platform.manage',
  })
  if (auth.response) return auth.response

  const parsed = aiCatalogModelUpdateInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success) {
    return apiJson(
      {
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Provide valid model fields to update.',
        },
      },
      { status: 422 }
    )
  }

  const { key } = await params
  const result = await projects.aiCatalogAdmin.updateModel(key, parsed.data)
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
