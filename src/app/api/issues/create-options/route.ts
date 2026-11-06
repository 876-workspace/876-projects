import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

/**
 * The bounded option set quick create needs: projects, workflow states,
 * labels and members. When a projectId is provided, the issue's Team is
 * resolved server-side from the Project lead Team, returning that Team's
 * effective states.
 */
export async function GET(request?: Request) {
  const auth: ApiContext = await requireApiAccess({
    module: 'issues',
    permission: 'issues.create',
  })
  if (auth.response) return auth.response

  let projectId: string | undefined
  let teamId: string | undefined
  if (request?.url) {
    try {
      const url = new URL(request.url)
      projectId = url.searchParams.get('projectId')?.trim() || undefined
      teamId = url.searchParams.get('teamId')?.trim() || undefined
    } catch {
      // Ignore URL parsing errors if any
    }
  }

  const actorMembershipId = await resolveTeamActorMembershipId(
    auth.orgId,
    auth.userId
  )

  const [projectList, labelList, memberResult, projectTeamsResult] =
    await Promise.all([
      projects.projects.list(auth.orgId, { limit: 100 }),
      projects.labels.list(auth.orgId),
      loadMemberLabels(auth.orgId),
      projectId && projects.projectTeams?.list
        ? projects.projectTeams.list(
            auth.orgId,
            projectId,
            actorMembershipId ? { actorMembershipId } : undefined
          )
        : Promise.resolve({ data: null, error: null }),
    ])

  const initialError =
    projectList.error ??
    labelList.error ??
    memberResult.error ??
    (projectId ? projectTeamsResult.error : null)
  if (initialError) return apiJson({ error: initialError.message }, { status: 503 })

  const resolvedTeamId =
    teamId ??
    (projectTeamsResult.data?.data ?? []).find((pt) => pt.role === 'lead')
      ?.teamId ??
    null

  const stateList = await projects.workflowStates.list(
    auth.orgId,
    resolvedTeamId ? { teamId: resolvedTeamId } : {}
  )
  if (stateList.error) return apiJson({ error: stateList.error.message }, { status: 503 })

  return apiJson({
    data: {
      teamId: resolvedTeamId,
      projects: (projectList.data?.data ?? []).map((project) => ({
        id: project.id,
        name: project.name,
      })),
      states: (stateList.data?.data ?? []).map((state) => ({
        key: state.key,
        name: state.name,
        isDefault: state.isDefault,
      })),
      labels: (labelList.data?.data ?? []).map((label) => ({
        id: label.id,
        name: label.name,
        color: label.color,
        parentId: label.parentId ?? null,
        isGroup: label.isGroup ?? false,
      })),
      members: memberResult.memberOptions ?? [],
    },
  })
}
