import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { z } from 'zod'

const userLinkInputSchema = z.strictObject({
  userId: z.string().min(1),
  githubUserId: z.string().regex(/^[1-9][0-9]{0,18}$/),
  githubLogin: z
    .string()
    .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})(?:\[bot\])?$/),
})

export async function GET() {
  const auth = await requireApiAccess({
    module: 'integrations',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const result = await projects.code.listUserLinks(auth.orgId)
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson({ data: result.data })
}

export async function POST(request: Request) {
  const auth = await requireApiAccess({
    module: 'integrations',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const parsed = userLinkInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      {
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Provide userId, githubUserId and githubLogin.',
        },
      },
      { status: 400 }
    )
  const result = await projects.code.createUserLink(auth.orgId, {
    ...parsed.data,
    actorUserId: auth.userId,
  })
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson({ data: result.data }, { status: 201 })
}
