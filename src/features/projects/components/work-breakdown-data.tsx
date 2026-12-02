import { WorkBreakdown } from '@/features/projects/components/work-breakdown'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { canAccess, resolveAccessContext } from '@/lib/auth/access-context'
import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'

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
      <Callout
        tone="negative"
        role="alert"
        label="The work breakdown could not be loaded"
      >
        {breakdown.error?.message ?? 'The work breakdown could not be loaded.'}
      </Callout>
    )

  return (
    <div className="space-y-4">
      {members.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some work breakdown data could not be loaded"
        >
          {members.error.message}
        </Callout>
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
