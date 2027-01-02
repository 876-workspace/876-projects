import type { NextFunction, Request, RequestHandler, Response } from 'express'
import { defaultCapabilities } from '@876/projects/agent-authority'
import type { HumanPrincipal } from '@876/projects/teams'

import { prisma } from '../../db/index.js'
import {
  NO_NAME_ACCESS,
  type NameAccess,
} from '../../platform/activity-names.js'
import { isOperatorRead } from '../../http/authority.js'
import {
  getError,
  type ProjectsErrorCode,
  type ProjectsError,
} from '../../http/errors.js'
import { isAgentRequest } from '../../http/person-attestation.js'
import { sendProjectsError, toClientError } from '../../http/result.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import {
  loadCoreTeamPeople,
  type CoreTeamPerson,
} from '../../platform/team-identity.js'
import {
  rosterPersonWhere,
  strongestRosterRole,
  validRosterRole,
  WRITABLE_ROSTER_ROLES,
} from '../projects/project-roster.js'
import {
  canEditTeamIssue,
  canReadTeamIssue,
  listReadableTeamIds,
  loadTeamAccess,
  type TeamAccess,
  TeamOperationError,
} from '../teams/index.js'
import * as tenants from '../tenants/index.js'

/** Where the resolved access actor for the current request is memoized. */
export const RESOLVED_PROJECT_ACTOR = 'resolvedProjectActor'
/** Where the precomputed organization-level accessible project scope is memoized. */
export const PROJECT_ACCESS_SCOPE = 'projectAccessScope'
/** Organization-level Docs/knowledge readable project IDs on `res.locals`. */
export const READABLE_DOCS_PROJECT_IDS = 'readableDocsProjectIds'
/** Organization-level Docs/knowledge editable project IDs on `res.locals`. */
export const EDITABLE_DOCS_PROJECT_IDS = 'editableDocsProjectIds'
/** Attested user ID from a service caller's membership header (never attests a person for D02). */
export const ATTESTED_DOCS_USER_ID = 'attestedDocsUserId'

const ADMIN_ORG_ROLES = new Set([
  'super-admin',
  'super_admin',
  'superadmin',
  'admin',
  'owner',
])

/** True when a Core organization role has org-wide admin authority (D11: admins see everything). */
export function isOrganizationAdminRole(
  role: string | null | undefined
): boolean {
  if (!role) return false
  return ADMIN_ORG_ROLES.has(role.trim().toLowerCase())
}

/**
 * Who is acting on a request. Only a signed-in person (`kind === 'person'`) can
 * mark something agreed, rejected, confirmed or reviewed (D02); an agent
 * proposes and observes. Project read/write access flows through the one access
 * function in this module for every actor.
 */
export type KnowledgeActor = {
  kind: 'person' | 'agent' | 'service'
  userId: string | null
  executionId: string | null
  /** The project a delegated worker credential is limited to. */
  delegatedProjectId: string | null
  /**
   * True for a delegated worker holding a capability beyond its role set
   * (a `--grant` launch): it reaches every project its launcher can reach,
   * never more, and acts with the launcher's Team access. It still never
   * reaches shared organization scope.
   */
  reachesLauncherProjects?: boolean
  /** Organization ID used to resolve Core directory identity when not already on the actor. */
  organizationId?: string | null
  /** Core membership ID when known. */
  membershipId?: string | null
  /** True for active organization admins (`super-admin` / `admin` / `owner`). */
  isAdmin?: boolean
  /** Core member type: `member` sees organization projects; `guest`/`unknown` sees only added projects. */
  memberType?: 'member' | 'guest' | 'unknown'
  /** Resolved Team principal for evaluating `ProjectTeam` grants. */
  teamPrincipal?: HumanPrincipal | null
  /** Launching person authority ceiling for an agent (agents never exceed their launcher). */
  launcher?: KnowledgeActor | null
  /** Operator-read inspection tier (GET only, no customer membership). */
  operatorRead?: boolean
  /** True when the caller is inactive or lacks Projects access (fail closed: hidden). */
  denied?: boolean
  /** Denied because the caller's own session names no person. */
  noPerson?: boolean
  /** Precomputed readable project IDs for organization-level reads, when active. */
  readableProjectIds?: ReadonlySet<string> | null
  /** Precomputed editable project IDs for organization-level writes, when active. */
  editableProjectIds?: ReadonlySet<string> | null
  /**
   * The user a service key attested with a verified membership. It applies
   * project membership (private projects, viewer roles, guest limits); it never
   * makes the actor a person, so it cannot agree, reject or review anything.
   */
  attestedUserId?: string | null
}

/** True when the actor names a person: a user, an attested user or a membership. */
function namesPerson(actor: KnowledgeActor): boolean {
  return Boolean(actor.userId || actor.attestedUserId || actor.membershipId)
}

/**
 * A service credential with no person, no agent and no precomputed scope
 * behind it (including operator-read). It has service authority; operator-read
 * callers still never write.
 */
export function isPlainService(actor: KnowledgeActor): boolean {
  return (
    !actor.denied &&
    actor.kind === 'service' &&
    !namesPerson(actor) &&
    !actor.readableProjectIds &&
    !actor.editableProjectIds
  )
}

/**
 * True when the actor (and, for an agent, its launching person) may read
 * shared organization records (`projectId = null`). Only plain services and
 * active organization members may; a missing or unresolved identity, a guest,
 * a denied person, a project-scoped worker and an agent with no launcher may
 * not. Callers pass an actor from `resolveProjectActor`.
 */
export function canReadSharedScope(
  actor: KnowledgeActor | null | undefined
): boolean {
  if (!actor || actor.denied || actor.delegatedProjectId) return false
  if (actor.kind === 'agent') return canReadSharedScope(actor.launcher)
  if (isPlainService(actor)) return true
  return actor.memberType === 'member'
}

/** The Team principal an actor acts with: its own, or a non-delegated agent's launcher's. */
export function effectiveTeamPrincipal(
  actor: KnowledgeActor | null | undefined
): HumanPrincipal | null {
  if (!actor) return null
  if (actor.teamPrincipal) return actor.teamPrincipal
  return actor.kind === 'agent' &&
    (!actor.delegatedProjectId || actor.reachesLauncherProjects)
    ? (actor.launcher?.teamPrincipal ?? null)
    : null
}

