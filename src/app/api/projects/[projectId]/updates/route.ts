import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const content = {
  body: z.string().max(50000).optional(),
  contentFormat: z.enum(['markdown', 'richdoc']).optional(),
  content: z.unknown().optional(),
}
const createSchema = z.strictObject({
  health: z.enum(['on-track', 'at-risk', 'off-track']),
  requestId: z.string().min(1).max(200).optional(),
  ...content,
})

type Context = { params: Promise<{ projectId: string }> }

export async function GET(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId } = await params
  const url = new URL(request.url)
  const limit = Number(url.searchParams.get('limit') ?? '')
  const result = await projects.statusUpdates.list(auth.orgId, projectId, {
    drafts: url.searchParams.get('drafts') === 'true',
    limit:
      Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : undefined,
    startingAfter: url.searchParams.get('starting_after') ?? undefined,
  })
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function POST(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId } = await params
  const input = createSchema.safeParse(await request.json().catch(() => null))
  if (!input.success)
    return apiJson(
      { error: 'Choose a health and write the update.' },
      { status: 422 }
    )
  const result = await projects.statusUpdates.create(auth.orgId, projectId, {
    ...input.data,
    authorUserId: auth.userId,
  })
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}
