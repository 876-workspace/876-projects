import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { SoftwareEntityInput } from '@876/projects/types/software'

type Context = { params: Promise<{ projectId: string }> }

export async function GET(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId } = await params
  const result = await projects.software.list(auth.orgId, projectId, { limit: 100 })
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function POST(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId } = await params
  const body = (await request.json().catch(() => null)) as SoftwareEntityInput | null
  if (!body || !body.key || !body.name || !body.kind) {
    return apiJson({ error: 'key, name, and kind are required' }, { status: 422 })
  }
  const result = await projects.software.upsert(auth.orgId, projectId, body)
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}