/** True when the actor, or a non-delegated agent's launcher, is an organization admin. */
export function isEffectiveAdmin(
  actor: KnowledgeActor | null | undefined
): boolean {
  if (!actor || actor.denied) return false
  if (actor.kind === 'agent') {
    return !actor.delegatedProjectId && isEffectiveAdmin(actor.launcher)
  }
  return Boolean(actor.isAdmin) && actor.memberType === 'member'
}

/**
 * Whose payments a caller may see: every account for an organization
 * administrator and for a plain service, else the accounts that the acting
 * person owns. An agent sees what its launcher does; a worker that is limited
 * to one project sees none.
 */
export function moneyViewerOf(actor: KnowledgeActor | null | undefined): {
  all: boolean
  userId: string | null
} {
  if (!actor || actor.denied) return { all: false, userId: null }
  if (isPlainService(actor) || isEffectiveAdmin(actor))
    return { all: true, userId: null }
  if (actor.kind === 'agent')
    return actor.delegatedProjectId
      ? { all: false, userId: null }
      : moneyViewerOf(actor.launcher)
  return { all: false, userId: actor.userId ?? actor.attestedUserId ?? null }
}

/**
 * The Team IDs whose team-only records (`projectId = null`, `teamId` set) the
 * actor may read, or `undefined` for no team filter (admins and plain
 * services). Anyone else without a Team principal reads no team-only rows.
 */
export async function readableTeamIdsFor(
  actor: KnowledgeActor | null | undefined
): Promise<string[] | undefined> {
  if (actor && (isPlainService(actor) || isEffectiveAdmin(actor)))
    return undefined
  const principal = effectiveTeamPrincipal(actor)
  return principal ? listReadableTeamIds(principal) : []
}

/** The records this request may be told the names of. */
export function recordNameAccess(
  req: Request,
  res: Response,
  organizationId: string
): NameAccess {
  return async () => {
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return NO_NAME_ACCESS()
    const actor = await resolveProjectActor(req, res, tenant.id)
    if (isPlainService(actor)) return {}
    const scope = await getAccessibleProjectScope(tenant.id, actor)
    return {
      projectIds: scope.unrestricted ? undefined : [...scope.readableIds],
      teamIds: await readableTeamIdsFor(actor),
    }
  }
}

/** Whether the caller is a session that names no person. */
const namesNoPerson = (actor: KnowledgeActor): boolean =>
  actor.kind === 'agent' && actor.launcher?.noPerson === true

/** Answers an access failure thrown while resolving the caller; false when it is not one. */
export function sendAccessFailure(res: Response, error: unknown): boolean {
  if (error instanceof SessionIdentityUnavailable) {
    sendProjectsError(res, 'projects/identity-unavailable')
    return true
  }
  if (error instanceof TeamOperationError) {
    sendProjectsError(res, error.code)
    return true
  }
  return false
}

export type ProjectScope = {
  tenantId: string
  projectId: string
  projectKey: string
}

export type ProjectAccessRow = {
  id: string
  tenantId: string
  visibility: string
}

export type ProjectAccessDecision =
  | {
      allowed: true
      canWrite: boolean
      source: 'service' | 'admin' | 'roster' | 'team' | 'organization' | 'agent'
    }
  | {
      allowed: false
      reason: 'not-found' | 'forbidden'
      error: ProjectsError
    }

export type AccessibleProjectScope = {
  unrestricted: boolean
  readableIds: Set<string>
  writableIds: Set<string>
  hiddenIds: string[]
  /** The Team rules read to resolve this scope, for a caller that needs them. */
  teamAccess?: TeamAccess
}

function routeParam(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null
  return typeof value === 'string' && value.length > 0 ? value : null
}

function buildTeamPrincipal(
  tenantId: string,
  person: CoreTeamPerson
): HumanPrincipal {
  return {
    kind: 'human',
    tenantId,
    membershipId: person.membershipId,
    activeMembership: person.status === 'active',
    activeAppAssignment: person.projectsAccess,
    memberType: person.memberType,
    permissions: person.permissions,
  }
}

function personToIdentity(
  tenantId: string | null,
  person: CoreTeamPerson
): Pick<
  KnowledgeActor,
  'membershipId' | 'isAdmin' | 'memberType' | 'teamPrincipal' | 'denied'
> {
  if (person.status !== 'active' || !person.projectsAccess) {
    return {
      membershipId: person.membershipId,
      isAdmin: false,
      memberType: 'unknown',
      teamPrincipal: null,
      denied: true,
    }
  }
  const memberType = person.memberType
  const isAdmin =
    memberType === 'member' && isOrganizationAdminRole(person.organizationRole)
  return {
    membershipId: person.membershipId,
    isAdmin,
    memberType,
    teamPrincipal: tenantId ? buildTeamPrincipal(tenantId, person) : null,
    denied: false,
  }
}

function sessionToDirectIdentity(
  tenantId: string | null,
  session: NonNullable<ReturnType<typeof getSessionPrincipal>>
): Pick<
  KnowledgeActor,
  'membershipId' | 'isAdmin' | 'memberType' | 'teamPrincipal' | 'denied'
> | null {
  if (
    session.memberType === undefined ||
    session.organizationRole === undefined
  )
    return null
  const memberType = session.memberType
  const isAdmin =
    memberType === 'member' && isOrganizationAdminRole(session.organizationRole)
  if (!isAdmin && session.membershipId === undefined) return null
  return {
    membershipId: session.membershipId ?? null,
    isAdmin,
    memberType,
    teamPrincipal:
      tenantId && session.membershipId
        ? {
            kind: 'human',
            tenantId,
            membershipId: session.membershipId,
            activeMembership: true,
            activeAppAssignment: true,
            memberType,
            permissions: session.permissions,
          }
        : null,
    denied: false,
  }
}

/**
 * Synchronous actor view from the request. When `resolveProjectActor` has
 * already run on this request (via route middleware), returns the fully
 * resolved identity (admin, memberType, membershipId, teamPrincipal, launcher).
 */
