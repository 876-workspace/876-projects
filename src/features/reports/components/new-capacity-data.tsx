import { loadMemberLabels } from '@/features/projects/member-labels'

import { toMemberOptions } from '../capacity-members.js'
import { CapacityForm } from './capacity-form.js'
import { Callout } from '@/design-system/data/callout'

export async function NewCapacityData({ orgId }: { orgId: string }) {
  const members = await loadMemberLabels(orgId)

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
      <CapacityForm mode="create" members={toMemberOptions(members.labels)} />
    </div>
  )
}
