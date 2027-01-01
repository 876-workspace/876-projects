import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { recordDeliveryApprovalInputSchema } from '@876/projects'
import { z } from 'zod'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

const recordSchema = z.strictObject({
  target: z.union([
    z.strictObject({ planId: z.string().trim().min(1) }),
    z.strictObject({ goalId: z.string().trim().min(1) }),
  ]),
  approval: recordDeliveryApprovalInputSchema,
})

const withdrawSchema = z.strictObject({
  approvalId: z.string().trim().min(1),
})

function requirePersonWhoMayEdit() {
  return requireApiAccess({ module: 'delivery', permission: 'projects.edit' })
}

/** A signed-in person approves a Plan or a Goal. The API takes who from the session. */
export async function POST(request: Request) {
  const auth = await requirePersonWhoMayEdit()
  if (auth.response) return auth.response
  const parsed = recordSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson(
      {
        error:
          'Choose what to approve, with a note of 500 characters or fewer.',
      },
      { status: 422 }
    )
  const result = await projects.delivery.approvals.record(
    auth.orgId,
    parsed.data.target,
    parsed.data.approval
  )
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson(result)
}

/** Withdraws an approval. Accepted Decisions stay accepted. */
export async function DELETE(request: Request) {
  const auth = await requirePersonWhoMayEdit()
  if (auth.response) return auth.response
  const parsed = withdrawSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson({ error: 'Name the approval.' }, { status: 422 })
  const result = await projects.delivery.approvals.withdraw(
    auth.orgId,
    parsed.data.approvalId
  )
  if (result.error)
    return apiJson(
      { data: null, error: result.error },
      { status: projectsErrorStatus(result.error.code) }
    )
  return apiJson(result)
}
