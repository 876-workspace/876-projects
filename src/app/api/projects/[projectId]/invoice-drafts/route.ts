import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'

import { requireApiAccess } from '@/lib/auth/api-permission'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

type Context = { params: Promise<{ projectId: string }> }

/**
 * Gone: invoice drafts are created in Billing (Invoice/Books) now. Projects
 * keeps hour budgets only; the finance overview links to the linked Billing
 * project. This route stays so old callers get a clear 410, not a 404.
 */
export async function POST(_request: Request, { params }: Context) {
  const auth: ApiContext = await requireApiAccess({
    module: 'project-finance',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const { projectId } = await params
  void projectId
  return apiJson(
    {
      error:
        'Invoice drafts moved to Billing. Create the invoice from the project finance page, which links to Invoice and Books.',
    },
    { status: 410 }
  )
}