export function actorFromRequest(
  req: Request,
  res: Response,
  readableProjectIds: ReadonlySet<string> | null = null,
  editableProjectIds: ReadonlySet<string> | null = null,
  attestedUserId: string | null = null
): KnowledgeActor {
  const scopeSets = {
    ...(readableProjectIds ? { readableProjectIds } : {}),
    ...(editableProjectIds ? { editableProjectIds } : {}),
  }
  const locals = res.locals as Record<string, unknown>
  const cached = locals[RESOLVED_PROJECT_ACTOR] as KnowledgeActor | undefined
  if (cached) {
    return {
      ...cached,
      ...scopeSets,
      ...(attestedUserId && !cached.attestedUserId ? { attestedUserId } : {}),
    }
  }
  const organizationId = routeParam(req.params?.organizationId)
  const delegation = res.locals.projectsDelegation as
    | {
        executionId?: string
        claims?: {
          projectId?: string | null
          runId?: string | null
          launchedByUserId?: string | null
          scopeRole?: string | null
          capabilities?: string[] | null
        }
      }
    | undefined
  if (delegation) {
    return {
      kind: 'agent',
      userId: null,
      executionId: delegation.executionId ?? null,
      delegatedProjectId: delegation.claims?.projectId ?? null,
      organizationId,
      ...scopeSets,
    }
  }
  const session = getSessionPrincipal(res)
  if (session) {
    if (!organizationId || session.organizationId !== organizationId) {
      return {
        kind: 'person',
        userId: session.userId,
        executionId: null,
        delegatedProjectId: null,
        organizationId,
        membershipId: null,
        isAdmin: false,
        memberType: 'unknown',
        teamPrincipal: null,
        denied: true,
        ...scopeSets,
      }
    }
    const direct = sessionToDirectIdentity(null, session)
    return {
      kind: 'person',
      userId: session.userId,
      executionId: null,
      delegatedProjectId: null,
      organizationId,
      ...(direct ?? {}),
      ...scopeSets,
    }
  }
  if (isOperatorRead(req, res)) {
    return {
      kind: 'service',
      userId: null,
      executionId: null,
      delegatedProjectId: null,
      organizationId,
      operatorRead: true,
      ...scopeSets,
    }
  }
  const agent = isAgentRequest(req, res)
  const executionId = agent
    ? req.header('x-issue-actor-id')?.trim() ||
      req.header('x-876-agent-session')?.trim() ||
      null
    : null
  const headerMembershipId = req.header('x-actor-membership-id')?.trim() || null
  const headerUserId =
    !agent && res.locals.projectsAuth?.role === 'service'
      ? req.header('x-actor-user-id')?.trim() || null
      : null
  return {
    kind: agent ? 'agent' : 'service',
    userId: null,
    executionId,
    delegatedProjectId: null,
    organizationId,
    ...(headerMembershipId ? { membershipId: headerMembershipId } : {}),
    ...scopeSets,
    ...(attestedUserId
      ? { attestedUserId }
      : headerUserId
        ? { attestedUserId: headerUserId }
        : {}),
  }
}

async function resolvePersonFromDirectory(
  organizationId: string,
  tenantId: string | null,
  lookup: { userId?: string | null; membershipId?: string | null }
): Promise<{ person: CoreTeamPerson | null; peopleCount: number }> {
  const people = await loadCoreTeamPeople(organizationId)
  const matches = lookup.userId
    ? people.filter((person) => person.userId === lookup.userId)
    : lookup.membershipId
      ? people.filter((person) => person.membershipId === lookup.membershipId)
      : []
  if (matches.length !== 1) return { person: null, peopleCount: people.length }
  return { person: matches[0]!, peopleCount: people.length }
}

/** Whether a person is an active member with access to Projects. */
export async function isProjectsMember(
  organizationId: string,
  userId: string
): Promise<boolean> {
  const { person } = await resolvePersonFromDirectory(organizationId, null, {
    userId,
  })
  return person !== null && !personToIdentity(null, person).denied
}

/**
 * Resolves the launcher person's authority ceiling for an agent or Execution.
 * Ordinary sessions inherit the person's authority. A delegated credential
 * can also use its Execution's Run project as a scope fallback.
 */
async function resolveAgentLauncher(
  organizationId: string,
  tenantId: string | null,
  options: {
    executionId?: string | null
    explicitSessionHeader?: boolean
    launcherUserId?: string | null
    launcherMembershipId?: string | null
    scopeToRunProject?: boolean
  }
): Promise<{
  delegatedProjectId: string | null
  launcher: KnowledgeActor | null
}> {
  let delegatedProjectId: string | null = null
  let launcherUserId = options.launcherUserId ?? null
  const launcherMembershipId = options.launcherMembershipId ?? null

  const deniedLauncher = (
    noPerson = false
  ): {
    delegatedProjectId: null
    launcher: KnowledgeActor
  } => ({
    delegatedProjectId: null,
    launcher: {
      kind: 'service',
      userId: null,
      attestedUserId: launcherUserId,
      membershipId: launcherMembershipId,
      executionId: null,
      delegatedProjectId: null,
      organizationId,
      denied: true,
      ...(noPerson ? { noPerson } : {}),
    },
  })

  if (options.executionId) {
    const execution = tenantId
      ? await prisma.execution.findFirst({
          where: { tenantId, id: options.executionId },
          select: {
            personUserId: true,
            run: { select: { projectId: true, createdByUserId: true } },
          },
        })
      : null
    if (execution) {
      if (options.scopeToRunProject) {
        delegatedProjectId = execution.run?.projectId ?? null
        // A delegated worker stays on its Run's Project. Without a person
        // the creator of the Run still limits it there: a launcher without a
        // signed claim only refuses, so this gives the worker nothing.
        launcherUserId ??=
          execution.personUserId ?? execution.run?.createdByUserId ?? null
      } else if (!launcherUserId && !launcherMembershipId) {
        launcherUserId = execution.personUserId
        if (!launcherUserId) return deniedLauncher(true)
      }
    } else if (options.explicitSessionHeader) {
      // An explicit x-876-agent-session that is not in this tenant: fail closed,
      // whatever launcher headers came with it.
      return deniedLauncher()
    }
  }

  if (!launcherUserId && !launcherMembershipId) {
    return { delegatedProjectId, launcher: null }
  }

  const { person } = await resolvePersonFromDirectory(
    organizationId,
    tenantId,
    { userId: launcherUserId, membershipId: launcherMembershipId }
  )
  if (!person) return { ...deniedLauncher(), delegatedProjectId }
  return {
    delegatedProjectId,
    launcher: {
      kind: 'service',
      userId: null,
      attestedUserId: person.userId,
      executionId: null,
      delegatedProjectId: null,
      organizationId,
      ...personToIdentity(tenantId, person),
    },
  }
}

