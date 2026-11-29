import { loadMemberLabels } from '@/features/projects/member-labels'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { toMemberOptions } from '../capacity-members.js'
import { CapacityForm } from './capacity-form.js'

export async function NewCapacityData({ orgId }: { orgId: string }) {
  const members = await loadMemberLabels(orgId)

  return (
    <div className="flex flex-col gap-4">
      {members.error ? (
        <ProjectsNotice
          title="The member list could not be loaded"
          description={members.error.message}
        />
      ) : null}
      <CapacityForm mode="create" members={toMemberOptions(members.labels)} />
    </div>
  )
}
