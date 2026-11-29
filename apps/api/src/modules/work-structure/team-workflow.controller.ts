import type { Request, Response } from 'express'
import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import { teamContext, teamEndpoint } from '../teams/teams.controller.js'
import * as teams from '../teams/teams.service.js'
import {
  archiveTeamWorkflowStateBodySchema,
  createTeamWorkflowStateBodySchema,
  reorderTeamWorkflowStatesBodySchema,
  updateTeamWorkflowStateBodySchema,
} from './work-structure.schemas.js'
import * as service from './team-workflow.service.js'

const teamId = (req: Request) => req.params.teamId as string

/** Team owner/admin policy: hidden or non-manageable Teams answer team-not-found. */
async function manage(req: Request, res: Response) {
  await teams.assertTeamOwner(teamContext(res).principal, teamId(req))
  return teamContext(res).organizationId
}

export const list = teamEndpoint(async (req, res) => {
  const { principal, organizationId } = teamContext(res)
  await teams.retrieve(principal, teamId(req))
  return sendProjectsList(
    res,
    await service.listTeamWorkflowStates(organizationId, teamId(req)),
    req.baseUrl
  )
})

export const customize = teamEndpoint(async (req, res) =>
  sendProjectsList(
    res,
    await service.customizeTeamWorkflow(await manage(req, res), teamId(req)),
    req.baseUrl
  )
)

export const create = teamEndpoint(async (req, res) => {
  const organizationId = await manage(req, res)
  const body = createTeamWorkflowStateBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.createTeamWorkflowState(organizationId, teamId(req), body),
    201
  )
})

export const update = teamEndpoint(async (req, res) => {
  const organizationId = await manage(req, res)
  const body = updateTeamWorkflowStateBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.updateTeamWorkflowState(
      organizationId,
      teamId(req),
      req.params.stateId as string,
      body
    )
  )
})

export const reorder = teamEndpoint(async (req, res) => {
  const organizationId = await manage(req, res)
  const body = reorderTeamWorkflowStatesBodySchema.parse(req.body)
  return sendProjectsList(
    res,
    await service.reorderTeamWorkflowStates(
      organizationId,
      teamId(req),
      body.stateIds
    ),
    req.baseUrl
  )
})

export const archive = teamEndpoint(async (req, res) => {
  const organizationId = await manage(req, res)
  const body = archiveTeamWorkflowStateBodySchema.parse(req.body ?? {})
  const { principal } = teamContext(res)
  const userId = getSessionPrincipal(res)?.userId
  return sendProjectsResult(
    res,
    await service.archiveTeamWorkflowState(
      organizationId,
      teamId(req),
      req.params.stateId as string,
      body.replacementStateId,
      userId
        ? { type: 'user', id: userId }
        : { type: 'system', id: principal.membershipId }
    )
  )
})
