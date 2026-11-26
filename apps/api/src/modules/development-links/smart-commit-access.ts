import { prisma } from '../../db/index.js'
import { getLogger } from '../../platform/logger.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import {
  loadCoreTeamPeople,
  teamPrincipal,
} from '../../platform/team-identity.js'
import {
  canWriteProject,
  isOrganizationAdminRole,
  type KnowledgeActor,
} from '../software/project-access.js'
import {
  canCommentTeamIssue,
  canCreateIssueForTeam,
  canEditTeamIssue,
  canReadTeamIssue,
} from '../teams/index.js'

const log = getLogger('smart-commits')

export type LinkedUserAccess = {
  organizationId: string
  tenantId: string
  userId: string
  permissions: string[]
  isAdmin: boolean
  actor: KnowledgeActor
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
    const principal = teamPrincipal(tenantId, person)
    const isAdmin =
      person.memberType === 'member' &&
      isOrganizationAdminRole(person.organizationRole)
    const actor: KnowledgeActor = {
      kind: 'service',
      userId: null,
      attestedUserId: person.userId,
      membershipId: person.membershipId,
      organizationId,
      isAdmin,
      memberType: person.memberType,
      teamPrincipal: principal,
      executionId: null,
      delegatedProjectId: null,
    }
    return {
      organizationId,
      tenantId,
      userId,
      permissions: person.permissions,
      isAdmin,
      actor,
      principal,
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

/** Permission plus unified project/Team access for one command on one Issue. */
export async function canRunSmartCommit(
  access: LinkedUserAccess,
  action: SmartCommitAction,
  issue: { projectId?: string | null; teamId: string | null }
): Promise<boolean> {
  if (!access.permissions.includes(SMART_COMMIT_PERMISSION[action]))
    return false
  if (access.isAdmin) return true
  if (issue.projectId) {
    const project = await prisma.project.findFirst({
      where: { tenantId: access.tenantId, id: issue.projectId },
      select: { id: true, tenantId: true, visibility: true },
    })
    if (!project) return false
    const projectAccess = await canWriteProject(project, access.actor)
    if (!projectAccess.ok) return false
  }
  if (issue.teamId) {
    if (!(await canReadTeamIssue(access.principal, issue.teamId))) return false
    if (action === 'comment')
      return canCommentTeamIssue(access.principal, issue.teamId)
    if (action === 'done')
      return canEditTeamIssue(access.principal, issue.teamId)
    return true
  }
  if (!issue.projectId) {
    return access.principal.memberType === 'member'
  }
  return true
}

/**
 * Permission plus unified project/Team access for creating an Issue on a user's
 * behalf from a pull request.
 */
export async function canCreateIssueFromPullRequest(
  access: LinkedUserAccess,
  target: { projectId?: string | null; teamId: string | null }
): Promise<boolean> {
  if (!access.permissions.includes('issues.create')) return false
  if (access.isAdmin) return true
  if (target.projectId) {
    const project = await prisma.project.findFirst({
      where: { tenantId: access.tenantId, id: target.projectId },
      select: { id: true, tenantId: true, visibility: true },
    })
    if (!project) return false
    const projectAccess = await canWriteProject(project, access.actor)
    if (!projectAccess.ok) return false
  }
  if (target.teamId) {
    if (!(await canReadTeamIssue(access.principal, target.teamId))) return false
    return canCreateIssueForTeam(access.principal, target.teamId)
  }
  if (!target.projectId) {
    return access.principal.memberType === 'member'
  }
  return true
}
