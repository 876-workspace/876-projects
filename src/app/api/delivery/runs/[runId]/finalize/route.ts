import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import {
  finalTaskResolutionSchema,
  finalizationWaiverSchema,
  runResultSchema,
} from '@876/projects/contracts'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'
const inputSchema = z.strictObject({
  result: runResultSchema,
  completionSummary: z.string().trim().min(1).max(5000),
  taskResolutions: z.array(finalTaskResolutionSchema).max(100).optional(),
  waivers: z.array(finalizationWaiverSchema).max(100).optional(),
})

export async function POST(
  request: Request,
  { params }: { params: Promise<{ runId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'issues.edit',
  })
  if (auth.response) return auth.response
  const parsed = inputSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson(
      { error: 'Enter a result and completion summary.' },
      { status: 422 }
    )
  const { runId } = await params
  const result = await projects.delivery.runs.operatorFinalize(
    auth.orgId,
    runId,
    {
      ...parsed.data,
      actorUserId: auth.userId,
    }
  )
  if (result.error)
    return apiJson(
      {
        data: null,
        error: {
          ...result.error,
          message: [
            result.error.description ?? result.error.message,
            ...(result.error.blockers ?? []).map(
              (blocker) => blocker.resolve ?? blocker.kind
            ),
          ].join(' '),
        },
      },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson(result)
}
