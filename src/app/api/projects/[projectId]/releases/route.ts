import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { releaseStatusSchema } from '@876/projects/contracts'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

type Context = { params: Promise<{ projectId: string }> }

export async function GET(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId } = await params
  const url = new URL(request.url)
  const parsedStatus = releaseStatusSchema.safeParse(
    url.searchParams.get('status') ?? undefined
  )
  const unit = url.searchParams.get('unit')?.trim() || undefined
  const limit = Number(url.searchParams.get('limit') ?? '')
  const result = await projects.releases.list(auth.orgId, projectId, {
    status: parsedStatus.success ? parsedStatus.data : undefined,
    unit,
    limit:
      Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : undefined,
    startingAfter: url.searchParams.get('starting_after') ?? undefined,
  })
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
