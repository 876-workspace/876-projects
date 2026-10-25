import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ captureId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const parsed = z
    .strictObject({ projectId: z.string().min(1) })
    .safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson({ error: 'Choose a Project.' }, { status: 422 })
  const { captureId } = await params
  const result = await projects.captures.developIntoPlan(
    auth.orgId,
    captureId,
    { ...parsed.data, authorUserId: auth.userId }
  )
  return apiJson(result, { status: result.error ? 400 : 201 })
}
