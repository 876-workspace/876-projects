import type { Request, Response } from 'express'
import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import { teamContext, teamEndpoint } from './teams.controller.js'
import * as service from './teams.service.js'
import { projectTeamInputSchema, projectTeamRoleSchema } from './project-teams.schemas.js'

export const list = teamEndpoint(async (req: Request, res: Response) => {
  const { principal } = teamContext(res)
  return sendProjectsList(
    res,
    await service.listProjectTeams(
      principal,
      req.params.projectId as string
    ),
    req.baseUrl
  )
})

export const attach = teamEndpoint(async (req: Request, res: Response) => {
  const { principal } = teamContext(res)
  const input = projectTeamInputSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.attachProjectTeam(
      principal,
      req.params.projectId as string,
      input.teamId,
      input.role
    ),
    201
  )
})

export const update = teamEndpoint(async (req: Request, res: Response) => {
  const { principal } = teamContext(res)
  const input = projectTeamRoleSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.attachProjectTeam(
      principal,
      req.params.projectId as string,
      req.params.teamId as string,
      input.role
    )
  )
})

export const remove = teamEndpoint(async (req: Request, res: Response) => {
  const { principal } = teamContext(res)
  return sendProjectsResult(
    res,
    await service.removeProjectTeam(
      principal,
      req.params.projectId as string,
      req.params.teamId as string
    )
  )
})
