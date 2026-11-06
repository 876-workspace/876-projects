import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import type { ClientError } from '@876/projects/contracts'

import { requireApiPermission } from '@/lib/auth/api-permission'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { teamWorkflowStatus } from '@/lib/api/team-workflow'

export type TeamTriageContext = {
  params: Promise<{ teamId: string; issueRef?: string; action?: string }>
}

export function teamTriageError(
  error: ClientError | null | undefined,
  fallback: string
) {
  return apiJson(
    { error: error?.message ?? fallback },
    { status: teamWorkflowStatus(error?.code), code: error?.code }
  )
}

/**
 * Authenticates, validates an optional JSON body and resolves the acting
 * Membership. Reads need `projects.view`; every write needs `projects.edit`.
 */
export async function teamTriageRequest<T>(
  request: Request | null,
  context: TeamTriageContext,
  permission: 'projects.view' | 'projects.edit',
  schema: z.ZodType<T> | null,
  invalidMessage: string
) {
  const auth = await requireApiPermission(permission)
  if (auth.response) return { response: auth.response } as const
  let input: T | undefined
  if (schema && request) {
    const parsed = schema.safeParse(await request.json().catch(() => null))
    if (!parsed.success)
      return {
        response: apiJson({ error: invalidMessage }, { status: 422 }),
      } as const
    input = parsed.data
  }
  const [params, actorMembershipId] = await Promise.all([
    context.params,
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
    actorMembershipId,
    teamId: params.teamId,
    issueRef: params.issueRef ?? '',
    action: params.action ?? '',
    input: input as T,
  } as const
}
