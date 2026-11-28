import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { createBillingSessionClient } from '@/lib/clients/billing'
import { projects } from '@/lib/clients/projects'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

type Context = { params: Promise<{ projectId: string }> }

const periodSchema = z
  .strictObject({
    from: z.number().int().nonnegative(),
    to: z.number().int().nonnegative(),
  })
  .refine(({ from, to }) => to >= from)

export async function POST(request: Request, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'project-finance',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const { data: capabilities } = await createBillingSessionClient(
    auth.orgId
  ).capabilities()
  if (!capabilities)
    return apiJson(
      { error: 'Billing capabilities are unavailable.' },
      { status: 503 }
    )
  if (!capabilities.projectInvoiceDrafts)
    return apiJson(
      {
        error: capabilities.externalBilling
          ? 'Invoice drafts moved to Billing. Open Billing from the project finance page.'
          : 'Invoice drafts are unavailable for this installation.',
      },
      { status: 410 }
    )

  const parsed = periodSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson({ error: 'Enter a valid invoice period.' }, { status: 422 })
  const { projectId } = await params
  const result = await projects.projectBilling.createInvoiceDraft(
    auth.orgId,
    decodeURIComponent(projectId),
    parsed.data
  )
  if (result.error)
    return apiJson(
      { error: result.error.message },
      {
        status: result.error.code === 'projects/project-not-found' ? 404 : 400,
      }
    )
  return apiJson({ data: result.data }, { status: 201 })
}
