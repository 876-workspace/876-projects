import type { Request, Response, NextFunction, RequestHandler } from 'express'
import type { HumanPrincipal } from '@876/projects/teams'
import type { TeamAccessMode } from '@876/projects/teams'
import { Prisma } from '../../db/generated/prisma/client.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import {
  sendProjectsError,
  sendProjectsResult,
  sendProjectsList,
} from '../../http/result.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import {
  loadCoreTeamPeople,
  resolveTeamFlags,
  teamPrincipal,
  type CoreTeamPerson,
} from '../../platform/team-identity.js'
import * as tenants from '../tenants/index.js'
import * as service from './teams.service.js'
import * as repository from './teams.repository.js'
import { serializeTeam } from './teams.serializers.js'
import {
  createTeamSchema,
  createTeamGroupBindingSchema,
  updateTeamSchema,
  teamMemberInputSchema,
  listTeamsSchema,
  unbindTeamGroupSchema,
  updateTeamMemberSchema,
  teamHierarchyPreviewSchema,
  teamHierarchyChangeSchema,
} from './teams.schemas.js'
import type { TeamEntitlementResolver } from '@876/projects/providers'
import { readCoreGroupSnapshot } from '../../platform/core-groups.js'

type TeamContext = {
  principal: HumanPrincipal
  people: CoreTeamPerson[]
  organizationId: string
  flags: Set<import('@876/projects/teams').TeamFlag>
}
export const teamContext = (res: Response) =>
  res.locals.teamContext as TeamContext

function hasAccessModeRollout(
  mode: TeamAccessMode,
  flags: ReadonlySet<import('@876/projects/teams').TeamFlag>
) {
  if (mode === 'open') return true
  return (
    flags.has('projects_issue_team_required') &&
    (mode === 'closed' || flags.has('projects_private_teams')) &&
    (mode === 'private' || flags.has('projects_closed_teams'))
  )
}

/** Who is asking about Teams, or why they may not. */
export async function loadTeamContext({
  organizationId,
  sessionUserId,
  actorMembershipId,
  requireTeamsSchema,
}: {
  organizationId: string
  /** The verified person, who always wins over an attested membership. */
  sessionUserId: string | undefined
  /** A service caller's explicit attestation of a Core membership. */
  actorMembershipId: string | undefined
  requireTeamsSchema: boolean
}): Promise<
  | { context: TeamContext; error: null }
  | {
      context: null
      error:
        | 'projects/not-found'
        | 'projects/tenant-not-found'
        | 'projects/forbidden'
    }
> {
  const flags = await resolveTeamFlags(organizationId)
  if (requireTeamsSchema && !flags.has('projects_teams_schema'))
    return { context: null, error: 'projects/not-found' }
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return { context: null, error: 'projects/tenant-not-found' }
  const people = await loadCoreTeamPeople(organizationId)
  const matches = sessionUserId
    ? people.filter((p) => p.userId === sessionUserId)
    : people.filter((p) => p.membershipId === actorMembershipId)
  if (matches.length !== 1 || !matches[0].projectsAccess)
    return { context: null, error: 'projects/forbidden' }
  const principal = teamPrincipal(tenant.id, matches[0])
  return {
    context: { principal, people, organizationId, flags },
    error: null,
  }
}

/** Runs only after verified session or service authentication; body identities confer no authority. */
function resolveContext(requireTeamsSchema: boolean): RequestHandler {
  return async (req, res, next) => {
    try {
      const loaded = await loadTeamContext({
        organizationId: req.params.organizationId as string,
        sessionUserId: getSessionPrincipal(res)?.userId,
        actorMembershipId: req.header('x-actor-membership-id'),
        requireTeamsSchema,
      })
      if (loaded.error) return sendProjectsError(res, loaded.error)
      res.locals.teamContext = loaded.context
      next()
    } catch (error) {
      if (error instanceof SessionIdentityUnavailable)
        return sendProjectsError(res, 'projects/identity-unavailable')
      next(error)
    }
  }
}
export const resolveTeamContext = resolveContext(true)
export const resolvePeopleContext = resolveContext(false)
export function teamEndpoint(
  handler: (req: Request, res: Response) => Promise<unknown>
): RequestHandler {
  return async (req, res, next: NextFunction) => {
    try {
      await handler(req, res)
    } catch (error) {
      if (error instanceof service.TeamOperationError)
        return sendProjectsError(res, error.code, {
          details: error.details,
        })
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        return sendProjectsError(res, 'projects/team-key-taken')
      if (error instanceof SessionIdentityUnavailable)
        return sendProjectsError(res, 'projects/identity-unavailable')
      next(error)
    }
  }
}
export const list = teamEndpoint(async (req, res) => {
  const { principal } = teamContext(res)
  const query = listTeamsSchema.parse(req.query)
  const rows = await repository.listForPrincipal(
    principal.tenantId,
    principal.membershipId,
    { ...query, regularMember: principal.memberType === 'member' }
  )
  res.json({
    data: {
      object: 'list',
      data: rows.slice(0, query.limit).map(serializeTeam),
      has_more: rows.length > query.limit,
      total_count: null,
      url: req.baseUrl,
    },
    error: null,
  })
})
export const listManageable = teamEndpoint(async (req, res) => {
  const { principal } = teamContext(res)
  const visible = await repository.listForPrincipal(
    principal.tenantId,
    principal.membershipId,
    {
      limit: 100_000,
      includeRetired: false,
      regularMember: principal.memberType === 'member',
    }
  )
  const rows = []
  for (const team of visible) {
    try {
      await service.assertTeamOwner(principal, team.id)
      rows.push(team)
    } catch (error) {
      // Hidden or non-manageable Teams are simply absent from this picker.
      if (!(error instanceof service.TeamOperationError)) throw error
    }
  }
  return sendProjectsList(res, rows.map(serializeTeam), req.baseUrl)
})
/**
 * Each person's Projects access, Teams and project collaborations, limited to
 * what the caller may see. It needs `resolvePeopleContext`, and a caller who
 * holds `members.view`.
 */
