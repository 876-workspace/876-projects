import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type {
  CreateSavedViewInput,
  ListSavedViewsQuery,
} from '@876/projects/contracts'

export async function GET(request: Request) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response

  const url = new URL(request.url)
  const subjectType = url.searchParams.get('subjectType') as
    | ListSavedViewsQuery['subjectType']
    | null
  const scopeType = url.searchParams.get('scopeType') as
    | ListSavedViewsQuery['scopeType']
    | null
  const scopeId = url.searchParams.get('scopeId')

  const query: ListSavedViewsQuery = {
    ...(subjectType ? { subjectType } : {}),
    ...(scopeType ? { scopeType } : {}),
    ...(scopeId ? { scopeId } : {}),
  }

  const result = await projects.savedViews.list(auth.orgId, query)
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function POST(request: Request) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response

  const body = (await request.json().catch(() => null)) as CreateSavedViewInput | null
  if (!body || !body.name || !body.subjectType || !body.scopeType) {
    return apiJson(
      { error: 'Name, subjectType and scopeType are required.' },
      { status: 422 }
    )
  }

  const result = await projects.savedViews.create(auth.orgId, body)
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}
