import 'server-only'
import { z } from 'zod'
import {
  PROJECT_UPDATE_DIGEST_KEY,
  statusUpdateFeedChangeSchema,
} from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

function failure(error: { message: string; code: string } | null | undefined) {
  return apiJson(
    { error: error?.message ?? 'Project updates could not be changed.' },
    { status: projectsErrorStatus(error?.code ?? '') }
  )
}

export async function PUT(request: Request) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const input = statusUpdateFeedChangeSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!input.success)
    return apiJson(
      { error: 'Choose a valid Project or Initiative.' },
      { status: 422 }
    )
  const result = await projects.statusUpdates.setFeedFollowing(
    auth.orgId,
    input.data
  )
  return result.data ? apiJson({ data: result.data }) : failure(result.error)
}

export async function PATCH(request: Request) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const input = z
    .strictObject({
      enabled: z.boolean(),
      revision: z.number().int().nonnegative(),
      organizationId: z.string().trim().min(1).max(200),
    })
    .safeParse(await request.json().catch(() => null))
  if (!input.success)
    return apiJson(
      { error: 'Choose a valid digest preference.' },
      { status: 422 }
    )
  if (input.data.organizationId !== auth.orgId)
    return apiJson({ error: 'The active workspace changed.' }, { status: 409 })
  const result = await projects.preferences.set(
    auth.orgId,
    PROJECT_UPDATE_DIGEST_KEY,
    {
      scopeType: 'user',
      scopeId: auth.userId,
      value: input.data.enabled,
      expectedRevision: input.data.revision,
    },
    { actorUserId: auth.userId }
  )
  return result.data
    ? apiJson({
        data: { enabled: input.data.enabled, revision: result.data.revision },
      })
    : failure(result.error)
}
