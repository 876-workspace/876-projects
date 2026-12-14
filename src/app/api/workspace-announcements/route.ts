import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { createWorkspaceAnnouncementSchema } from '@876/projects/contracts'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const withdrawSchema = z.strictObject({ id: z.string().trim().min(1).max(160) })

export async function POST(request: Request) {
  const auth = await requireApiPermission('settings.edit')
  if (auth.response) return auth.response
  const input = createWorkspaceAnnouncementSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!input.success)
    return apiJson(
      { error: 'Enter a valid announcement and schedule.' },
      { status: 422 }
    )
  const result = await projects.workspaceAnnouncements.create(
    auth.orgId,
    input.data,
    { actorUserId: auth.userId }
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}

export async function PATCH(request: Request) {
  const auth = await requireApiPermission('settings.edit')
  if (auth.response) return auth.response
  const input = withdrawSchema.safeParse(await request.json().catch(() => null))
  if (!input.success)
    return apiJson(
      { error: 'Choose an announcement to withdraw.' },
      { status: 422 }
    )
  const result = await projects.workspaceAnnouncements.withdraw(
    auth.orgId,
    input.data.id
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
