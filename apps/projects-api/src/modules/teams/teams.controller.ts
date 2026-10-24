import type { Request, Response, NextFunction, RequestHandler } from 'express'
import type { HumanPrincipal } from '@876/projects/teams'
import { Prisma } from '../../db/generated/prisma/client.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import {
  sendProjectsError,
  sendProjectsResult,
  sendProjectsList,
} from '../../http/result.js'
import { SessionIdentityUnavailable } from '../../platform/session-verifier.js'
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
  updateTeamSchema,
  teamMemberInputSchema,
  listTeamsSchema,
  updateTeamMemberSchema,
} from './teams.schemas.js'
import type { TeamEntitlementResolver } from './team-entitlements.js'

type TeamContext = {
  principal: HumanPrincipal
  people: CoreTeamPerson[]
  organizationId: string
}
export const teamContext = (res: Response) =>
  res.locals.teamContext as TeamContext

/** Runs only after verified session or service authentication; body identities confer no authority. */
export const resolveTeamContext: RequestHandler = async (req, res, next) => {
  try {
    const organizationId = req.params.organizationId as string
    const flags = await resolveTeamFlags(organizationId)
    if (!flags.has('projects_teams_schema'))
      return sendProjectsError(res, 'projects/not-found')
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return sendProjectsError(res, 'projects/tenant-not-found')
    const people = await loadCoreTeamPeople(organizationId)
    const session = getSessionPrincipal(res)
    // Service callers explicitly attest a Core membership. Sessions always win over headers.
    const matches = session
      ? people.filter((p) => p.userId === session.userId)
      : people.filter(
          (p) => p.membershipId === req.header('x-actor-membership-id')
        )
    if (matches.length !== 1 || !matches[0].projectsAccess)
      return sendProjectsError(res, 'projects/forbidden')
    const principal = teamPrincipal(tenant.id, matches[0])
    res.locals.teamContext = {
      principal,
      people,
      organizationId,
    } satisfies TeamContext
    next()
  } catch (error) {
    if (error instanceof SessionIdentityUnavailable)
      return sendProjectsError(res, 'projects/identity-unavailable')
    next(error)
  }
}
export function teamEndpoint(
  handler: (req: Request, res: Response) => Promise<unknown>
): RequestHandler {
  return async (req, res, next: NextFunction) => {
    try {
      await handler(req, res)
    } catch (error) {
      if (error instanceof service.TeamOperationError)
        return sendProjectsError(res, error.code)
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
export const create = (resolve: TeamEntitlementResolver) =>
  teamEndpoint(async (req, res) => {
    const input = createTeamSchema.parse(req.body)
    const { principal, organizationId } = teamContext(res)
    if (principal.memberType === 'unknown')
      return sendProjectsError(res, 'projects/team-membership-type-unavailable')
    const entitlements = await resolve(organizationId)
    if (!entitlements)
      return sendProjectsError(res, 'projects/team-entitlements-unavailable')
    return sendProjectsResult(
      res,
      await service.create(principal, input, entitlements),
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
export const update = teamEndpoint(async (req, res) => {
  const { principal, people } = teamContext(res)
  return sendProjectsResult(
    res,
    await service.update(
      principal,
      req.params.teamId as string,
      updateTeamSchema.parse(req.body),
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
