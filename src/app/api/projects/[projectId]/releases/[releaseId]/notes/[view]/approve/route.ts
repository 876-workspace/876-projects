import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { releaseNoteViewSchema } from '@876/projects/contracts'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const approveNotesBodySchema = z
  .strictObject({
    expectedRevision: z.number().int().min(1).optional(),
  })
  .optional()

type Context = {
  params: Promise<{ projectId: string; releaseId: string; view: string }>
}

export async function POST(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'releases.publish',
  })
  if (auth.response) return auth.response
  const { projectId, releaseId, view } = await params
  const parsedView = releaseNoteViewSchema.safeParse(view)
  if (!parsedView.success) {
    return apiJson({ error: 'Unknown note view.' }, { status: 422 })
  }
  const body = await request.json().catch(() => ({}))
  const parsedBody = approveNotesBodySchema.safeParse(body)
  if (!parsedBody.success) {
    return apiJson({ error: 'Invalid approval payload.' }, { status: 422 })
  }
  const result = await projects.releases.approveNotes(
    auth.orgId,
    projectId,
    releaseId,
    parsedView.data,
    parsedBody.data ?? {}
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
