import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const prepareBodySchema = z.strictObject({
  pre: z.enum(['alpha', 'beta']).optional(),
  version: z.string().trim().min(1).max(64).optional(),
})

type Context = { params: Promise<{ projectId: string; unitId: string }> }

export async function POST(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'releases.manage',
  })
  if (auth.response) return auth.response
  const { projectId, unitId } = await params
  const rawBody = await request.json().catch(() => ({}))
  const parsed = prepareBodySchema.safeParse(rawBody ?? {})
  if (!parsed.success)
    return apiJson(
      { error: 'Enter valid release preparation options.' },
      { status: 422 }
    )

  const prepared = await projects.releases.prepare(
    auth.orgId,
    projectId,
    unitId,
    parsed.data.pre ? { pre: parsed.data.pre } : {}
  )
  if (prepared.error) return projectsFailure(prepared.error)

  const requestedVersion = parsed.data.version
  if (requestedVersion && requestedVersion !== prepared.data.version) {
    const updated = await projects.releases.update(
      auth.orgId,
      projectId,
      prepared.data.id,
      {
        expectedRevision: prepared.data.revision,
        version: requestedVersion,
      }
    )
    if (updated.error) {
      await projects.releases
        .remove(auth.orgId, projectId, prepared.data.id, prepared.data.revision)
        .catch(() => null)
      return projectsFailure(updated.error)
    }
    return apiJson({ data: updated.data }, { status: 201 })
  }

  return apiJson({ data: prepared.data }, { status: 201 })
}