/**
 * Resolves and memoizes the complete access identity for the current HTTP
 * request. Consults Core directory at most once per request, and skips it
 * entirely for `operator-read`, plain service calls, and sessions that already
 * carry verified `membershipId`/`organizationRole`/`memberType`.
 */
export async function resolveProjectActor(
  req: Request,
  res: Response,
  resolvedTenantId?: string | null
): Promise<KnowledgeActor> {
  const locals = res.locals as Record<string, unknown>
  const cached = locals[RESOLVED_PROJECT_ACTOR] as KnowledgeActor | undefined
  if (
    cached &&
    (!resolvedTenantId || cached.teamPrincipal || !cached.membershipId)
  ) {
    return cached
  }

  const organizationId = routeParam(req.params?.organizationId)
  let memoTenantId: string | null | undefined = resolvedTenantId
  const getTenantId = async (): Promise<string | null> => {
    if (memoTenantId !== undefined) return memoTenantId
    memoTenantId = organizationId
      ? ((await tenants.resolveTenant(organizationId))?.id ?? null)
      : null
    return memoTenantId
  }

  // 1. Delegated worker (Bearer pjdt_...)
  const delegation = res.locals.projectsDelegation as
    | {
        executionId?: string
        claims?: {
          projectId?: string | null
          runId?: string | null
          launchedByUserId?: string | null
          scopeRole?: string | null
          executionRole?: string | null
          capabilities?: string[] | null
        }
      }
    | undefined
  if (delegation) {
    const tenantId = await getTenantId()
    let delegatedProjectId = delegation.claims?.projectId ?? null
    let launcher: KnowledgeActor | null = null
    if (organizationId && delegation.claims?.launchedByUserId) {
      const inherited = await resolveAgentLauncher(organizationId, tenantId, {
        launcherUserId: delegation.claims.launchedByUserId,
      })
      launcher = inherited.launcher
    }
    if (
      (!delegatedProjectId || !launcher) &&
      delegation.executionId &&
      tenantId
    ) {
      const inherited = await resolveAgentLauncher(
        organizationId ?? '',
        tenantId,
        {
          executionId: delegation.executionId,
          scopeToRunProject: true,
        }
      )
      if (!delegatedProjectId) delegatedProjectId = inherited.delegatedProjectId
      if (!launcher) launcher = inherited.launcher
    }
    const grantedCapabilities = delegation.claims?.capabilities
    const roleCapabilities: readonly string[] = defaultCapabilities(
      delegation.claims?.scopeRole === 'orchestrator'
        ? 'orchestrator'
        : 'worker',
      delegation.claims?.executionRole
    )
    const actor: KnowledgeActor = {
      kind: 'agent',
      userId: null,
      executionId: delegation.executionId ?? null,
      delegatedProjectId,
      organizationId,
      launcher,
      ...(launcher &&
      !launcher.denied &&
      delegation.claims?.launchedByUserId &&
      Array.isArray(grantedCapabilities) &&
      grantedCapabilities.some(
        (capability) => !roleCapabilities.includes(capability)
      )
        ? { reachesLauncherProjects: true }
        : {}),
    }
    locals[RESOLVED_PROJECT_ACTOR] = actor
    return actor
  }

  // 2. Verified human session (direct Bearer or attested x-actor-session-token).
  // Checked BEFORE operator-read so an operator-read caller attesting a restricted
  // human session enforces that person's scope; mismatched/missing org fails closed.
  const session = getSessionPrincipal(res)
  if (session) {
    if (!organizationId || session.organizationId !== organizationId) {
      const actor: KnowledgeActor = {
        kind: 'person',
        userId: session.userId,
        executionId: null,
        delegatedProjectId: null,
        organizationId,
        membershipId: null,
        isAdmin: false,
        memberType: 'unknown',
        teamPrincipal: null,
        denied: true,
      }
      locals[RESOLVED_PROJECT_ACTOR] = actor
      return actor
    }
    const tenantId = await getTenantId()
    const direct = sessionToDirectIdentity(tenantId, session)
    if (direct) {
      const actor: KnowledgeActor = {
        kind: 'person',
        userId: session.userId,
        executionId: null,
        delegatedProjectId: null,
        organizationId,
        ...direct,
      }
      locals[RESOLVED_PROJECT_ACTOR] = actor
      locals[ATTESTED_DOCS_USER_ID] = session.userId
      return actor
    }
    const { person } = await resolvePersonFromDirectory(
      organizationId,
      tenantId,
      { userId: session.userId }
    )
    const identity = person
      ? personToIdentity(tenantId, person)
      : {
          membershipId: null,
          isAdmin: false,
          memberType: 'unknown' as const,
          teamPrincipal: null,
          denied: true,
        }
    const actor: KnowledgeActor = {
      kind: 'person',
      userId: session.userId,
      executionId: null,
      delegatedProjectId: null,
      organizationId,
      ...identity,
    }
    locals[RESOLVED_PROJECT_ACTOR] = actor
    locals[ATTESTED_DOCS_USER_ID] = session.userId
    return actor
  }

  // 3. Operator-read inspection tier (never consults customer directory)
  if (isOperatorRead(req, res)) {
    const actor: KnowledgeActor = {
      kind: 'service',
      userId: null,
      executionId: null,
      delegatedProjectId: null,
      organizationId,
      operatorRead: true,
    }
    locals[RESOLVED_PROJECT_ACTOR] = actor
    return actor
  }

  // 4. Non-delegated agent caller on a service credential (inherits launcher authority)
  if (isAgentRequest(req, res)) {
    const tenantId = await getTenantId()
    const explicitSessionHeader = Boolean(
      req.header('x-876-agent-session')?.trim()
    )
    const executionId =
      req.header('x-876-agent-session')?.trim() ||
      req.header('x-issue-actor-id')?.trim() ||
      null
    const launcherUserId = req.header('x-actor-user-id')?.trim() || null
    const launcherMembershipId =
      req.header('x-actor-membership-id')?.trim() || null
    const inherited = organizationId
      ? await resolveAgentLauncher(organizationId, tenantId, {
          executionId,
          explicitSessionHeader,
          launcherUserId,
          launcherMembershipId,
        })
      : { delegatedProjectId: null, launcher: null }
    const actor: KnowledgeActor = {
      kind: 'agent',
      userId: null,
      executionId,
      delegatedProjectId: null,
      organizationId,
      launcher: inherited.launcher,
    }
    locals[RESOLVED_PROJECT_ACTOR] = actor
    return actor
  }

  // 5. Service credential attesting a person via x-actor-membership-id
  const membershipId = req.header('x-actor-membership-id')?.trim()
  if (membershipId && organizationId) {
    const tenantId = await getTenantId()
    const { person } = await resolvePersonFromDirectory(
      organizationId,
      tenantId,
      { membershipId }
    )
    if (!person || person.status !== 'active' || !person.projectsAccess) {
      throw new SessionIdentityUnavailable()
    }
    const actor: KnowledgeActor = {
      kind: 'service',
      userId: null,
      attestedUserId: person.userId,
      executionId: null,
      delegatedProjectId: null,
      organizationId,
      ...personToIdentity(tenantId, person),
    }
    locals[RESOLVED_PROJECT_ACTOR] = actor
    locals[ATTESTED_DOCS_USER_ID] = person.userId
    return actor
  }

  // 6. Plain service credential (no person, no agent, no membership header)
  const actor: KnowledgeActor = {
    kind: 'service',
    userId: null,
    executionId: null,
    delegatedProjectId: null,
    organizationId,
  }
  locals[RESOLVED_PROJECT_ACTOR] = actor
  return actor
}

