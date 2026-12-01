import { notFound } from 'next/navigation'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'

import { toMemberOptions } from '../capacity-members.js'
import { CapacityForm } from './capacity-form.js'
import { Callout } from '@/design-system/data/callout'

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
      <Callout
        tone="negative"
        role="alert"
        label="The capacity could not be loaded"
      >
        {capacityResult.error?.message ?? 'The capacity could not be loaded.'}
      </Callout>
    )

  return (
    <div className="flex flex-col gap-4">
      {members.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="The member list could not be loaded"
        >
          {members.error.message}
        </Callout>
      ) : null}
      <CapacityForm
        mode="edit"
        members={toMemberOptions(members.labels)}
        capacity={capacity}
      />
    </div>
  )
}
