import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { releaseStatusSchema } from '@876/projects/contracts'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const updateReleaseBodySchema = z
  .strictObject({
    expectedRevision: z.number().int().min(1),
    status: releaseStatusSchema.optional(),
    version: z.string().trim().min(1).max(64).optional(),
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(10000).nullable().optional(),
    startDate: z.number().int().nullable().optional(),
    releaseDate: z.number().int().nullable().optional(),
    commitSha: z.string().trim().min(1).max(64).nullable().optional(),
    tag: z.string().trim().min(1).max(120).nullable().optional(),
    buildNumber: z.number().int().min(1).nullable().optional(),
    notes: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .refine(
    (data) => Object.keys(data).some((key) => key !== 'expectedRevision'),
    {
      message: 'Provide at least one release field to update.',
    }
  )

const deleteReleaseBodySchema = z.strictObject({
  expectedRevision: z.number().int().min(1),
})

type Context = { params: Promise<{ projectId: string; releaseId: string }> }

export async function GET(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { projectId, releaseId } = await params
  const detail = new URL(request.url).searchParams.get('detail') === '1'
  const result = detail
    ? await projects.releases.retrieve(auth.orgId, projectId, releaseId)
    : await projects.releases.page(auth.orgId, projectId, releaseId)
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function PATCH(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'releases.manage',
  })
  if (auth.response) return auth.response
  const { projectId, releaseId } = await params
  const input = updateReleaseBodySchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!input.success)
    return apiJson(
      { error: 'Provide a valid revision and at least one release field.' },
      { status: 422 }
    )
  const result = await projects.releases.update(
    auth.orgId,
    projectId,
    releaseId,
    input.data
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function DELETE(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'releases.manage',
  })
  if (auth.response) return auth.response
  const { projectId, releaseId } = await params
  const url = new URL(request.url)
  const body = await request.json().catch(() => null)
  const parsedBody = deleteReleaseBodySchema.safeParse(body)
  const queryRevision = Number(url.searchParams.get('expectedRevision') ?? '')
  const expectedRevision = parsedBody.success
    ? parsedBody.data.expectedRevision
    : Number.isInteger(queryRevision) && queryRevision >= 1
      ? queryRevision
      : null
  if (expectedRevision === null)
    return apiJson(
      { error: 'expectedRevision is required to delete a release.' },
      { status: 422 }
    )
  const result = await projects.releases.remove(
    auth.orgId,
    projectId,
    releaseId,
    expectedRevision
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
