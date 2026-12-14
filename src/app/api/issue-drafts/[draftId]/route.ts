import 'server-only'

import { issueDraftFieldsSchema } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

type Context = { params: Promise<{ draftId: string }> }

const patch = z.strictObject({
  revision: z.number().int().positive(),
  fields: issueDraftFieldsSchema,
})

export async function PATCH(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.create',
  })
  if (auth.response) return auth.response
  const id = z.uuid().safeParse((await params).draftId)
  const input = patch.safeParse(await request.json().catch(() => null))
  if (!id.success || !input.success)
    return apiJson({ error: 'Enter valid draft details.' }, { status: 422 })
  const result = await projects.issues.updateDraft(
    auth.orgId,
    id.data,
    input.data.revision,
    input.data.fields
  )
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'The draft could not be saved.' },
      { status: projectsErrorStatus(result.error?.code ?? '') }
    )
  return apiJson({ data: result.data })
}

export async function DELETE(request: Request, { params }: Context) {
  const auth = await requireApiAccess({
    module: 'issues',
    permission: 'issues.create',
  })
  if (auth.response) return auth.response
  const id = z.uuid().safeParse((await params).draftId)
  const revision = z.coerce
    .number()
    .int()
    .positive()
    .safeParse(new URL(request.url).searchParams.get('revision'))
  if (!id.success || !revision.success)
    return apiJson({ error: 'Enter a valid draft revision.' }, { status: 422 })
  const result = await projects.issues.discardDraft(
    auth.orgId,
    id.data,
    revision.data
  )
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'The draft could not be discarded.' },
      { status: projectsErrorStatus(result.error?.code ?? '') }
    )
  return apiJson({ data: result.data })
}
