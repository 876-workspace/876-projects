import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

const updateModuleStateSchema = z.strictObject({ isEnabled: z.boolean() })

export async function PATCH(request: NextRequest) {
  const auth: ApiContext = await requireApiAccess({
    module: 'projects',
    permission: 'delivery.manage',
  })
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = updateModuleStateSchema.safeParse(body)
  if (!parsed.success)
    return apiJson(
      { error: 'Choose whether Delivery is enabled.' },
      { status: 422 }
    )

  const result = await projects.delivery.moduleState.update(
    auth.orgId,
    parsed.data.isEnabled
  )
  if (result.error)
    return apiJson({ error: result.error.message }, { status: 400 })

  return apiJson({ data: result.data })
}
