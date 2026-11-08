import { getLogger } from '../../platform/logger.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import {
  loadCoreTeamPeople,
  resolveTeamFlags,
  teamPrincipal,
} from '../../platform/team-identity.js'
import {
  canCommentTeamIssue,
  canCreateIssueForTeam,
  canEditTeamIssue,
  canReadTeamIssue,
} from '../teams/index.js'

const log = getLogger('smart-commits')

export type LinkedUserAccess = {
  userId: string
  permissions: string[]
  enforceTeams: boolean
  principal: ReturnType<typeof teamPrincipal>
}

/**
 * Resolves a linked user's real Projects access from Core, the same source
 * route auth uses. A webhook has no session, so this reads the directory with
 * the service credential. Fails closed: anything other than exactly one
 * active, assigned Projects member yields null.
 */
export async function resolveLinkedUserAccess(
  organizationId: string,
  tenantId: string,
  userId: string
): Promise<LinkedUserAccess | null> {
  try {
    const people = await loadCoreTeamPeople(organizationId)
    const matches = people.filter((person) => person.userId === userId)
    const person = matches[0]
    if (matches.length !== 1 || !person) return null
    if (person.status !== 'active' || !person.projectsAccess) return null
    const flags = await resolveTeamFlags(organizationId)
    return {
      userId,
      permissions: person.permissions,
      enforceTeams: flags.has('projects_team_access_enforcement'),
      principal: teamPrincipal(tenantId, person),
    }
  } catch (error) {
    if (error instanceof SessionIdentityUnavailable) {
      log.warn({ msg: 'Linked user access unavailable; skipping commands' })
      return null
    }
    throw error
  }
}

export type SmartCommitAction = 'comment' | 'time' | 'done'

/** Route-level permission each smart commit command needs. */
export const SMART_COMMIT_PERMISSION: Record<SmartCommitAction, string> = {
  comment: 'comments.create',
  // The time routes carry no permission of their own; logging time edits the Project.
  time: 'projects.edit',
  done: 'issues.edit',
}

/** Permission plus Team visibility for one command on one Issue. */
export async function canRunSmartCommit(
  access: LinkedUserAccess,
  action: SmartCommitAction,
  issue: { teamId: string | null }
): Promise<boolean> {
  if (!access.permissions.includes(SMART_COMMIT_PERMISSION[action]))
    return false
  if (!access.enforceTeams) return true
  // Under Team enforcement an Issue the user cannot read is hidden from them.
  if (!issue.teamId) return false
  if (!(await canReadTeamIssue(access.principal, issue.teamId))) return false
  if (action === 'comment')
    return canCommentTeamIssue(access.principal, issue.teamId)
  if (action === 'done') return canEditTeamIssue(access.principal, issue.teamId)
  return true
}

/**
 * Permission plus Team access for creating an Issue on a user's behalf from a
 * pull request. Mirrors canRunSmartCommit: under Team enforcement the target
 * Team must exist and the user must be allowed to read it and create in it.
 */
export async function canCreateIssueFromPullRequest(
  access: LinkedUserAccess,
  target: { teamId: string | null }
): Promise<boolean> {
  if (!access.permissions.includes('issues.create')) return false
  if (!access.enforceTeams) return true
  if (!target.teamId) return false
  if (!(await canReadTeamIssue(access.principal, target.teamId))) return false
  return canCreateIssueForTeam(access.principal, target.teamId)
}
