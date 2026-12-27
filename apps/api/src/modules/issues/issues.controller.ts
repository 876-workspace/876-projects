import { recordNameAccess } from '../software/project-access.js'
import { activityFilterShape } from '../../platform/activity-filter.js'
import type { Request, Response } from 'express'
import { z } from 'zod'

import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import {
  getSessionPrincipal,
  getSessionUserId,
} from '../../http/session-auth.js'
import { loadCoreTeamPeople } from '../../platform/team-identity.js'
import * as viewReads from './issue-view-reads.js'
import { viewerFrom } from '../coordination/coordination.controller.js'
import type { ListViewer } from '../list-views/index.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import { isAgentRequest } from '../../http/person-attestation.js'
import type { IssueMutationContext } from './issues.service.js'
import {
  bulkUpdateIssuesBodySchema,
  createIssueBodySchema,
  createSubIssuesBodySchema,
  issueParamsSchema,
  issueVisibilityBodySchema,
  issueActorSchema,
  listIssuesQuerySchema,
  issueCountsQuerySchema,
  organizationParamsSchema,
  reorderIssueBodySchema,
  updateIssueBodySchema,
} from './issues.schemas.js'
import * as service from './issues.service.js'
import {
  parseIssueNeighbourQuery,
  readIssueNeighbours,
} from './issue-neighbours.js'
import {
  canBulkEditIssue,
  type IssueTeamAccessContext,
  type IssueTeamIdentity,
} from './issue-team-authorization.js'

function issueListViewer(
  req: Request,
  res: Response,
  scope: IssueTeamAccessContext | undefined
): ListViewer {
  return {
    ...viewerFrom(req, res),
    readableProjectIds: scope?.readableProjectIds
      ? new Set(scope.readableProjectIds)
      : null,
    roleKeys: [],
  }
}

async function readIssueCollection(
  req: Request,
  res: Response,
  listQuery: unknown = req.query,
  /** Answer nothing for a cursor the list itself doesn't hold. */
  strictCursor = false
) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  const query = listIssuesQuerySchema.parse(listQuery)
  const scope = (res.locals as Record<string, unknown>).issueTeamAccess as
    IssueTeamAccessContext | undefined
  const result = await service.list(
    organizationId,
    query,
    scope?.readableTeamIds,
    scope
      ? {
          ...(scope.readableProjectIds !== undefined
            ? { readableProjectIds: scope.readableProjectIds }
            : {}),
          ...(scope.allowUnassignedWorkspace !== undefined
            ? { allowUnassignedWorkspace: scope.allowUnassignedWorkspace }
            : {}),
          ...(scope.requireTeam !== undefined
            ? { requireTeam: scope.requireTeam }
            : {}),
          strictCursor,
        }
      : { strictCursor },
    issueListViewer(req, res, scope)
  )
  return { organizationId, result }
}

