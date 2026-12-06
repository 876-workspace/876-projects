import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { aiCatalogFamilyUpdateInputSchema } from '@876/projects/contracts'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ key: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.platform.manage',
  })
  if (auth.response) return auth.response

  const parsed = aiCatalogFamilyUpdateInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success) {
    return apiJson(
      {
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Provide a valid family name or parent.',
        },
      },
      { status: 422 }
    )
  }

  const { key } = await params
  const result = await projects.aiCatalogAdmin.updateFamily(key, parsed.data)
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