export async function projectsPeople(req: Request, res: Response) {
  const { principal, people } = teamContext(res)
  const readableTeams =
    principal.permissions.includes('members.view') &&
    teamContext(res).flags.has('projects_teams_schema')
      ? await repository.listForPrincipal(
          principal.tenantId,
          principal.membershipId,
          {
            limit: 100_000,
            includeRetired: false,
            regularMember: principal.memberType === 'member',
          }
        )
      : []
  const teamIds = readableTeams.map((team) => team.id)
  const membershipIds = people.map((person) => person.membershipId)
  const rows =
    teamIds.length && membershipIds.length
      ? await repository.prisma.teamMembership.findMany({
          where: {
            tenantId: principal.tenantId,
            teamId: { in: teamIds },
            membershipId: { in: membershipIds },
            status: 'active',
          },
          include: {
            team: { select: { id: true, name: true, key: true } },
            sources: true,
          },
          orderBy: [{ membershipId: 'asc' }, { teamId: 'asc' }],
        })
      : []
  const teamsByMembership = new Map<
    string,
    Array<{
      id: string
      name: string
      key: string
      role: string
      sources: Array<{ sourceType: string; sourceId: string }>
    }>
  >()
  for (const row of rows) {
    const values = teamsByMembership.get(row.membershipId) ?? []
    values.push({
      id: row.team.id,
      name: row.team.name,
      key: row.team.key,
      role: row.effectiveRole,
      sources: row.sources.map((source) => ({
        sourceType: source.sourceType,
        sourceId: source.sourceId,
      })),
    })
    teamsByMembership.set(row.membershipId, values)
  }
  const projectRows = membershipIds.length
    ? await repository.prisma.projectMember.findMany({
        where: {
          tenantId: principal.tenantId,
          membershipId: { in: membershipIds },
        },
        include: {
          project: { select: { id: true, name: true, visibility: true } },
        },
        orderBy: [{ membershipId: 'asc' }, { createdAt: 'asc' }],
      })
    : []
  let visibleProjectRows = projectRows
  if (projectRows.length > 0) {
    const {
      evaluateProjectAccess,
      getAccessibleProjectScope,
      resolveProjectActor,
    } = await import('../software/project-access.js')
    const actor = await resolveProjectActor(req, res, principal.tenantId)
    if (
      'project' in repository.prisma &&
      typeof (repository.prisma as { project?: { findMany?: unknown } }).project
        ?.findMany === 'function'
    ) {
      const scope = await getAccessibleProjectScope(principal.tenantId, actor)
      if (!scope.unrestricted) {
        visibleProjectRows = projectRows.filter((row) =>
          scope.readableIds.has(row.project.id)
        )
      }
    } else {
      const callerRoleByProject = new Map<string, string>()
      for (const row of projectRows) {
        if (row.membershipId === principal.membershipId) {
          callerRoleByProject.set(row.project.id, row.role)
        }
      }
      const allowedProjectIds = new Set<string>()
      const seen = new Set<string>()
      for (const row of projectRows) {
        if (seen.has(row.project.id)) continue
        seen.add(row.project.id)
        const visibility =
          (row.project as { visibility?: string }).visibility ?? 'organization'
        const decision = await evaluateProjectAccess(
          { id: row.project.id, tenantId: principal.tenantId, visibility },
          actor,
          'read',
          {
            rosterRole: callerRoleByProject.get(row.project.id) ?? null,
            teamIds: [],
          }
        )
        if (decision.allowed) allowedProjectIds.add(row.project.id)
      }
      visibleProjectRows = projectRows.filter((row) =>
        allowedProjectIds.has(row.project.id)
      )
    }
  }
  const projectsByMembership = new Map<
    string,
    Array<{ id: string; name: string; role: string }>
  >()
  for (const row of visibleProjectRows) {
    const rowMembershipId = row.membershipId ?? ''
    const values = projectsByMembership.get(rowMembershipId) ?? []
    values.push({
      id: row.project.id,
      name: row.project.name,
      role: row.role === 'member' ? 'editor' : row.role,
    })
    projectsByMembership.set(rowMembershipId, values)
  }
  const data = people.map((person) => ({
    membershipId: person.membershipId,
    status: person.status,
    memberType: person.memberType,
    projectsAccess: person.projectsAccess,
    teams: teamsByMembership.get(person.membershipId) ?? [],
    projects: projectsByMembership.get(person.membershipId) ?? [],
  }))
  return data
}
export const peopleProjection = teamEndpoint(async (req, res) => {
  const { principal } = teamContext(res)
  if (!principal.permissions.includes('members.view'))
    return sendProjectsError(res, 'projects/forbidden')
  const data = await projectsPeople(req, res)
  return res.json({
    data: {
      object: 'list',
      data,
      has_more: false,
      total_count: data.length,
      url: '/teams/people',
    },
    error: null,
  })
})
export const create = (resolve: TeamEntitlementResolver) =>
  teamEndpoint(async (req, res) => {
    const input = createTeamSchema.parse(req.body)
    const { principal, organizationId, flags } = teamContext(res)
    if (principal.memberType === 'unknown')
      return sendProjectsError(res, 'projects/team-membership-type-unavailable')
    if (!hasAccessModeRollout(input.accessMode, flags))
      return sendProjectsError(res, 'projects/not-found')
    const entitlements = await resolve(organizationId)
    if (!entitlements)
      return sendProjectsError(res, 'projects/team-entitlements-unavailable')
    if (input.accessMode === 'private' && entitlements.privateTeams !== true)
      return sendProjectsError(res, 'projects/team-private-not-entitled')
    return sendProjectsResult(
      res,
      await service.create(principal, input, entitlements, flags),
      201
    )
  })
