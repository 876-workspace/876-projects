import 'server-only'

import { issueDraftFieldsSchema } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function POST(request: Request) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.create',
  })
  if (auth.response) return auth.response
  const fields = issueDraftFieldsSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!fields.success)
    return apiJson({ error: 'Enter valid draft details.' }, { status: 422 })
  const result = await projects.issues.createDraft(auth.orgId, fields.data)
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'The draft could not be saved.' },
      { status: projectsErrorStatus(result.error?.code ?? '') }
    )
  return apiJson({ data: result.data }, { status: 201 })
}
