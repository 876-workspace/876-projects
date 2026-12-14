import 'server-only'

import { submitIssueIntakeFormSchema } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

type Context = { params: Promise<{ formId: string }> }

export async function POST(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.create',
  })
  if (auth.response) return auth.response
  const parsed = submitIssueIntakeFormSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson(
      { error: 'Enter a title and valid answers.' },
      { status: 422 }
    )
  const { formId } = await params
  const result = await projects.issueIntake.submit(
    auth.orgId,
    formId,
    parsed.data
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}

export async function PATCH(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'settings.edit',
  })
  if (auth.response) return auth.response
  const { formId } = await params
  const result = await projects.issueIntake.close(auth.orgId, formId)
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
