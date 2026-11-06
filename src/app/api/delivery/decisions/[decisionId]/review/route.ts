import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'
const inputSchema = z.strictObject({
  status: z.enum(['accepted', 'rejected']),
  note: z.string().trim().max(500).optional(),
})

/** A person accepts or rejects a proposed Decision. No Execution is named. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ decisionId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'issues.edit',
  })
  if (auth.response) return auth.response
  const parsed = inputSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson(
      {
        error:
          'Choose accept or reject, with a note of 500 characters or fewer.',
      },
      { status: 422 }
    )
  const { decisionId } = await params
  const result = await projects.delivery.decisions.update(
    auth.orgId,
    decisionId,
    {
      status: parsed.data.status,
      ...(parsed.data.note ? { reviewNote: parsed.data.note } : {}),
    }
  )
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson(result)
}
