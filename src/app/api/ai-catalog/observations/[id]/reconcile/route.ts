import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { aiObservationResolutionInputSchema } from '@876/projects/contracts'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.manage',
  })
  if (auth.response) return auth.response

  const parsed = aiObservationResolutionInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      {
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Choose a valid catalogue review action and model.',
        },
      },
      { status: 422 }
    )

  const { id } = await params
  const result = await projects.delivery.catalog.reconcileObservation(
    auth.orgId,
    id,
    parsed.data
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
