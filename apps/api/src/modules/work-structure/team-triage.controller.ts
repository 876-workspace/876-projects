import type { Request, Response } from 'express'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { teamContext, teamEndpoint } from '../teams/teams.controller.js'
import * as teams from '../teams/teams.service.js'
import {
  acceptTriageBodySchema,
  declineTriageBodySchema,
  duplicateTriageBodySchema,
  listTriageQuerySchema,
  snoozeTriageBodySchema,
} from './team-triage.schemas.js'
import * as service from './team-triage.service.js'

function context(req: Request, res: Response): service.TriageContext {
  const { principal, people, organizationId } = teamContext(res)
  return {
    organizationId,
    tenantId: principal.tenantId,
    teamId: req.params.teamId as string,
    membershipId: principal.membershipId,
    userId:
      people.find((person) => person.membershipId === principal.membershipId)
        ?.userId ?? null,
  }
}

async function read(req: Request, res: Response) {
  const { principal } = teamContext(res)
  await teams.retrieve(principal, req.params.teamId as string)
  return context(req, res)
}

/** Triage actions edit the Issue, so they need Issue edit access in the Team. */
async function write(req: Request, res: Response) {
  const ctx = await read(req, res)
  if (!(await teams.canEditTeamIssue(teamContext(res).principal, ctx.teamId))) {
    sendProjectsError(res, 'projects/forbidden')
    return null
  }
  return ctx
}

export const list = teamEndpoint(async (req, res) => {
  const ctx = await read(req, res)
  const { limit } = listTriageQuerySchema.parse(req.query)
  return sendProjectsResult(res, await service.listTriage(ctx, limit))
})

export const count = teamEndpoint(async (req, res) =>
  sendProjectsResult(res, await service.countTriage(await read(req, res)))
)

export const accept = teamEndpoint(async (req, res) => {
  const ctx = await write(req, res)
  if (ctx)
    sendProjectsResult(
      res,
      await service.acceptTriage(
        ctx,
        req.params.issueRef as string,
        acceptTriageBodySchema.parse(req.body ?? {})
      )
    )
})

export const decline = teamEndpoint(async (req, res) => {
  const ctx = await write(req, res)
  if (ctx)
    sendProjectsResult(
      res,
      await service.declineTriage(
        ctx,
        req.params.issueRef as string,
        declineTriageBodySchema.parse(req.body)
      )
    )
})

export const duplicate = teamEndpoint(async (req, res) => {
  const ctx = await write(req, res)
  if (ctx)
    sendProjectsResult(
      res,
      await service.duplicateTriage(
        ctx,
        req.params.issueRef as string,
        duplicateTriageBodySchema.parse(req.body)
      )
    )
})

export const snooze = teamEndpoint(async (req, res) => {
  const ctx = await write(req, res)
  if (ctx)
    sendProjectsResult(
      res,
      await service.snoozeTriage(
        ctx,
        req.params.issueRef as string,
        snoozeTriageBodySchema.parse(req.body)
      )
    )
})
