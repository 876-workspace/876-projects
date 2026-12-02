import { notFound } from 'next/navigation'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'

import { loadMember } from '../../_data.js'
import { MemberCardHeader } from './member-card.js'
import { Callout } from '@/design-system/data/callout'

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
        <Callout tone="negative" role="alert" label="User could not be loaded">
          {error.message}
        </Callout>
      </div>
    )
  if (!member) notFound()

  return <MemberCardHeader member={member} />
}
