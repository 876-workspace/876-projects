import type { TeamAccessMode, TeamRole } from './contracts'

/** Only construct from authenticated Core responses, never request bodies. */
export type HumanPrincipal = {
  kind: 'human'
  tenantId: string
  membershipId: string
  activeMembership: boolean
  activeAppAssignment: boolean
  memberType: 'member' | 'guest' | 'unknown'
  permissions: readonly string[]
}
export type AgentPrincipal = {
  kind: 'agent'
  tenantId: string
  id: string
  active: boolean
  // Explicitly provisioned; installing-user permissions are never inherited.
  teams: Readonly<Record<string, 'view' | 'comment' | 'edit'>>
}
export type WorkPrincipal = HumanPrincipal | AgentPrincipal
export type AccessTeam = {
  id: string
  tenantId: string
  accessMode: TeamAccessMode
  nonMemberAccess: 'none' | 'view' | 'comment' | 'contribute'
  allowGuests: boolean
  status: 'active' | 'retired'
  role?: TeamRole | null
  // A resolved parent restriction, including private ancestry. Missing is fail-closed.
  parentTeamId?: string | null
  parentReadable?: boolean
}
export function hasProjectsAccess(p: WorkPrincipal): boolean {
  return p.kind === 'human'
    ? p.activeMembership && p.activeAppAssignment
    : p.active
}
function eligible(p: WorkPrincipal, t: AccessTeam): boolean {
  return (
    hasProjectsAccess(p) &&
    p.tenantId === t.tenantId &&
    (!t.parentTeamId || t.parentReadable === true) &&
    (p.kind !== 'human' || p.memberType === 'member' || t.allowGuests)
  )
}
export function canReadTeam(p: WorkPrincipal, t: AccessTeam): boolean {
  if (!eligible(p, t)) return false
  if (p.kind === 'agent') return Boolean(p.teams[t.id])
  return (
    Boolean(t.role) ||
    (p.memberType === 'member' &&
      t.accessMode === 'open' &&
      t.nonMemberAccess !== 'none')
  )
}
export function canDiscoverTeam(p: WorkPrincipal, t: AccessTeam): boolean {
  if (!eligible(p, t)) return false
  if (p.kind === 'agent') return canReadTeam(p, t)
  return (
    canReadTeam(p, t) ||
    (p.memberType === 'member' && t.accessMode !== 'private')
  )
}
export function canManageTeam(p: WorkPrincipal, t: AccessTeam): boolean {
  return (
    eligible(p, t) &&
    p.kind === 'human' &&
    p.memberType === 'member' &&
    t.role === 'owner'
  )
}
export function canJoinTeam(p: WorkPrincipal, t: AccessTeam): boolean {
  return (
    eligible(p, t) &&
    p.kind === 'human' &&
    p.memberType === 'member' &&
    t.status === 'active' &&
    t.accessMode === 'open' &&
    !t.role
  )
}
export function canCreateTeamIssue(p: WorkPrincipal, t: AccessTeam): boolean {
  if (!canReadTeam(p, t) || t.status !== 'active') return false
  return p.kind === 'agent'
    ? p.teams[t.id] === 'edit'
    : Boolean(t.role) || t.nonMemberAccess === 'contribute'
}
export function canCommentInTeam(p: WorkPrincipal, t: AccessTeam): boolean {
  if (!canReadTeam(p, t) || t.status !== 'active') return false
  return p.kind === 'agent'
    ? ['comment', 'edit'].includes(p.teams[t.id])
    : Boolean(t.role) || ['comment', 'contribute'].includes(t.nonMemberAccess)
}
export type IssueAccess = {
  id: string
  tenantId: string
  team: AccessTeam
  // Resolved grants include expiry, revocation and subtree checks at the repository boundary.
  grant?: {
    membershipId: string
    permission: 'view' | 'comment' | 'edit'
    expiresAt?: number | null
    revokedAt?: number | null
  }
}
function grantAllows(
  p: WorkPrincipal,
  issue: IssueAccess,
  now: number,
  permission: 'view' | 'edit'
): boolean {
  const g = issue.grant
  return (
    p.kind === 'human' &&
    hasProjectsAccess(p) &&
    p.tenantId === issue.tenantId &&
    p.tenantId === issue.team.tenantId &&
    (p.memberType === 'member' || issue.team.allowGuests) &&
    Boolean(
      g &&
      g.membershipId === p.membershipId &&
      g.revokedAt == null &&
      (g.expiresAt == null || g.expiresAt > now) &&
      (permission === 'view' || g.permission === 'edit')
    )
  )
}
export function canReadIssue(
  p: WorkPrincipal,
  i: IssueAccess,
  now: number
): boolean {
  return (
    p.tenantId === i.tenantId &&
    (canReadTeam(p, i.team) || grantAllows(p, i, now, 'view'))
  )
}
export function canEditIssue(
  p: WorkPrincipal,
  i: IssueAccess,
  now: number
): boolean {
  return (
    p.tenantId === i.tenantId &&
    i.team.status === 'active' &&
    ((canReadTeam(p, i.team) &&
      (p.kind === 'agent'
        ? p.teams[i.team.id] === 'edit'
        : Boolean(i.team.role))) ||
      grantAllows(p, i, now, 'edit'))
  )
}
export function canMoveIssue(
  p: WorkPrincipal,
  i: IssueAccess,
  destination: AccessTeam,
  now: number
): boolean {
  return (
    canEditIssue(p, i, now) &&
    canReadTeam(p, i.team) &&
    canCreateTeamIssue(p, destination)
  )
}
export function canAssignIssue(
  p: WorkPrincipal,
  i: IssueAccess,
  assignee: WorkPrincipal,
  assigneeTeam: AccessTeam,
  now: number
): boolean {
  return (
    assigneeTeam.id === i.team.id &&
    canEditIssue(p, i, now) &&
    canCreateTeamIssue(assignee, assigneeTeam)
  )
}
export type ProjectAccess = {
  tenantId: string
  collaboratorRole?: 'lead' | 'editor' | 'viewer' | null
  teams: readonly AccessTeam[]
}
export function canReadProject(
  p: WorkPrincipal,
  project: ProjectAccess
): boolean {
  return (
    hasProjectsAccess(p) &&
    p.tenantId === project.tenantId &&
    ((p.kind === 'human' && Boolean(project.collaboratorRole)) ||
      project.teams.some((t) => canReadTeam(p, t)))
  )
}
export function canEditProject(
  p: WorkPrincipal,
  project: ProjectAccess
): boolean {
  return (
    canReadProject(p, project) &&
    p.kind === 'human' &&
    (project.collaboratorRole === 'lead' ||
      project.collaboratorRole === 'editor' ||
      project.teams.some((t) => canManageTeam(p, t)))
  )
}
export function canDiscoverOwnerlessTeam(
  p: WorkPrincipal,
  t: AccessTeam,
  ownerless: boolean
): boolean {
  return (
    p.kind === 'human' &&
    p.memberType === 'member' &&
    hasProjectsAccess(p) &&
    p.tenantId === t.tenantId &&
    ownerless &&
    p.permissions.includes('projects.team.claim_ownership')
  )
}
export function filterReadableTeamIds(
  p: WorkPrincipal,
  teams: readonly AccessTeam[]
): string[] {
  return teams.filter((t) => canReadTeam(p, t)).map((t) => t.id)
}
export function filterReadableIssueIds(
  p: WorkPrincipal,
  issues: readonly IssueAccess[],
  now: number
): string[] {
  return issues.filter((i) => canReadIssue(p, i, now)).map((i) => i.id)
}
/** Audit mode retains the old answer. Logs contain IDs/reasons, never content. */
export function resolveAccessMode(input: {
  currentAllowed: boolean
  teamAllowed: boolean
  audit: boolean
  enforce: boolean
  onDifference?: (decision: {
    currentAllowed: boolean
    teamAllowed: boolean
  }) => void
}): boolean {
  if (input.audit && input.currentAllowed !== input.teamAllowed)
    input.onDifference?.({
      currentAllowed: input.currentAllowed,
      teamAllowed: input.teamAllowed,
    })
  return input.enforce ? input.teamAllowed : input.currentAllowed
}
