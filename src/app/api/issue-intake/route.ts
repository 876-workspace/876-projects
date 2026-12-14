import 'server-only'

import { createIssueIntakeFormSchema } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export async function POST(request: Request) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'settings.edit',
  })
  if (auth.response) return auth.response
  const parsed = createIssueIntakeFormSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      { error: 'Enter a valid form and questions.' },
      { status: 422 }
    )
  const result = await projects.issueIntake.create(auth.orgId, parsed.data)
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}
