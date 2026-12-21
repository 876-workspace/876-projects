import type { Request, RequestHandler, Response } from 'express'
import { z } from 'zod'

import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import { getSessionUserId } from '../../http/session-auth.js'
import { SessionIdentityUnavailable } from '../../platform/identity-unavailable.js'
import * as issues from '../issues/index.js'
import * as teams from '../teams/index.js'
import * as service from './issue-templates.service.js'
import {
  createIssueTemplateBodySchema,
  issueTemplateListQuerySchema,
  issueTemplateParamsSchema,
  organizationParamsSchema,
  teamIssueTemplateDefaultsBodySchema,
  teamIssueTemplateDefaultsParamsSchema,
  updateIssueTemplateBodySchema,
} from './templates.schemas.js'
import {
  serializeIssueTemplate,
  serializeProjectTemplateVersion,
} from './templates.serializers.js'

const notFound = (res: Response) =>
  sendProjectsError(res, 'projects/template-not-found')

/** Templates inside a Team are visible to readers of that Team; tenant templates to every Projects user. */
async function canRead(res: Response, teamId: string | null) {
  return (
    !teamId || teams.canReadTeamIssue(teams.teamContext(res).principal, teamId)
  )
}

/** Tenant templates need `projects.edit` (route); Team templates also need Team ownership. */
async function assertCanWrite(res: Response, teamId: string | null) {
  if (teamId)
    await teams.assertTeamOwner(teams.teamContext(res).principal, teamId)
}

export const list = teams.teamEndpoint(async (req, res) => {
  const params = organizationParamsSchema.parse(req.params)
  const query = issueTemplateListQuerySchema.parse(req.query)
  if (query.teamId && !(await canRead(res, query.teamId))) return notFound(res)
  const result = await service.listIssueTemplates(
    params.organizationId,
    query.teamId
  )
  if (result.error) return sendProjectsResult(res, result)
  const readable = query.teamId
    ? null
    : new Set(await teams.listReadableTeamIds(teams.teamContext(res).principal))
  const rows = result.data.filter(
    (row) => !row.teamId || !readable || readable.has(row.teamId)
  )
  return sendProjectsList(
    res,
    { data: rows.map(serializeIssueTemplate), error: null },
    `/v1/organizations/${params.organizationId}/issue-templates`
  )
})

export const create = teams.teamEndpoint(async (req, res) => {
  const params = organizationParamsSchema.parse(req.params)
  const body = createIssueTemplateBodySchema.parse(req.body)
  await assertCanWrite(res, body.teamId ?? null)
  const result = await service.createIssueTemplate(params.organizationId, body)
  return sendProjectsResult(
    res,
    result.error
      ? result
      : { data: serializeIssueTemplate(result.data), error: null },
    201
  )
})

export const retrieve = teams.teamEndpoint(async (req, res) => {
  const params = issueTemplateParamsSchema.parse(req.params)
  const result = await service.retrieveIssueTemplate(
    params.organizationId,
    params.templateId
  )
  if (result.error) return sendProjectsResult(res, result)
  if (!(await canRead(res, result.data.teamId))) return notFound(res)
  return sendProjectsResult(res, {
    data: serializeIssueTemplate(result.data),
    error: null,
  })
})

export const listVersions = teams.teamEndpoint(async (req, res) => {
  const params = issueTemplateParamsSchema.parse(req.params)
  const existing = await service.retrieveIssueTemplate(
    params.organizationId,
    params.templateId
  )
  if (existing.error) return sendProjectsResult(res, existing)
  if (!(await canRead(res, existing.data.teamId))) return notFound(res)
  const result = await service.listIssueTemplateVersions(
    params.organizationId,
    params.templateId
  )
  return sendProjectsList(
    res,
    result.error
      ? result
      : { data: result.data.map(serializeProjectTemplateVersion), error: null },
    `/v1/organizations/${params.organizationId}/issue-templates/${params.templateId}/versions`
  )
})

export const update = teams.teamEndpoint(async (req, res) => {
  const params = issueTemplateParamsSchema.parse(req.params)
  const body = updateIssueTemplateBodySchema.parse(req.body)
  const existing = await service.retrieveIssueTemplate(
    params.organizationId,
    params.templateId
  )
  if (existing.error) return sendProjectsResult(res, existing)
  await assertCanWrite(res, existing.data.teamId)
  const result = await service.updateIssueTemplate(
    params.organizationId,
    params.templateId,
    body
  )
  return sendProjectsResult(
    res,
    result.error
      ? result
      : { data: serializeIssueTemplate(result.data), error: null }
  )
})

