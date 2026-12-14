import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import type { ClientError } from '@876/projects/contracts'

import { requireApiPermission } from '@/lib/auth/api-permission'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export type TeamWorkflowContext = { params: Promise<{ teamId: string; stateId?: string }> }

export const categorySchema = z.enum(['backlog', 'unstarted', 'started', 'completed', 'canceled'])
export const colorSchema = z.string().min(1).max(32)

export function teamWorkflowStatus(code?: string): number {
  if (code === 'projects/team-not-found' || code === 'projects/not-found') return 404
  if (code === 'projects/forbidden') return 403
  if (code === 'projects/identity-unavailable') return 503
  if (code === 'projects/team-final-owner' || code === 'projects/team-retired') return 409
  if (code === 'projects/team-workflow-not-customized' || code === 'projects/workflow-state-replacement-required') return 409
  if (code === 'projects/workflow-state-replacement-invalid') return 400
  return code?.startsWith('projects/') ? 400 : 502
}

export function teamWorkflowError(error: ClientError | null | undefined, fallback: string) {
  return apiJson(
    { error: error?.message ?? fallback },
    { status: teamWorkflowStatus(error?.code), code: error?.code }
  )
}

/** Authenticates, validates an optional JSON body and resolves route params. */
export async function teamWorkflowRequest<T>(
  request: Request | null,
  context: TeamWorkflowContext,
  schema: z.ZodType<T> | null,
  invalidMessage: string
) {
  const auth = await requireApiPermission('projects.view')
  if (auth.response) return { response: auth.response } as const
  let input: T | undefined
  if (schema && request) {
    const parsed = schema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return { response: apiJson({ error: invalidMessage }, { status: 422 }) } as const
    input = parsed.data
  }
  const [{ teamId, stateId }, actorMembershipId] = await Promise.all([
    context.params,
    resolveTeamActorMembershipId(auth.orgId, auth.userId),
  ])
  if (!actorMembershipId) return { response: apiJson({ error: 'Your organization Membership could not be verified.' }, { status: 503 }) } as const
  return { orgId: auth.orgId, actorMembershipId, teamId, stateId: stateId ?? '', input: input as T } as const
}
