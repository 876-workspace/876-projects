import { notFound } from 'next/navigation'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { toMemberOptions } from '../capacity-members.js'
import { CapacityForm } from './capacity-form.js'

export async function EditCapacityData({
  orgId,
  capacityId,
}: {
  orgId: string
  capacityId: string
}) {
  const decoded = decodeURIComponent(capacityId)
  const [capacityResult, members] = await Promise.all([
    projects.capacity.list(orgId),
    loadMemberLabels(orgId),
  ])

  const capacity =
    (capacityResult.data?.data ?? []).find((row) => row.id === decoded) ?? null

  if (capacity === null && capacityResult.error === null) notFound()

  if (capacity === null)
    return (
      <ProjectsNotice
        title="The capacity could not be loaded"
        description={
          capacityResult.error?.message ?? 'The capacity could not be loaded.'
        }
      />
    )

  return (
    <div className="flex flex-col gap-4">
      {members.error ? (
        <ProjectsNotice
          title="The member list could not be loaded"
          description={members.error.message}
        />
      ) : null}
      <CapacityForm
        mode="edit"
        members={toMemberOptions(members.labels)}
        capacity={capacity}
      />
    </div>
  )
}
