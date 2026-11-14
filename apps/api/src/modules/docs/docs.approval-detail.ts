import { loadCoreTeamPeople } from '../../platform/team-identity.js'
import { providers } from '../../providers/index.js'
import { pendingApproval } from './docs.approval.repository.js'

export async function approvalDetail(
  organizationId: string,
  tenantId: string,
  projectId: string,
  pageId: string,
  published: {
    publishedByMembershipId: string | null
    publishedAt: bigint | null
  } | null
) {
  const pending = await pendingApproval(tenantId, projectId, pageId)
  let approvedBy: { id: string; name: string } | null = null
  if (published?.publishedByMembershipId) {
    const people = await loadCoreTeamPeople(organizationId)
    const person = people.find(
      (p) => p.membershipId === published.publishedByMembershipId
    )
    let name = 'Unknown person'
    if (person) {
      const user = await providers.identity
        .createHostPlatformClient()
        .users.retrieve({ id: person.userId })
      if (user.data)
        name =
          [user.data.first_name, user.data.last_name]
            .filter(Boolean)
            .join(' ') || user.data.email
    }
    approvedBy = { id: published.publishedByMembershipId, name }
  }
  return {
    awaiting: Boolean(pending),
    since: pending ? Number(pending.createdAt) : null,
    approvedBy,
    approvedAt:
      published?.publishedByMembershipId && published.publishedAt !== null
        ? Number(published.publishedAt)
        : null,
  }
}
