import 'server-only'

import { recordExternalExecutionSchema } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ runId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.manage',
  })
  if (auth.response) return auth.response
  const parsed = recordExternalExecutionSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      {
        error:
          parsed.error.issues[0]?.message ??
          'Enter valid outside work details.',
      },
      { status: 422 }
    )
  const { runId } = await params
  const result = await projects.delivery.executions.recordExternal(
    auth.orgId,
    runId,
    parsed.data
  )
  if (result.error || !result.data)
    return apiJson(
      {
        error:
          result.error?.message ?? 'The outside work could not be recorded.',
      },
      {
        status:
          result.error?.code === 'projects/execution-source-conflict'
            ? 409
            : 400,
      }
    )
  return apiJson({ data: result.data }, { status: 201 })
}
