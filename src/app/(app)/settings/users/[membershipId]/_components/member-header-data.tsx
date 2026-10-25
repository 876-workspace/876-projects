import { notFound } from 'next/navigation'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

import { loadMember } from '../../_data.js'
import { MemberCardHeader } from './member-card.js'

export async function MemberHeaderData({
  membershipId,
}: {
  membershipId: string
}) {
  const context = await requireProjectsContext()
  const { member, error } = await loadMember(context.orgId, membershipId)
  if (error)
    return (
      <div className="flex flex-col gap-2">
        <h2 className="text-fg text-heading font-medium">User unavailable</h2>
        <ProjectsNotice
          title="User could not be loaded"
          description={error.message}
        />
      </div>
    )
  if (!member) notFound()

  return <MemberCardHeader member={member} />
}
