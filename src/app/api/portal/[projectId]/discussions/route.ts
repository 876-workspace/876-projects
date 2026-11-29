import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { resolvePortalApiAccess } from '@/lib/portal-access'
import { getPortalClient } from '@/lib/clients/portal'

export const runtime = 'nodejs'
const querySchema = z.object({
  startingAfter: z.string().trim().min(1).optional(),
})
export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> }
) {
  const { projectId } = await params
  const gate = await resolvePortalApiAccess(projectId)
  if (gate.response) return gate.response
  const query = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams)
  )
  if (!query.success)
    return apiJson({ error: 'Enter a valid cursor.' }, { status: 422 })
  const result = await getPortalClient(gate.access.userId).listDiscussions(
    gate.access.orgId,
    projectId,
    { limit: 25, ...query.data }
  )
  if (result.error || !result.data)
    return apiJson(
      { error: 'Posts could not be loaded.' },
      { status: result.error?.code === 'projects/portal-forbidden' ? 403 : 404 }
    )
  return apiJson({ data: result.data })
}
