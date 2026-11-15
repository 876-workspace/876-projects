import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const environmentSchema = z.enum(['preview', 'staging', 'production'])
const editionSchema = z.enum(['community', 'cloud', 'none'])

export async function GET(request: Request) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const url = new URL(request.url)
  const environment = environmentSchema.safeParse(
    url.searchParams.get('environment') ?? undefined
  )
  const edition = editionSchema.safeParse(
    url.searchParams.get('edition') ?? undefined
  )
  const result = await projects.deployments.current(auth.orgId, {
    environment: environment.success ? environment.data : undefined,
    edition: edition.success ? edition.data : undefined,
  })
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
