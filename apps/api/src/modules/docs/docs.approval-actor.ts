import { getError } from '../../http/errors.js'
import { loadCoreTeamPeople } from '../../platform/team-identity.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'

export async function resolveApprovalActor(
  organizationId: string,
  verifiedUserId: string | null
) {
  if (!verifiedUserId)
    return { data: null, error: getError('projects/docs-approval-forbidden') }
  const people = await loadCoreTeamPeople(organizationId).catch(
    (error: unknown) => {
      if (error instanceof SessionIdentityUnavailable) return null
      throw error
    }
  )
  if (!people)
    return { data: null, error: getError('projects/identity-unavailable') }
  const candidates = people.filter((person) => person.userId === verifiedUserId)
  const actor = candidates.length === 1 ? candidates[0] : null
  if (
    !actor ||
    actor.status !== 'active' ||
    !actor.projectsAccess ||
    !actor.permissions.includes('docs.maintain')
  )
    return { data: null, error: getError('projects/docs-approval-forbidden') }
  return { data: actor, error: null }
}
