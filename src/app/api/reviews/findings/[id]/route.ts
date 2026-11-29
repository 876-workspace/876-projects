import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { updateFindingSchema } from '@876/projects/reviews'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

type Context = { params: Promise<{ id: string }> }

/** Reads one finding; the Projects API decides whether the caller may see it. */
export async function GET(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { id } = await params
  const result = await projects.reviews.findings.retrieve(
    auth.orgId,
    decodeURIComponent(id)
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

/** Moves a finding between statuses; the Projects API enforces write access. */
export async function PATCH(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    payload = undefined
  }
  const parsed = updateFindingSchema.safeParse(payload)
  if (!parsed.success)
    return apiJson(
      { error: 'The finding update is not valid.' },
      { status: 400 }
    )
  const { id } = await params
  const result = await projects.reviews.findings.update(
    auth.orgId,
    decodeURIComponent(id),
    parsed.data
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
  })
}
