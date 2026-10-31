import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

type Context = { params: Promise<{ projectId: string; updateId: string }> }

export async function POST(_request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId, updateId } = await params
  const result = await projects.statusUpdates.publish(
    auth.orgId,
    projectId,
    updateId
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