export const remove = teams.teamEndpoint(async (req, res) => {
  const params = issueTemplateParamsSchema.parse(req.params)
  const existing = await service.retrieveIssueTemplate(
    params.organizationId,
    params.templateId
  )
  if (existing.error) return sendProjectsResult(res, existing)
  await assertCanWrite(res, existing.data.teamId)
  return sendProjectsResult(
    res,
    await service.removeIssueTemplate(params.organizationId, params.templateId)
  )
})

export const getDefaults = teams.teamEndpoint(async (req, res) => {
  const params = teamIssueTemplateDefaultsParamsSchema.parse(req.params)
  if (!(await canRead(res, params.teamId)))
    return sendProjectsError(res, 'projects/team-not-found')
  return sendProjectsResult(
    res,
    await service.getTeamIssueTemplateDefaults(
      params.organizationId,
      params.teamId
    )
  )
})

export const putDefaults = teams.teamEndpoint(async (req, res) => {
  const params = teamIssueTemplateDefaultsParamsSchema.parse(req.params)
  const body = teamIssueTemplateDefaultsBodySchema.parse(req.body)
  await assertCanWrite(res, params.teamId)
  return sendProjectsResult(
    res,
    await service.putTeamIssueTemplateDefaults(
      params.organizationId,
      params.teamId,
      body
    )
  )
})

async function createFromTemplate(
  req: Request,
  res: Response,
  organizationId: string,
  templateId: string,
  body: Omit<issues.CreateIssueBody, 'templateId'>,
  identity: issues.IssueTeamIdentity | null,
  version?: number
) {
  const template = await service.retrieveIssueTemplate(
    organizationId,
    templateId
  )
  if (template.error) return sendProjectsResult(res, template)
  const teamId = body.teamId ?? template.data.teamId ?? undefined
  if (
    identity?.principal &&
    teamId &&
    !(await teams.canCreateIssueForTeam(identity.principal, teamId))
  )
    return sendProjectsError(res, 'projects/issue-not-found')
  const sessionUserId = getSessionUserId(res)
  return sendProjectsResult(
    res,
    await service.createIssueFromTemplate(
      organizationId,
      templateId,
      {
        ...body,
        ...(teamId ? { teamId } : {}),
        ...(sessionUserId ? { creatorUserId: sessionUserId } : {}),
      },
      issues.mutationContext(req, res),
      version
    ),
    201
  )
}

const identityFor = (req: Request, res: Response) =>
  issues.resolveIssueTeamIdentity(req, res)

function guard(
  handler: (req: Request, res: Response) => Promise<unknown>
): RequestHandler {
  return async (req, res, next) => {
    try {
      await handler(req, res)
    } catch (error) {
      if (error instanceof SessionIdentityUnavailable)
        return sendProjectsError(res, 'projects/identity-unavailable')
      if (error instanceof teams.TeamOperationError)
        return sendProjectsError(res, error.code)
      next(error)
    }
  }
}

const createFromTemplateBodySchema = issues.createIssueBodySchema
  .omit({ templateId: true })
  .extend({ version: z.number().int().positive().optional() })

/** POST /issue-templates/:templateId/issues, optionally pinned to an older immutable version. */
export const createIssue = guard(async (req, res) => {
  const params = issueTemplateParamsSchema.parse(req.params)
  const { version, ...body } = createFromTemplateBodySchema.parse(req.body)
  return createFromTemplate(
    req,
    res,
    params.organizationId,
    params.templateId,
    body,
    await identityFor(req, res),
    version
  )
})

/**
 * Replaces the plain Issue create handler: an explicit `templateId` or, when
 * omitted, the Team's opt-in default for the creator's audience applies a template.
 */
export const createIssueWithTemplate: RequestHandler = guard(
  async (req, res) => {
    const params = organizationParamsSchema.parse(req.params)
    const { templateId, ...body } = issues.createIssueBodySchema.parse(req.body)
    const identity = await identityFor(req, res)
    let resolvedTemplateId = templateId ?? null
    if (!resolvedTemplateId && body.teamId) {
      const audience = identity?.principal
        ? await teams.teamIssueAudience(identity.principal, body.teamId)
        : 'members'
      resolvedTemplateId = await service.resolveDefaultIssueTemplateId(
        params.organizationId,
        body.teamId,
        audience
      )
    }
    if (resolvedTemplateId)
      return createFromTemplate(
        req,
        res,
        params.organizationId,
        resolvedTemplateId,
        body,
        identity
      )
    const sessionUserId = getSessionUserId(res)
    return sendProjectsResult(
      res,
      await issues.create(
        params.organizationId,
        sessionUserId ? { ...body, creatorUserId: sessionUserId } : body,
        issues.mutationContext(req, res)
      ),
      201
    )
  }
)