export async function list(req: Request, res: Response) {
  const { organizationId, result } = await readIssueCollection(req, res)
  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${organizationId}/issues`
  )
}

const issueAccess = (res: Response) =>
  (res.locals as Record<string, unknown>).issueTeamAccess as
    IssueTeamAccessContext | undefined

export async function counts(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  const scope = issueAccess(res)
  return sendProjectsResult(
    res,
    await viewReads.counts(
      organizationId,
      issueCountsQuerySchema.parse(req.query),
      scope ?? {},
      issueListViewer(req, res, scope)
    )
  )
}

export async function viewFields(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await viewReads.fields(organizationId, issueAccess(res) ?? {})
  )
}

export async function neighbours(req: Request, res: Response) {
  const { anchor, list } = parseIssueNeighbourQuery(req.query)
  return sendProjectsResult(
    res,
    await readIssueNeighbours(anchor, async (cursor) => {
      const { result } = await readIssueCollection(
        req,
        res,
        { ...list, ...cursor, limit: 1 },
        true
      )
      return result
    })
  )
}

const SYNTHETIC_OPERATOR_USER_IDS = new Set(['local-operator'])

export function mutationContext(
  req: Request,
  res: Response
): IssueMutationContext {
  const raw = req.header('x-actor-permissions')
  const userId = getSessionUserId(res)
  const attestedType = req.header('x-issue-actor-type')?.trim().toLowerCase()
  const attestedId = req.header('x-issue-actor-id')?.trim()
  const delegated = res.locals.projectsDelegation as
    { executionId?: string; claims?: { runId?: string } } | undefined
  const auth = res.locals.projectsAuth as
    { userId?: string | null; role?: string } | undefined
  const headerSessionId = req.header('x-876-agent-session')?.trim() || undefined
  const sessionId = userId
    ? undefined
    : (delegated?.executionId ??
      headerSessionId ??
      (attestedType === 'agent' && attestedId ? attestedId : undefined))
  const runId = userId ? undefined : delegated?.claims?.runId
  const authOperatorUserId =
    typeof auth?.userId === 'string' &&
    auth.userId.trim() &&
    !SYNTHETIC_OPERATOR_USER_IDS.has(auth.userId.trim())
      ? auth.userId.trim()
      : null
  const attestedActorUserId =
    !userId && !delegated && auth?.role === 'service'
      ? req.header('x-actor-user-id')?.trim() || null
      : null
  const tokenOwnerUserId = userId
    ? undefined
    : (authOperatorUserId ?? attestedActorUserId)
  const actor: IssueMutationContext['actor'] = userId
    ? { type: 'user' as const, id: userId }
    : delegated?.executionId || attestedType === 'agent'
      ? { type: 'agent' as const, id: sessionId ?? attestedId }
      : attestedType === 'system'
        ? { type: 'system' as const, id: attestedId }
        : undefined
  const organizationId =
    typeof req.params.organizationId === 'string'
      ? req.params.organizationId
      : undefined
  const identity = (res.locals as Record<string, unknown>).issueTeamIdentity as
    IssueTeamIdentity | undefined
  const createSource =
    !userId &&
    (attestedType === 'agent' || Boolean(delegated) || Boolean(headerSessionId))
      ? ('mcp' as const)
      : userId
        ? undefined
        : ('api' as const)
  const membershipId = identity?.principal?.membershipId
  const resolveMembershipId =
    userId && organizationId && !membershipId
      ? async () => {
          const people = await loadCoreTeamPeople(organizationId)
          const matches = people.filter(
            (person) =>
              person.userId === userId &&
              person.status === 'active' &&
              person.projectsAccess
          )
          if (matches.length !== 1) throw new SessionIdentityUnavailable()
          return matches[0].membershipId
        }
      : undefined
  const autoContext: Pick<
    IssueMutationContext,
    'sessionId' | 'runId' | 'tokenOwnerUserId'
  > = {
    ...(sessionId ? { sessionId } : {}),
    ...(runId ? { runId } : {}),
    ...(tokenOwnerUserId !== undefined ? { tokenOwnerUserId } : {}),
  }
  const agentCaller = isAgentRequest(req, res)
  const checkOnly = res.locals.issueCheckOnly === true
  if (!raw)
    return {
      ...(checkOnly ? { checkOnly } : {}),
      actor,
      agentCaller,
      organizationId,
      createSource,
      membershipId,
      resolveMembershipId,
      ...autoContext,
    }
  const permissions = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
  return {
    ...(checkOnly ? { checkOnly } : {}),
    actor,
    agentCaller,
    organizationId,
    permissions,
    createSource,
    membershipId,
    resolveMembershipId,
    selectionAuthorization: res.locals.issueSelectionAuthorization,
    draftPublisherUserId: res.locals.issueDraftCanPublish
      ? getSessionPrincipal(res)?.userId
      : undefined,
    draftPublisherTeamId: res.locals.issueDraftAuthorizedTeamId,
    draftPublisherCanRead: Boolean(
      res.locals.issueDraftCanPublish &&
      getSessionPrincipal(res)?.permissions.includes('issues.view')
    ),
    ...autoContext,
  }
}

export async function create(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = createIssueBodySchema.parse(req.body)
  const sessionUserId = getSessionUserId(res)
  const result = await service.create(
    params.organizationId,
    sessionUserId ? { ...body, creatorUserId: sessionUserId } : body,
    mutationContext(req, res)
  )
  return sendProjectsResult(res, result, 201)
}

export async function createSubIssues(req: Request, res: Response) {
  const params = issueParamsSchema.parse(req.params)
  const body = createSubIssuesBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.createSubIssues(
      params.organizationId,
      params.issueRef,
      body,
      mutationContext(req, res)
    ),
    201
  )
}

export async function reorder(req: Request, res: Response) {
  const params = issueParamsSchema.parse(req.params)
  const body = reorderIssueBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.reorder(
      params.organizationId,
      params.issueRef,
      body,
      mutationContext(req, res)
    )
  )
}

export async function retrieve(req: Request, res: Response) {
  const params = issueParamsSchema.parse(req.params)
  const result = await service.retrieve(params.organizationId, params.issueRef)
  return sendProjectsResult(res, result)
}

export async function update(req: Request, res: Response) {
  const params = issueParamsSchema.parse(req.params)
  const body = updateIssueBodySchema.parse(req.body)
  const sessionUserId = getSessionUserId(res)
  const result = await service.update(
    params.organizationId,
    params.issueRef,
    sessionUserId ? { ...body, actorUserId: sessionUserId } : body,
    mutationContext(req, res)
  )
  return sendProjectsResult(res, result)
}

export async function bulkUpdate(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const parsed = bulkUpdateIssuesBodySchema.safeParse(req.body)
  if (!parsed.success)
    return sendProjectsError(res, 'projects/bulk-issue-update-invalid')
  const body = parsed.data
  const identity = (res.locals as Record<string, unknown>)
    .bulkIssueTeamIdentity as IssueTeamIdentity | undefined
  const context = mutationContext(req, res)
  return sendProjectsResult(
    res,
    await service.bulkUpdate(params.organizationId, body, {
      ...context,
      ...(identity
        ? {
            authorizeBulkIssue: (issue: {
              projectId?: string | null
              teamId?: string | null
            }) => canBulkEditIssue(identity, issue),
          }
        : {}),
    })
  )
}

export async function remove(req: Request, res: Response) {
  const params = issueParamsSchema.parse(req.params)
  const result = await service.remove(
    params.organizationId,
    params.issueRef,
    mutationContext(req, res)
  )
  return sendProjectsResult(res, result)
}

export async function listEvents(req: Request, res: Response) {
  const params = issueParamsSchema.parse(req.params)
  const query = z
    .strictObject({
      limit: z.coerce.number().int().min(1).max(100).optional(),
      starting_after: z.string().min(1).optional(),
      ...activityFilterShape,
    })
    .parse(req.query)
  const result = await service.listIssueActivity(
    params.organizationId,
    params.issueRef,
    query,
    recordNameAccess(req, res, params.organizationId)
  )
  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${params.organizationId}/issues/${params.issueRef}/events`
  )
}

export async function setVisibility(req: Request, res: Response) {
  const params = issueParamsSchema.parse(req.params)
  const body = issueVisibilityBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.setIssueVisibility(
      params.organizationId,
      params.issueRef,
      body.clientVisible,
      {
        ...mutationContext(req, res),
        actor: mutationContext(req, res).actor ?? body.actor,
      }
    )
  )
}

export async function archive(req: Request, res: Response) {
  const params = issueParamsSchema.parse(req.params)
  const body = z
    .strictObject({ actor: issueActorSchema.optional() })
    .parse(req.body ?? {})
  return sendProjectsResult(
    res,
    await service.archiveIssue(params.organizationId, params.issueRef, {
      ...body,
      ...mutationContext(req, res),
      actor: mutationContext(req, res).actor ?? body.actor,
    })
  )
}
export async function restore(req: Request, res: Response) {
  const params = issueParamsSchema.parse(req.params)
  const body = z
    .strictObject({ actor: issueActorSchema.optional() })
    .parse(req.body ?? {})
  return sendProjectsResult(
    res,
    await service.restoreIssue(params.organizationId, params.issueRef, {
      ...body,
      ...mutationContext(req, res),
      actor: mutationContext(req, res).actor ?? body.actor,
    })
  )
}
