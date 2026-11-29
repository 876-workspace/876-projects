import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const createSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('external-link'),
    url: z.url().max(2000),
    title: z.string().trim().min(1).max(200).optional(),
  }),
  z.strictObject({
    kind: z.literal('internal'),
    targetType: z.enum(['issue', 'goal', 'project', 'plan', 'software-entity']),
    targetId: z.string().min(1),
    title: z.string().trim().min(1).max(200).optional(),
  }),
])
type Context = { params: Promise<{ projectId: string }> }

export async function GET(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId } = await params
  const result = await projects.resourcePins.list(auth.orgId, projectId)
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
      { error: 'Enter a valid link or choose a record to pin.' },
      { status: 422 }
    )
  const result = await projects.resourcePins.create(auth.orgId, projectId, {
    ...input.data,
    authorUserId: auth.userId,
  })
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}
