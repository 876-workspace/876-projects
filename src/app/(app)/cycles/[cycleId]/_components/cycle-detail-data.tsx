import { notFound } from 'next/navigation'
import { CycleDetailClient } from '@/features/projects/components/cycle-detail-client'
import type { FilterQueryInput } from '@/components/patterns/filter-href'
import { loadRecordIssues } from '@/features/projects/issues/issue-list-data'
import { projects } from '@/lib/clients/projects'
import { loadCycle, loadProject } from '@/lib/records/loaders'
import { Callout } from '@/design-system/data/callout'

export async function CycleDetailData({
  orgId,
  cycleId,
  canEdit,
  searchParams,
}: {
  orgId: string
  cycleId: string
  canEdit: boolean
  searchParams: FilterQueryInput
}) {
  const cycleResult = await loadCycle(orgId, decodeURIComponent(cycleId))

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
  const [projectResult, issues, unassignedIssues] = await Promise.all([
    cycle.projectId
      ? loadProject(orgId, cycle.projectId)
      : { data: null, error: null },
    loadRecordIssues({ cycleId: cycle.id }, searchParams),
    canEdit
      ? projects.issues.list(orgId, {
          project: cycle.projectId ?? undefined,
          teamId: cycle.teamId ?? undefined,
          view: 'system:all',
          filter: {
            logic: 'and',
            conditions: [{ field: 'cycle', operator: 'is-empty' }],
          },
          limit: 100,
        })
      : { data: null, error: null },
  ])
  const loadError = projectResult.error ?? unassignedIssues.error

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
        issues={issues}
        unassignedIssues={unassignedIssues.data?.data ?? []}
        canEdit={canEdit}
      />
    </div>
  )
}
