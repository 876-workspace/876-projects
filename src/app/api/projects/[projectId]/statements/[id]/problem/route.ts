import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const problemSchema = z.strictObject({
  title: z.string().trim().min(1).max(300),
  description: z.string().trim().max(4000),
  expectedRevision: z.number().int().positive(),
})

/**
 * A person reports that the code does not do what a rule says: the Issue is
 * created first, then the rule records that the code differs and points at it.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string; id: string }> }
) {
  const auth = await requireApiAccess({
    module: 'documentation',
    permission: 'docs.maintain',
  })
  if (auth.response) return auth.response
  const parsed = problemSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson({ error: 'Describe the problem.' }, { status: 422 })
  const { projectId, id } = await params
  const issue = await projects.issues.create(auth.orgId, {
    title: parsed.data.title,
    description: parsed.data.description || null,
    projectId,
    creatorUserId: auth.userId,
  })
  if (issue.error || !issue.data)
    return projectsFailure(
      issue.error ?? {
        code: 'projects/internal-error',
        message: 'The issue could not be created.',
      }
    )
  const result = await projects.knowledge.statements.update(
    auth.orgId,
    projectId,
    id,
    {
      expectedRevision: parsed.data.expectedRevision,
      observed: 'differs',
      issueId: issue.data.id,
      note: 'Problem reported from the module page.',
    },
    { signal: request.signal }
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}