export async function ensureDirectoryIdentity(
  tenantId: string,
  actor: KnowledgeActor
): Promise<KnowledgeActor> {
  if (
    actor.denied ||
    actor.operatorRead ||
    actor.kind === 'agent' ||
    !namesPerson(actor)
  ) {
    return actor
  }
  if (actor.memberType !== undefined) {
    if (!actor.teamPrincipal && actor.membershipId) {
      return {
        ...actor,
        teamPrincipal: {
          kind: 'human',
          tenantId,
          membershipId: actor.membershipId,
          activeMembership: true,
          activeAppAssignment: true,
          memberType: actor.memberType,
          permissions: [],
        },
      }
    }
    return actor
  }
  const orgId =
    actor.organizationId ??
    (
      await prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { organizationId: true },
      })
    )?.organizationId ??
    null
  if (!orgId) {
    return { ...actor, isAdmin: false, memberType: 'unknown', denied: true }
  }
  const { person } = await resolvePersonFromDirectory(orgId, tenantId, {
    userId: actor.userId ?? actor.attestedUserId,
    membershipId: actor.membershipId,
  })
  if (!person) {
    return {
      ...actor,
      organizationId: orgId,
      isAdmin: false,
      memberType: 'unknown',
      denied: true,
    }
  }
  return {
    ...actor,
    organizationId: orgId,
    ...(actor.kind === 'service' ? { attestedUserId: person.userId } : {}),
    ...personToIdentity(tenantId, person),
  }
}

type TeamEvalCache = {
  read: Map<string, boolean>
  edit: Map<string, boolean>
  /** Answers without a read of its own when it knows the Team. */
  loaded?: TeamAccess
}

async function evalTeamRead(
  principal: HumanPrincipal,
  teamId: string,
  cache?: TeamEvalCache
): Promise<boolean> {
  if (cache?.read.has(teamId)) return cache.read.get(teamId)!
  const allowed =
    cache?.loaded?.canRead(teamId) ??
    (await canReadTeamIssue(principal, teamId))
  cache?.read.set(teamId, allowed)
  return allowed
}

async function evalTeamEdit(
  principal: HumanPrincipal,
  teamId: string,
  cache?: TeamEvalCache
): Promise<boolean> {
  if (cache?.edit.has(teamId)) return cache.edit.get(teamId)!
  const allowed =
    cache?.loaded?.canEdit(teamId) ??
    (await canEditTeamIssue(principal, teamId))
  cache?.edit.set(teamId, allowed)
  return allowed
}

