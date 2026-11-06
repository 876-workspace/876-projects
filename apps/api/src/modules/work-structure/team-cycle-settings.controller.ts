import { sendProjectsResult } from '../../http/result.js'
import { teamContext, teamEndpoint } from '../teams/teams.controller.js'
import * as teams from '../teams/teams.service.js'
import { teamCycleSettingsSchema } from './team-cycle-settings.schemas.js'
import * as service from './team-cycle-settings.service.js'

export const get = teamEndpoint(async (req, res) => {
  const { principal } = teamContext(res)
  const teamId = req.params.teamId as string
  await teams.retrieve(principal, teamId)
  return sendProjectsResult(
    res,
    await service.getSettings(principal.tenantId, teamId)
  )
})

export const put = teamEndpoint(async (req, res) => {
  const { principal } = teamContext(res)
  const teamId = req.params.teamId as string
  await teams.assertTeamOwner(principal, teamId)
  return sendProjectsResult(
    res,
    await service.putSettings(
      principal.tenantId,
      teamId,
      teamCycleSettingsSchema.parse(req.body)
    )
  )
})
