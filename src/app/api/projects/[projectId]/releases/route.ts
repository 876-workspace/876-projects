import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const createReleaseBodySchema = z.strictObject({
  name: z.string().trim().min(1).max(200),
  description: z.string().max(10000).nullable().optional(),
  status: z.enum(['planned', 'released', 'archived']).optional(),
  startDate: z.number().int().nullable().optional(),
  releaseDate: z.number().int().nullable().optional(),
  releasedAt: z.number().int().nullable().optional(),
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
  const statusParam = url.searchParams.get('status')
  const status =
    statusParam === 'planned' ||
    statusParam === 'released' ||
    statusParam === 'archived'
      ? statusParam
      : undefined
  const limit = Number(url.searchParams.get('limit') ?? '')
  const result = await projects.releases.list(auth.orgId, projectId, {
    status,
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
  const input = createReleaseBodySchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!input.success)
    return apiJson(
      { error: 'Enter a valid release name and details.' },
      { status: 422 }
    )
  const result = await projects.releases.create(
    auth.orgId,
    projectId,
    input.data
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}
