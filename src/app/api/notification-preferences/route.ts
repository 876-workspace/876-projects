import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { NOTIFICATION_KINDS } from '@876/projects'
import { z } from 'zod'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

const updateSchema = z.strictObject({
  kinds: z.partialRecord(z.enum(NOTIFICATION_KINDS), z.boolean()),
})

async function authorize(): Promise<ApiContext> {
  return requireApiAccess({ module: 'projects', permission: 'projects.view' })
}

export async function GET() {
  const auth = await authorize()
  if (auth.response) return auth.response

  const result = await projects.notifications.getPreferences(
    auth.orgId,
    auth.userId
  )
  if (result.error || !result.data)
    return apiJson(
      {
        error:
          result.error?.message ?? 'Notification preferences could not be loaded.',
      },
      { status: 400 }
    )
  return apiJson({ data: result.data })
}

export async function PUT(request: Request) {
  const parsed = updateSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson({ error: 'Enter valid preferences.' }, { status: 422 })

  const auth = await authorize()
  if (auth.response) return auth.response

  const result = await projects.notifications.updatePreferences(
    auth.orgId,
    auth.userId,
    parsed.data
  )
  if (result.error || !result.data)
    return apiJson(
      {
        error:
          result.error?.message ?? 'Notification preferences could not be saved.',
      },
      { status: 400 }
    )
  return apiJson({ data: result.data })
}
