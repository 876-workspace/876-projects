import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { REACTION_SUBJECT_TYPES } from '@876/projects'
import { z } from 'zod'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

const toggleSchema = z.strictObject({
  subjectType: z.enum(REACTION_SUBJECT_TYPES),
  subjectId: z.string().trim().min(1).max(200),
  emoji: z.string().trim().min(1).max(32),
  active: z.boolean().optional(),
})

export async function POST(request: Request) {
  const parsed = toggleSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return apiJson({ error: 'Enter a valid reaction.' }, { status: 422 })

  const issueScoped = parsed.data.subjectType === 'issue_comment'
  const auth: ApiContext = await requireApiAccess(
    issueScoped
      ? { module: 'issues', permission: 'issues.view' }
      : { module: 'projects', permission: 'projects.view' }
  )
  if (auth.response) return auth.response

  const result = await projects.reactions.toggle(auth.orgId, parsed.data, {
    actorUserId: auth.userId,
  })
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'The reaction could not be saved.' },
      { status: 400 }
    )
  return apiJson({ data: result.data })
}
