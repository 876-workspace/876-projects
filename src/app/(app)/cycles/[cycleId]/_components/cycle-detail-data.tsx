import { notFound } from 'next/navigation'
import { CycleDetailClient } from '@/features/projects/components/cycle-detail-client'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { Callout } from '@/design-system/data/callout'

export async function CycleDetailData({
  orgId,
  cycleId,
  canEdit,
}: {
  orgId: string
  cycleId: string
  canEdit: boolean
}) {
  const resolvedOrgId = orgId
  const cycleResult = await projects.cycles.retrieve(
    resolvedOrgId,
    decodeURIComponent(cycleId)
  )

  if (cycleResult.error?.code === 'projects/cycle-not-found') notFound()
  if (cycleResult.error || !cycleResult.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The cycle could not be loaded"
      >
        {cycleResult.error?.message ?? 'The cycle could not be loaded.'}
      </Callout>
    )

  const cycle = cycleResult.data
  const [projectResult, assignedIssues, unassignedIssues, members] =
    await Promise.all([
      cycle.projectId
        ? projects.projects.retrieve(resolvedOrgId, cycle.projectId)
        : Promise.resolve({
            data: null as null,
            error: null as null,
          }),
      projects.issues.list(resolvedOrgId, {
        project: cycle.projectId ?? undefined,
        ...(cycle.teamId ? { teamId: cycle.teamId } : {}),
        limit: 100,
      }),
      projects.issues.list(resolvedOrgId, {
        project: cycle.projectId ?? undefined,
        ...(cycle.teamId ? { teamId: cycle.teamId } : {}),
        limit: 100,
      }),
      loadMemberLabels(resolvedOrgId),
    ])

  const assigned = (assignedIssues.data?.data ?? []).filter(
    (issue) => issue.cycleId === cycle.id
  )
  const unassigned = (unassignedIssues.data?.data ?? []).filter(
    (issue) =>
      !issue.cycleId && (!cycle.teamId || issue.teamId === cycle.teamId)
  )

  const loadError =
    projectResult.error ??
    assignedIssues.error ??
    unassignedIssues.error ??
    members.error

  return (
    <div className="space-y-4">
      {loadError ? (
        <Callout
          tone="negative"
          role="alert"
          label="Some cycle data could not be loaded"
        >
          {loadError.message}
        </Callout>
      ) : null}
      <CycleDetailClient
        cycle={cycle}
        projectName={projectResult.data?.name ?? null}
        assignedIssues={assigned}
        unassignedIssues={unassigned}
        canEdit={canEdit}
      />
    </div>
  )
}
