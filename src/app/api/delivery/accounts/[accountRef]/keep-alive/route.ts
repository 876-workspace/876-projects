import 'server-only'

import {
  DEFAULT_KEEP_ALIVE_SETTINGS,
  keepAliveSettingsSchema,
} from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'

import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { AGENTS_FLAG } from '@/lib/features'

export const runtime = 'nodejs'

type Context = { params: Promise<{ accountRef: string }> }

export async function GET(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
    feature: AGENTS_FLAG,
  })
  if (auth.response) return auth.response
  const { accountRef } = await params
  const result = await projects.delivery.accounts.retrieve(
    auth.orgId,
    accountRef
  )
  return apiJson(
    result.error
      ? { data: null, error: result.error }
      : {
          data: {
            keepAlive: result.data.keepAlive ?? DEFAULT_KEEP_ALIVE_SETTINGS,
          },
          error: null,
        },
    {
      status: result.error ? projectsErrorStatus(result.error.code) : 200,
      headers: { 'Cache-Control': 'private, no-store' },
    }
  )
}

export async function PUT(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.manage',
    feature: AGENTS_FLAG,
  })
  if (auth.response) return auth.response
  const parsed = keepAliveSettingsSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      {
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Enter a valid keep-alive setting.',
        },
      },
      { status: 422 }
    )
  const { accountRef } = await params
  const result = await projects.delivery.accounts.updateKeepAlive(
    auth.orgId,
    accountRef,
    parsed.data
  )
  return apiJson(result, {
    status: result.error ? projectsErrorStatus(result.error.code) : 200,
  })
}
