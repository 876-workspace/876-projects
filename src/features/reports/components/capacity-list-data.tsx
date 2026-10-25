import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { CapacityTable } from './capacity-table.js'
import type { CapacityRow } from '@/types/reporting'
import { personLabel } from '@/lib/people/display'

export async function CapacityListData({ orgId }: { orgId: string }) {
  const [capacityResult, members] = await Promise.all([
    projects.capacity.list(orgId),
    loadMemberLabels(orgId),
  ])

  const error = capacityResult.error ?? members.error
  const rows: CapacityRow[] = (capacityResult.data?.data ?? []).map(
    (capacity) => ({
      id: capacity.id,
      member: personLabel(members.labels, capacity.userId, 'Unassigned'),
      minutesPerWeek: capacity.minutesPerWeek,
      effectiveFrom: capacity.effectiveFrom,
      effectiveTo: capacity.effectiveTo,
    })
  )

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <ProjectsNotice
          title="Some capacity data could not be loaded"
          description={error.message}
        />
      ) : null}
      <CapacityTable rows={rows} />
    </div>
  )
}
