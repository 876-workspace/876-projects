import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { githubRepositoryRegistrationInputSchema } from '@876/projects/external-work-items'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
export async function POST(request: Request) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const input = githubRepositoryRegistrationInputSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!input.success)
    return apiJson(
      { error: 'Provide a repository name and default branch.' },
      { status: 422 }
    )
  const result = await projects.delivery.repositories.create(auth.orgId, {
    ...input.data,
    providerKey: 'github',
  })
  return apiJson(
    result,
    result.error
      ? { status: projectsErrorStatus(result.error.code) }
      : { status: 201 }
  )
}