async function evaluateResolvedProjectAccess(
  project: ProjectAccessRow,
  actor: KnowledgeActor,
  access: 'read' | 'write',
  options: {
    notFoundCode?: ProjectsErrorCode
    rosterRole?: string | null | undefined
    teamIds?: readonly string[]
    teamCache?: TeamEvalCache
    computeCanWrite?: boolean
  } = {}
): Promise<ProjectAccessDecision> {
  const notFound = getError(
    options.notFoundCode ?? 'projects/project-not-found'
  )
  const forbidden = getError('projects/forbidden')

  if (actor.denied) {
    return { allowed: false, reason: 'not-found', error: notFound }
  }

  // A delegated worker is bound to its project and never exceeds its launcher.
  if (actor.delegatedProjectId) {
    if (actor.delegatedProjectId !== project.id) {
      if (!actor.reachesLauncherProjects || !actor.launcher)
        return { allowed: false, reason: 'not-found', error: notFound }
      const ceiling = await evaluateProjectAccess(
        project,
        actor.launcher,
        access,
        options
      )
      if (!ceiling.allowed) return ceiling
      return { allowed: true, canWrite: ceiling.canWrite, source: 'agent' }
    }
    if (actor.launcher) {
      const ceiling = await evaluateProjectAccess(
        project,
        actor.launcher,
        access,
        options
      )
      if (!ceiling.allowed) return ceiling
      return { allowed: true, canWrite: ceiling.canWrite, source: 'agent' }
    }
    return { allowed: true, canWrite: true, source: 'agent' }
  }

  // Non-project-scoped agent: inherits launcher authority; never reads private projects without a launcher.
  if (actor.kind === 'agent') {
    if (actor.launcher) {
      return evaluateProjectAccess(project, actor.launcher, access, options)
    }
    if (project.visibility === 'private') {
      return { allowed: false, reason: 'not-found', error: notFound }
    }
    return { allowed: true, canWrite: true, source: 'agent' }
  }

  // Precomputed scope sets (if caller already constrained scope).
  if (actor.readableProjectIds && !actor.readableProjectIds.has(project.id)) {
    return { allowed: false, reason: 'not-found', error: notFound }
  }
  if (
    access === 'write' &&
    actor.editableProjectIds &&
    !actor.editableProjectIds.has(project.id)
  ) {
    return { allowed: false, reason: 'forbidden', error: forbidden }
  }

  // Service or operator-read with no person behind it.
  if (actor.kind === 'service' && !namesPerson(actor)) {
    if (actor.operatorRead && access === 'write') {
      return { allowed: false, reason: 'forbidden', error: forbidden }
    }
    return {
      allowed: true,
      canWrite: !actor.operatorRead,
      source: 'service',
    }
  }

  const memberType = actor.memberType ?? 'unknown'

  // D11: Organization admins see (and can manage) every project.
  if (actor.isAdmin && memberType === 'member') {
    return { allowed: true, canWrite: true, source: 'admin' }
  }

  // Direct roster membership (`ProjectMember`, unified from ProjectCollaborator).
  // Only canonical roster roles grant access; missing/unknown roles fail closed.
  let rosterRole: string | null = null
  if (options.rosterRole !== undefined) {
    rosterRole = validRosterRole(options.rosterRole)
  } else {
    const keys = rosterPersonWhere({
      userId: actor.userId ?? actor.attestedUserId,
      membershipId: actor.membershipId,
    })
    if (keys.length > 0) {
      const rows = await prisma.projectMember.findMany({
        where: { tenantId: project.tenantId, projectId: project.id, OR: keys },
        select: { role: true },
      })
      rosterRole = strongestRosterRole(rows.map((row) => row.role))
    }
  }

  if (rosterRole !== null) {
    const canWrite = WRITABLE_ROSTER_ROLES.has(rosterRole)
    if (access === 'write' && !canWrite) {
      return { allowed: false, reason: 'forbidden', error: forbidden }
    }
    return { allowed: true, canWrite, source: 'roster' }
  }

  // `ProjectTeam` grants through an active team membership.
  const teamIds =
    options.teamIds ??
    (
      await prisma.projectTeam.findMany({
        where: { tenantId: project.tenantId, projectId: project.id },
        select: { teamId: true },
        orderBy: { teamId: 'asc' },
      })
    ).map((row) => row.teamId)

  if (teamIds.length > 0 && actor.teamPrincipal) {
    // Active team membership (`canReadTeamIssue` + `canEditTeamIssue`) grants
    // read + write even on private projects and for guests on teams with
    // `allowGuests: true`.
    const needEditCheck =
      access === 'write' ||
      Boolean(options.computeCanWrite) ||
      project.visibility === 'private' ||
      memberType !== 'member'
    let hasTeamGrant = false
    let anyTeamReadable = false
    for (const teamId of teamIds) {
      const readable = await evalTeamRead(
        actor.teamPrincipal,
        teamId,
        options.teamCache
      )
      if (!readable) continue
      anyTeamReadable = true
      if (!needEditCheck) break
      if (await evalTeamEdit(actor.teamPrincipal, teamId, options.teamCache)) {
        hasTeamGrant = true
        break
      }
    }
    if (hasTeamGrant) {
      return { allowed: true, canWrite: true, source: 'team' }
    }

    // Without active team membership: private projects and guests are hidden.
    if (project.visibility === 'private' || memberType !== 'member') {
      return { allowed: false, reason: 'not-found', error: notFound }
    }

    // Organization-visible project with attached teams: a non-member may read
    // when at least one attached team is readable, but cannot write unless added.
    if (!anyTeamReadable) {
      return { allowed: false, reason: 'not-found', error: notFound }
    }
    if (access === 'write') {
      return { allowed: false, reason: 'forbidden', error: forbidden }
    }
    return { allowed: true, canWrite: false, source: 'organization' }
  }

  // No roster row and no team grant: private projects and guests are hidden (D11).
  if (project.visibility === 'private' || memberType !== 'member') {
    return { allowed: false, reason: 'not-found', error: notFound }
  }

  // D11: Organization members see organization projects.
  return { allowed: true, canWrite: true, source: 'organization' }
}

/**
 * THE ONE ACCESS FUNCTION for reading and writing a project.
 *
 * Project visibility (`organization` | `private`), the unified roster
 * (`ProjectMember`: `lead`, `editor`, `viewer`), `ProjectTeam` grants,
 * organization admin/member/guest roles (D11), and agent/worker authority all
 * feed this single decision. Hidden projects always appear as not found, never
 * as a locked name.
 */
export async function evaluateProjectAccess(
  project: ProjectAccessRow,
  actor: KnowledgeActor,
  access: 'read' | 'write' = 'read',
  options: {
    notFoundCode?: ProjectsErrorCode
    rosterRole?: string | null | undefined
    teamIds?: readonly string[]
    teamCache?: TeamEvalCache
  } = {}
): Promise<ProjectAccessDecision> {
  const resolved = await ensureDirectoryIdentity(project.tenantId, actor)
  return evaluateResolvedProjectAccess(project, resolved, access, options)
}

export async function canReadProject(
  project: ProjectAccessRow,
  actor: KnowledgeActor
): Promise<boolean> {
  const decision = await evaluateProjectAccess(project, actor, 'read')
  return decision.allowed
}

export async function canWriteProject(
  project: ProjectAccessRow,
  actor: KnowledgeActor
): Promise<{ ok: true } | { ok: false; error: ProjectsError }> {
  const decision = await evaluateProjectAccess(project, actor, 'write')
  return decision.allowed ? { ok: true } : { ok: false, error: decision.error }
}

/**
 * Evaluates a launching person's or actor's live project ceiling so agents
 * inherit the authority of the person that launched them, never more.
 */
export async function evaluateLauncherProjectCeiling(
  organizationId: string,
  tenantId: string,
  projectId: string,
  launcher: KnowledgeActor | { userId: string },
  access: 'read' | 'write'
): Promise<ProjectAccessDecision> {
  const notFound = getError('projects/project-not-found')
  const project = await prisma.project.findFirst({
    where: { tenantId, id: projectId },
    select: { id: true, tenantId: true, visibility: true },
  })
  if (!project) {
    return { allowed: false, reason: 'not-found', error: notFound }
  }
  if ('kind' in launcher)
    return evaluateProjectAccess(project, launcher, access)
  const inherited = await resolveAgentLauncher(organizationId, tenantId, {
    launcherUserId: launcher.userId,
  })
  if (!inherited.launcher) {
    return { allowed: false, reason: 'not-found', error: notFound }
  }
  return evaluateProjectAccess(project, inherited.launcher, access)
}

export type ProjectScopeOptions = {
  /**
   * Reads every Team rule beside the Project reads, instead of one Team after
   * another, and returns them as `teamAccess`. For a read that needs them too.
   */
  loadTeams?: boolean
}

/**
 * Computes the readable, writable and hidden project sets for an entire tenant
 * in fixed query count (projects + roster rows + project teams) using the one
 * access function. Used by every list, search, export, docs system-map,
 * notification, graph, and MCP read surface.
 */
