import type { DocsTeamspace } from './contracts.js'

export type DocsTeamspacePrincipal = {
  tenantId: string
  activeMembership: boolean
  activeAppAssignment: boolean
  memberType: 'member' | 'guest' | 'unknown'
  membershipId: string
}

/** Navigation visibility grants no access to the DocsPage itself. */
export function canDiscoverDocsTeamspace(
  principal: DocsTeamspacePrincipal,
  teamspace: Pick<DocsTeamspace, 'tenantId' | 'accessMode' | 'allowGuests'>,
  isMember: boolean
) {
  if (
    !principal.activeMembership ||
    !principal.activeAppAssignment ||
    principal.tenantId !== teamspace.tenantId ||
    (principal.memberType === 'guest' && !teamspace.allowGuests) ||
    principal.memberType === 'unknown'
  )
    return false
  if (isMember) return true
  return principal.memberType === 'member' && teamspace.accessMode === 'open'
}
