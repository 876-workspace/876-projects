import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

import { PROGRESS_DIMENSIONS } from '@876/projects/project-progress'

type Context = { params: Promise<{ projectId: string; dimension: string }> }

/** `history` returns the Work graph series; a dimension returns its drilldown. */
export async function GET(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, dimension } = await params
  const url = new URL(request.url)
  if (dimension === 'history') {
    const days = Number(url.searchParams.get('days') ?? '')
    const result = await projects.projects.progress.history(
      auth.orgId,
      projectId,
      {
        days:
          Number.isInteger(days) && days > 0 ? Math.min(days, 365) : undefined,
      }
    )
    if (result.error) return projectsFailure(result.error)
    return apiJson({ data: result.data })
  }
  const known = PROGRESS_DIMENSIONS.find((item) => item === dimension)
  if (!known)
    return apiJson({ error: 'Choose a progress dimension.' }, { status: 404 })
  const limit = Number(url.searchParams.get('limit') ?? '')
  const result = await projects.projects.progress.drilldown(
    auth.orgId,
    projectId,
    known,
    {
      bucket: url.searchParams.get('bucket') ?? undefined,
      limit:
        Number.isInteger(limit) && limit > 0 ? Math.min(limit, 200) : undefined,
    }
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
