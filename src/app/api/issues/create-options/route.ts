import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

/**
 * The bounded option set quick create needs: projects, workflow states,
 * labels and members. It reuses the same owning loaders as the list page.
 */
export async function GET() {
  const auth: ApiContext = await requireApiAccess({
    module: 'issues',
    permission: 'issues.create',
  })
  if (auth.response) return auth.response

  const [projectList, stateList, labelList, memberResult] = await Promise.all([
    projects.projects.list(auth.orgId, { limit: 100 }),
    projects.workflowStates.list(auth.orgId),
    projects.labels.list(auth.orgId),
    loadMemberLabels(auth.orgId),
  ])
  const error =
    projectList.error ?? stateList.error ?? labelList.error ?? memberResult.error
  if (error) return apiJson({ error: error.message }, { status: 503 })

  return apiJson({
    data: {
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
