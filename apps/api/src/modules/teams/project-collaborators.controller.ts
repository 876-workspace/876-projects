import type { Request, Response } from 'express'
import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import { teamContext, teamEndpoint } from './teams.controller.js'
import * as service from './project-collaborators.service.js'
import {
  projectCollaboratorInputSchema,
  projectCollaboratorRoleInputSchema,
} from './project-collaborators.schemas.js'

export const list = teamEndpoint(async (req: Request, res: Response) => {
  const { principal } = teamContext(res)
  return sendProjectsList(
    res,
    await service.list(principal, String(req.params.projectId)),
    req.baseUrl
  )
})
export const add = teamEndpoint(async (req: Request, res: Response) => {
  const { principal, people } = teamContext(res)
  const input = projectCollaboratorInputSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.add(
      principal,
      String(req.params.projectId),
      input.membershipId,
      input.role,
      people
    ),
    201
  )
})
export const update = teamEndpoint(async (req: Request, res: Response) => {
  const { principal, people } = teamContext(res)
  const input = projectCollaboratorRoleInputSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.updateRole(
      principal,
      String(req.params.projectId),
      String(req.params.membershipId),
      input.role,
      people
    )
  )
})
export const remove = teamEndpoint(async (req: Request, res: Response) => {
  const { principal } = teamContext(res)
  return sendProjectsResult(
    res,
    await service.remove(
      principal,
      String(req.params.projectId),
      String(req.params.membershipId)
    )
  )
})
