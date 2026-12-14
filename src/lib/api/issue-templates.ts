import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { ClientError } from '@876/projects/contracts'
import { z } from 'zod'

import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export { issueTemplateDefinitionSchema } from '@876/projects/contracts'

export type IssueTemplateRouteContext = {
  params: Promise<{ templateId?: string; teamId?: string }>
}

export function issueTemplateFailure(
  error: ClientError | null | undefined,
  fallback: string
) {
  return apiJson(
    { error: error?.message ?? fallback },
    { status: error ? projectsErrorStatus(error.code) : 400, code: error?.code }
  )
}

/**
 * Authenticates, validates an optional JSON body, resolves route params and the
 * acting Membership that the API uses for Team authorization.
 */
export async function issueTemplateRequest<T>(
  request: Request | null,
  context: IssueTemplateRouteContext | null,
  schema: z.ZodType<T> | null,
  invalidMessage: string,
  permission: 'projects.view' | 'projects.edit' = 'projects.view'
) {
  const auth = await requireApiPermission(permission)
  if (auth.response) return { response: auth.response } as const
  let input: T | undefined
  if (schema && request) {
    const parsed = schema.safeParse(await request.json().catch(() => null))
    if (!parsed.success)
      return { response: apiJson({ error: invalidMessage }, { status: 422 }) } as const
    input = parsed.data
  }
  const [params, actorMembershipId] = await Promise.all([
    context?.params ?? Promise.resolve({} as { templateId?: string; teamId?: string }),
    resolveTeamActorMembershipId(auth.orgId, auth.userId),
  ])
  if (!actorMembershipId)
    return {
      response: apiJson(
        { error: 'Your organization Membership could not be verified.' },
        { status: 503 }
      ),
    } as const
  return {
    orgId: auth.orgId,
    userId: auth.userId,
    actorMembershipId,
    templateId: params.templateId ?? '',
    teamId: params.teamId ?? '',
    input: input as T,
  } as const
}
