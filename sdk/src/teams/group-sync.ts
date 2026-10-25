import type { MembershipSource } from './contracts.js'

export type GroupSnapshot =
  | {
      status: 'complete'
      groupId: string
      capturedAt: number
      members: readonly {
        membershipId: string
        activeMembership: boolean
        activeAppAssignment: boolean
        memberType: 'member' | 'guest' | 'unknown'
      }[]
    }
  | { status: 'unavailable'; groupId: string }

/** Fetch a complete, paginated group snapshot once, then fan this plan out to bindings. */
export function planGroupSync(
  snapshot: GroupSnapshot,
  existing: readonly string[]
) {
  if (snapshot.status === 'unavailable')
    return { status: 'unavailable' as const, add: [], remove: [] }
  if (snapshot.members.some((m) => m.memberType === 'unknown'))
    return { status: 'unavailable' as const, add: [], remove: [] }
  const eligible = new Set(
    snapshot.members
      .filter(
        (m) =>
          m.activeMembership &&
          m.activeAppAssignment &&
          m.memberType === 'member'
      )
      .map((m) => m.membershipId)
  )
  const current = new Set(existing)
  return {
    status: 'ready' as const,
    add: [...eligible].filter((id) => !current.has(id)).sort(),
    remove: [...current].filter((id) => !eligible.has(id)).sort(),
  }
}
export function previewGroupUnbind(
  groupId: string,
  memberships: readonly {
    membershipId: string
    sources: readonly MembershipSource[]
  }[],
  policy: 'remove_group_sourced' | 'convert_to_direct'
) {
  const affected = memberships.filter((m) =>
    m.sources.some(
      (s) => s.sourceType === 'org_group' && s.sourceId === groupId
    )
  )
  return {
    affected: affected.map((m) => m.membershipId),
    loseMembership:
      policy === 'convert_to_direct'
        ? []
        : affected
            .filter((m) =>
              m.sources.every(
                (s) => s.sourceType === 'org_group' && s.sourceId === groupId
              )
            )
            .map((m) => m.membershipId),
    otherSources: affected
      .filter((m) =>
        m.sources.some(
          (s) => s.sourceType !== 'org_group' || s.sourceId !== groupId
        )
      )
      .map((m) => m.membershipId),
    convertedToDirect:
      policy === 'convert_to_direct'
        ? affected
            .filter((m) => !m.sources.some((s) => s.sourceType === 'direct'))
            .map((m) => m.membershipId)
        : [],
  }
}