export const retrieve = teamEndpoint(async (req, res) =>
  sendProjectsResult(
    res,
    await service.retrieve(
      teamContext(res).principal,
      req.params.teamId as string
    )
  )
)
export const update = (resolve: TeamEntitlementResolver) =>
  teamEndpoint(async (req, res) => {
    const { principal, people, organizationId, flags } = teamContext(res)
    const input = updateTeamSchema.parse(req.body)
    let entitlements: Awaited<ReturnType<TeamEntitlementResolver>> | undefined
    if (input.accessMode === 'private')
      entitlements = (await resolve(organizationId)) ?? undefined
    return sendProjectsResult(
      res,
      await service.update(
        principal,
        req.params.teamId as string,
        input,
        people,
        flags,
        entitlements ?? undefined
      )
    )
  })
export const previewParentChange = (resolve: TeamEntitlementResolver) =>
  teamEndpoint(async (req, res) => {
    const { principal, people, organizationId, flags } = teamContext(res)
    if (!flags.has('projects_team_hierarchy'))
      return sendProjectsError(res, 'projects/not-found')
    const entitlements = await resolve(organizationId)
    if (!entitlements)
      return sendProjectsError(
        res,
        'projects/team-hierarchy-entitlements-unavailable'
      )
    return sendProjectsResult(
      res,
      await service.previewParentChange(
        principal,
        req.params.teamId as string,
        teamHierarchyPreviewSchema.parse(req.body).parentTeamId,
        entitlements,
        people
      )
    )
  })
export const changeParent = (resolve: TeamEntitlementResolver) =>
  teamEndpoint(async (req, res) => {
    const { principal, people, organizationId, flags } = teamContext(res)
    if (!flags.has('projects_team_hierarchy'))
      return sendProjectsError(res, 'projects/not-found')
    const entitlements = await resolve(organizationId)
    if (!entitlements)
      return sendProjectsError(
        res,
        'projects/team-hierarchy-entitlements-unavailable'
      )
    const input = teamHierarchyChangeSchema.parse(req.body)
    return sendProjectsResult(
      res,
      await service.changeParent(
        principal,
        req.params.teamId as string,
        input.parentTeamId,
        input.expectedUpdatedAt,
        entitlements,
        people
      )
    )
  })
export const retire = (retired: boolean) =>
  teamEndpoint(async (req, res) => {
    const { principal, people } = teamContext(res)
    return sendProjectsResult(
      res,
      await service.setRetired(
        principal,
        req.params.teamId as string,
        retired,
        people
      )
    )
  })
