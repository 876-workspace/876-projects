import type { MembershipSource, TeamRole } from './contracts.js'

export function effectiveRole(
  sources: readonly MembershipSource[]
): TeamRole | null {
  if (sources.length === 0) return null
  if (
    sources.some(
      (s) => s.grantedRole === 'owner' && s.sourceType !== 'org_group'
    )
  )
    return 'owner'
  return 'member'
}
export function withoutSource(
  sources: readonly MembershipSource[],
  type: MembershipSource['sourceType'],
  id = ''
): MembershipSource[] {
  return sources.filter((s) => s.sourceType !== type || s.sourceId !== id)
}
export function canRemoveOwner(input: {
  role: TeamRole | null
  remainingActiveOwners: number
  teamActive: boolean
}): boolean {
  return (
    !input.teamActive ||
    input.role !== 'owner' ||
    input.remainingActiveOwners > 0
  )
}