export async function getAccessibleProjectScope(
  tenantId: string,
  actor: KnowledgeActor,
  options: ProjectScopeOptions = {}
): Promise<AccessibleProjectScope> {
  const resolved = await ensureDirectoryIdentity(tenantId, actor)

  const isUnrestrictedAdmin =
    !resolved.denied &&
    resolved.kind !== 'agent' &&
    Boolean(resolved.isAdmin) &&
    resolved.memberType === 'member' &&
    !resolved.readableProjectIds &&
    !resolved.editableProjectIds

  if (isPlainService(resolved) || isUnrestrictedAdmin) {
    return {
      unrestricted: true,
      readableIds: new Set(),
      writableIds: new Set(),
      hiddenIds: [],
    }
  }

  const readAllProjects = () =>
    prisma.project.findMany({
      where: { tenantId },
      select: { id: true, tenantId: true, visibility: true },
    })

  const resolvedLauncher =
    resolved.kind === 'agent' && resolved.launcher
      ? await ensureDirectoryIdentity(tenantId, resolved.launcher)
      : null
  const evalActor =
    resolvedLauncher !== null
      ? { ...resolved, launcher: resolvedLauncher }
      : resolved

  if (resolved.denied || resolvedLauncher?.denied) {
    return {
      unrestricted: false,
      readableIds: new Set(),
      writableIds: new Set(),
      hiddenIds: (await readAllProjects()).map((project) => project.id),
    }
  }

  const rosterSubject = resolvedLauncher ?? resolved
  const rosterUserId =
    rosterSubject.userId ?? rosterSubject.attestedUserId ?? null
  const keys = rosterPersonWhere({
    userId: rosterUserId,
    membershipId: rosterSubject.membershipId,
  })

  const principal = options.loadTeams
    ? (evalActor.teamPrincipal ?? evalActor.launcher?.teamPrincipal)
    : undefined
  const [allProjects, rosterRows, projectTeams, teamAccess] = await Promise.all(
    [
      readAllProjects(),
      keys.length > 0
        ? prisma.projectMember.findMany({
            where: { tenantId, OR: keys },
            select: { projectId: true, role: true },
          })
        : [],
      prisma.projectTeam.findMany({
        where: { tenantId },
        select: { projectId: true, teamId: true },
        orderBy: [{ projectId: 'asc' }, { teamId: 'asc' }],
      }),
      principal ? loadTeamAccess(principal) : undefined,
    ]
  )

  const rolesByProject = new Map<string, string[]>()
  for (const row of rosterRows) {
    const roles = rolesByProject.get(row.projectId)
    if (roles) roles.push(row.role)
    else rolesByProject.set(row.projectId, [row.role])
  }
  const teamsByProject = new Map<string, string[]>()
  for (const row of projectTeams) {
    const list = teamsByProject.get(row.projectId)
    if (list) list.push(row.teamId)
    else teamsByProject.set(row.projectId, [row.teamId])
  }

  const teamCache: TeamEvalCache = {
    read: new Map(),
    edit: new Map(),
    loaded: teamAccess,
  }
  const readableIds = new Set<string>()
  const writableIds = new Set<string>()
  const hiddenIds: string[] = []

  for (const project of allProjects) {
    const decision = await evaluateResolvedProjectAccess(
      project,
      evalActor,
      'read',
      {
        rosterRole: strongestRosterRole(rolesByProject.get(project.id) ?? []),
        teamIds: teamsByProject.get(project.id) ?? [],
        teamCache,
        computeCanWrite: true,
      }
    )
    if (decision.allowed) {
      readableIds.add(project.id)
      if (decision.canWrite) writableIds.add(project.id)
    } else {
      hiddenIds.push(project.id)
    }
  }

  return {
    unrestricted: false,
    readableIds,
    writableIds,
    hiddenIds,
    ...(teamAccess ? { teamAccess } : {}),
  }
}

/** Projects the actor may not read, to leave out of organization-wide lists. */
export async function hiddenProjectIds(
  tenantId: string,
  actor: KnowledgeActor
): Promise<string[]> {
  const scope = await getAccessibleProjectScope(tenantId, actor)
  return scope.hiddenIds
}

/**
 * Shared (organization-wide) records belong to no project, so writing one needs
 * write access to every project in the organization and active `member` status
 * (guests, denied users, project-scoped workers, and agents launched by guests
 * or denied users are always refused, even in a 0-project organization).
 */
export async function canWriteSharedScope(
  tenantId: string,
  actor: KnowledgeActor
): Promise<{ ok: true } | { ok: false; error: ProjectsError }> {
  if (actor.delegatedProjectId || actor.operatorRead)
    return { ok: false, error: getError('projects/forbidden') }
  const resolved = await ensureDirectoryIdentity(tenantId, actor)
  const launcher =
    resolved.kind === 'agent' && resolved.launcher
      ? await ensureDirectoryIdentity(tenantId, resolved.launcher)
      : null
  if (!canReadSharedScope({ ...resolved, launcher }))
    return { ok: false, error: getError('projects/forbidden') }
  const scope = await getAccessibleProjectScope(tenantId, resolved)
  if (scope.unrestricted) return { ok: true }
  const all = await prisma.project.findMany({
    where: { tenantId },
    select: { id: true },
  })
  for (const project of all) {
    if (!scope.writableIds.has(project.id))
      return { ok: false, error: getError('projects/forbidden') }
  }
  return { ok: true }
}

export async function resolveProjectScope(
  organizationId: string,
  projectRef: string,
  actor: KnowledgeActor,
  access: 'read' | 'write' = 'read',
  options: { notFoundCode?: ProjectsErrorCode } = {}
): Promise<
  { scope: ProjectScope; error: null } | { scope: null; error: ProjectsError }
> {
  if (namesNoPerson(actor))
    return { scope: null, error: getError('agent-sessions/no-person') }
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { scope: null, error: getError('projects/tenant-not-found') }
  const { resolveProject } = await import('../projects/index.js')
  const project = await resolveProject(tenant.id, projectRef)
  const notFoundCode = options.notFoundCode ?? 'projects/project-not-found'
  if (!project) return { scope: null, error: getError(notFoundCode) }
  const decision = await evaluateProjectAccess(
    { id: project.id, tenantId: tenant.id, visibility: project.visibility },
    actor,
    access,
    { notFoundCode }
  )
  if (!decision.allowed) return { scope: null, error: decision.error }
  return {
    scope: {
      tenantId: tenant.id,
      projectId: project.id,
      projectKey: project.key,
    },
    error: null,
  }
}

