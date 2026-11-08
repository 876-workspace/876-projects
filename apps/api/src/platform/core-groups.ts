import { z } from 'zod'
import { coreTeamGet } from './team-identity.js'
import { SessionIdentityUnavailable } from './identity-unavailable.js'

const groupSchema = z.object({
  object: z.literal('org_group'),
  id: z.string().min(1),
  organization_id: z.string().min(1),
  status: z.string(),
  deleted_at: z.number().int().nullable(),
})

const groupMemberPageSchema = z.object({
  object: z.literal('list'),
  data: z.array(
    z.object({
      id: z.string().min(1),
      group_id: z.string().min(1),
      membership_id: z.string().min(1),
    })
  ),
  has_more: z.boolean(),
})

export type CoreGroupSnapshot = {
  id: string
  organizationId: string
  membershipIds: string[]
}

/** Reads every page and refuses incomplete or cross-organization snapshots. */
export async function readCoreGroupSnapshot(
  organizationId: string,
  groupId: string
): Promise<CoreGroupSnapshot> {
  const path = `/organizations/${encodeURIComponent(organizationId)}/groups/${encodeURIComponent(groupId)}`
  const group = groupSchema.safeParse(await coreTeamGet(path, organizationId))
  if (
    !group.success ||
    group.data.id !== groupId ||
    group.data.organization_id !== organizationId ||
    group.data.status !== 'active' ||
    group.data.deleted_at !== null
  )
    throw new SessionIdentityUnavailable(
      'Core Group is unavailable or inactive.'
    )

  const membershipIds: string[] = []
  const seenMemberships = new Set<string>()
  const seenCursors = new Set<string>()
  let cursor: string | undefined
  for (let pageNumber = 0; pageNumber < 200; pageNumber += 1) {
    const query = new URLSearchParams({ limit: '100' })
    if (cursor) query.set('starting_after', cursor)
    const response = groupMemberPageSchema.safeParse(
      await coreTeamGet(`${path}/members?${query.toString()}`, organizationId)
    )
    if (!response.success)
      throw new SessionIdentityUnavailable(
        'Core Group member snapshot is incomplete.'
      )

    for (const member of response.data.data) {
      if (
        member.group_id !== groupId ||
        seenMemberships.has(member.membership_id)
      )
        throw new SessionIdentityUnavailable(
          'Core Group returned inconsistent members.'
        )
      seenMemberships.add(member.membership_id)
      membershipIds.push(member.membership_id)
    }
    if (!response.data.has_more)
      return { id: groupId, organizationId, membershipIds }

    const next = response.data.data.at(-1)?.id
    if (!next || seenCursors.has(next))
      throw new SessionIdentityUnavailable(
        'Core Group pagination is incomplete.'
      )
    seenCursors.add(next)
    cursor = next
  }
  throw new SessionIdentityUnavailable(
    'Core Group exceeded the pagination limit.'
  )
}