export const listMembers = teamEndpoint(async (req, res) =>
  sendProjectsList(
    res,
    await service.listMembers(
      teamContext(res).principal,
      req.params.teamId as string
    ),
    req.baseUrl + '/' + req.params.teamId + '/members'
  )
)
export const addMember = teamEndpoint(async (req, res) => {
  const { principal, people } = teamContext(res)
  const input = teamMemberInputSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.addMember(
      principal,
      req.params.teamId as string,
      input.membershipId,
      input.role,
      people
    ),
    201
  )
})
export const updateMemberRole = teamEndpoint(async (req, res) => {
  const { principal, people } = teamContext(res)
  const { role } = updateTeamMemberSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.addMember(
      principal,
      req.params.teamId as string,
      req.params.membershipId as string,
      role,
      people
    )
  )
})
export const join = teamEndpoint(async (req, res) => {
  const { principal, people } = teamContext(res)
  return sendProjectsResult(
    res,
    await service.addMember(
      principal,
      req.params.teamId as string,
      principal.membershipId,
      'member',
      people,
      true
    )
  )
})
export const removeMember = (selfLeave: boolean) =>
  teamEndpoint(async (req, res) => {
    const { principal, people } = teamContext(res)
    return sendProjectsResult(
      res,
      await service.removeDirectMember(
        principal,
        req.params.teamId as string,
        selfLeave
          ? principal.membershipId
          : (req.params.membershipId as string),
        people,
        selfLeave
      )
    )
  })
export const ownerless = teamEndpoint(async (_req, res) => {
  const { principal, people } = teamContext(res)
  return sendProjectsList(
    res,
    await service.ownerlessMetadata(principal, people),
    _req.baseUrl + '/ownerless'
  )
})
export const claim = teamEndpoint(async (req, res) => {
  const { principal, people } = teamContext(res)
  return sendProjectsResult(
    res,
    await service.claimOwnership(principal, req.params.teamId as string, people)
  )
})

function requireGroupSyncFlag(res: Response): boolean {
  if (!teamContext(res).flags.has('projects_team_group_sync')) {
    sendProjectsError(res, 'projects/not-found')
    return false
  }
  return true
}

export const listGroupBindings = teamEndpoint(async (req, res) => {
  if (!requireGroupSyncFlag(res)) return
  return sendProjectsList(
    res,
    await service.listGroupBindings(
      teamContext(res).principal,
      req.params.teamId as string
    ),
    req.baseUrl
  )
})

export const createGroupBinding = (resolve: TeamEntitlementResolver) =>
  teamEndpoint(async (req, res) => {
    if (!requireGroupSyncFlag(res)) return
    const { principal, organizationId, people } = teamContext(res)
    const input = createTeamGroupBindingSchema.parse(req.body)
    await service.assertTeamOwner(principal, req.params.teamId as string)
    const entitlements = await resolve(organizationId)
    if (!entitlements)
      return sendProjectsError(res, 'projects/team-entitlements-unavailable')
    if (entitlements.groupSync !== true)
      return sendProjectsError(res, 'projects/team-group-sync-not-entitled')
    const snapshot = await readCoreGroupSnapshot(organizationId, input.groupId)
    return sendProjectsResult(
      res,
      await service.createGroupBinding(
        principal,
        req.params.teamId as string,
        input.groupId,
        input.onUnbind,
        snapshot,
        people
      ),
      201
    )
  })

export const syncGroupBinding = teamEndpoint(async (req, res) => {
  if (!requireGroupSyncFlag(res)) return
  const { principal, organizationId, people } = teamContext(res)
  const teamId = req.params.teamId as string
  const bindingId = req.params.bindingId as string
  await service.assertTeamOwner(principal, teamId)
  const binding = await service.retrieveGroupBinding(
    principal,
    teamId,
    bindingId
  )
  try {
    const snapshot = await readCoreGroupSnapshot(
      organizationId,
      binding.orgGroupId
    )
    return sendProjectsResult(
      res,
      await service.syncGroupBinding(
        principal,
        teamId,
        bindingId,
        snapshot,
        people
      )
    )
  } catch (error) {
    if (error instanceof SessionIdentityUnavailable)
      await service.markGroupBindingSyncFailed(
        principal,
        teamId,
        bindingId,
        error.message
      )
    throw error
  }
})

export const previewGroupUnbind = teamEndpoint(async (req, res) => {
  if (!requireGroupSyncFlag(res)) return
  return sendProjectsResult(
    res,
    await service.previewGroupUnbind(
      teamContext(res).principal,
      req.params.teamId as string,
      req.params.bindingId as string
    )
  )
})

export const unbindGroup = teamEndpoint(async (req, res) => {
  if (!requireGroupSyncFlag(res)) return
  const input = unbindTeamGroupSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.unbindGroup(
      teamContext(res).principal,
      req.params.teamId as string,
      req.params.bindingId as string,
      input.choice
    )
  )
})
