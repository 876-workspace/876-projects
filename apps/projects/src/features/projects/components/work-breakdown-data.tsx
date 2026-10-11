import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { WorkBreakdown } from '@/features/projects/components/work-breakdown'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { canAccess, resolveAccessContext } from '@/lib/auth/access-context'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

export async function WorkBreakdownData({
  orgId,
  projectId,
}: {
  orgId: string
  projectId: string
}) {
  const { userId } = await requireProjectsContext()
  const [breakdown, members, access] = await Promise.all([
    projects.taskLists.workBreakdown(orgId, projectId),
    loadMemberLabels(orgId),
    resolveAccessContext(userId, orgId),
  ])

  if (breakdown.error || !breakdown.data)
    return (
      <ProjectsNotice
        title="The work breakdown could not be loaded"
        description={
          breakdown.error?.message ?? 'The work breakdown could not be loaded.'
        }
      />
    )

  return (
    <div className="space-y-4">
      {members.error ? (
        <ProjectsNotice
          title="Some work breakdown data could not be loaded"
          description={members.error.message}
        />
      ) : null}
      <WorkBreakdown
        breakdown={breakdown.data}
        ownerLabels={members.labels}
        canEdit={
          access.status === 'ok' && canAccess(access.context, 'projects.edit')
        }
      />
    </div>
  )
}
