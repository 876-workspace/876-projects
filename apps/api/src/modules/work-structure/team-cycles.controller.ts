import { z } from 'zod'

import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import { getError } from '../../http/errors.js'
import { teamContext, teamEndpoint } from '../teams/teams.controller.js'
import * as teams from '../teams/teams.service.js'
import * as service from './cycles.service.js'

const listQuerySchema = z.strictObject({
  status: z.enum(['upcoming', 'active', 'completed']).optional(),
})

export const list = teamEndpoint(async (req, res) => {
  const { principal } = teamContext(res)
  const teamId = req.params.teamId as string
  await teams.retrieve(principal, teamId)
  const query = listQuerySchema.parse(req.query)
  const data = await service.listTeamCycles(
    principal.tenantId,
    teamId,
    query.status
  )
  return sendProjectsList(
    res,
    data,
    `/v1/organizations/${principal.tenantId}/teams/${teamId}/cycles`
  )
})

export const current = teamEndpoint(async (req, res) => {
  const { principal } = teamContext(res)
  const teamId = req.params.teamId as string
  await teams.retrieve(principal, teamId)
  const active = (await service.listTeamCycles(principal.tenantId, teamId, 'active'))[0]
  if (!active)
    return sendProjectsResult(res, {
      data: null,
      error: getError('projects/cycle-not-found'),
    })
  return sendProjectsResult(res, { data: active, error: null })
})