/**
 * Route guard for `/projects/:projectId/...` (or record-derived) routes:
 * uses the one access function so private projects, guests, viewers, team
 * grants, admins, and agent credentials follow the same rule everywhere.
 * A hidden project always answers 404 not found, never 403 locked.
 */
export function requireProjectAccess(
  access: 'read' | 'write',
  /**
   * For a route with no `:projectId`: finds the project from the record the
   * route names. Without it, such a route is refused.
   */
  projectIdFor?: (
    req: Request,
    organizationId: string
  ) => Promise<string | null>,
  options: { notFoundCode?: ProjectsErrorCode } = {}
): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const organizationId = routeParam(req.params?.organizationId)
      const notFoundCode: ProjectsErrorCode =
        options.notFoundCode ?? 'projects/project-not-found'
      if (!organizationId) {
        const missing = getError(notFoundCode)
        return res.status(missing.httpStatus).json({
          data: null,
          error: toClientError(missing),
        })
      }
      const actor = await resolveProjectActor(req, res)
      // Plain service credentials already have service authority; let the
      // owning controller run validation and its one record lookup.
      if (isPlainService(actor)) {
        if (actor.operatorRead && access === 'write') {
          return sendProjectsError(res, 'projects/forbidden')
        }
        return next()
      }
      if (namesNoPerson(actor))
        return sendProjectsError(res, 'agent-sessions/no-person')
      const directProjectId = routeParam(req.params?.projectId)
      const projectId =
        directProjectId ??
        (projectIdFor ? await projectIdFor(req, organizationId) : null)
      // Fail closed: a project that cannot be resolved is never "no check".
      if (!projectId) {
        const missing = getError(notFoundCode)
        return res.status(missing.httpStatus).json({
          data: null,
          error: toClientError(missing),
        })
      }
      const resolved = await resolveProjectScope(
        organizationId,
        projectId,
        actor,
        access,
        { notFoundCode }
      )
      if (resolved.error) {
        return res.status(resolved.error.httpStatus).json({
          data: null,
          error: toClientError(resolved.error),
        })
      }
      next()
    } catch (error) {
      if (!sendAccessFailure(res, error)) next(error)
    }
  }
}

/** Whether this caller may write to a project other than the one the route names. */
export function projectWriteCheck(
  req: Request,
  res: Response,
  organizationId: string
): (projectId: string) => Promise<boolean> {
  return async (projectId) => {
    const actor = await resolveProjectActor(req, res)
    if (isPlainService(actor)) return !actor.operatorRead
    const access = await resolveProjectScope(
      organizationId,
      projectId,
      actor,
      'write'
    )
    return access.error === null
  }
}

/** Reads need read access; every other method needs write access. */
export function requireProjectAccessByMethod(
  req: Request,
  res: Response,
  next: NextFunction
) {
  return requireProjectAccess(
    req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write'
  )(req, res, next)
}

/** Same as `requireProjectAccess`, for a route that names a record, not a project. */
export function requireProjectAccessVia(
  projectIdFor: (
    req: Request,
    organizationId: string
  ) => Promise<string | null>,
  accessOverride?: 'read' | 'write',
  options: { notFoundCode?: ProjectsErrorCode } = {}
): RequestHandler {
  return (req, res, next) =>
    requireProjectAccess(
      accessOverride ??
        (req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write'),
      projectIdFor,
      options
    )(req, res, next)
}

/**
 * Organization-level route middleware: resolves the caller and attaches
 * `res.locals.projectAccessScope` (plus `readableDocsProjectIds` /
 * `editableDocsProjectIds` for Docs/glossary/behaviour routes).
 */
export function attachOrganizationProjectScope(
  options: ProjectScopeOptions = {}
): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const organizationId = routeParam(req.params?.organizationId)
      if (!organizationId) return next()
      // A plain service sees everything; it needs no tenant or directory lookup.
      const actor = await resolveProjectActor(req, res)
      if (isPlainService(actor)) {
        ;(res.locals as Record<string, unknown>)[PROJECT_ACCESS_SCOPE] = {
          unrestricted: true,
          readableIds: new Set<string>(),
          writableIds: new Set<string>(),
          hiddenIds: [],
        } satisfies AccessibleProjectScope
        return next()
      }
      const tenant = await tenants.resolveTenant(organizationId)
      if (!tenant) return next()
      const scope = await getAccessibleProjectScope(tenant.id, actor, options)
      const locals = res.locals as Record<string, unknown>
      locals[PROJECT_ACCESS_SCOPE] = scope
      if (!scope.unrestricted) {
        locals[READABLE_DOCS_PROJECT_IDS] = scope.readableIds
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          locals[EDITABLE_DOCS_PROJECT_IDS] = scope.writableIds
        }
      }
      next()
    } catch (error) {
      if (!sendAccessFailure(res, error)) next(error)
    }
  }
}

/** Which rows an organization list may return; applied inside the list query. */
export type ProjectListScope = {
  readableProjectIds: readonly string[]
  /** True when shared rows (`projectId = null`) are readable too. */
  allowShared: boolean
}

/** Prisma `where` fragment that keeps a `projectId` column inside a list scope. */
export function projectListWhere(scope: ProjectListScope | undefined) {
  if (!scope) return {}
  return {
    AND: [
      {
        OR: [
          { projectId: { in: [...scope.readableProjectIds] } },
          ...(scope.allowShared ? [{ projectId: null }] : []),
        ],
      },
    ],
  }
}

/**
 * The list scope for this request, or `undefined` when the caller may list
 * everything. Needs `attachOrganizationProjectScope` on the route.
 */
export async function requestProjectListScope(
  req: Request,
  res: Response
): Promise<ProjectListScope | undefined> {
  const scope = getRequestProjectAccessScope(res)
  if (!scope || scope.unrestricted) return undefined
  const actor = await resolveProjectActor(req, res)
  return {
    readableProjectIds: [...scope.readableIds],
    allowShared: canReadSharedScope(actor),
  }
}

export function getRequestProjectAccessScope(
  res: Response
): AccessibleProjectScope | null {
  return (
    ((res.locals as Record<string, unknown>)[PROJECT_ACCESS_SCOPE] as
      AccessibleProjectScope | undefined) ?? null
  )
}
