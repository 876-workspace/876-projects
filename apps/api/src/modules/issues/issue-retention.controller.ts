import { z } from 'zod'
import {
  issueRetentionUpdateSchema,
  issueRetentionWindowSchema,
} from '@876/projects/contracts'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { teamContext, teamEndpoint } from '../teams/teams.controller.js'
import { assertTeamOwner } from '../teams/teams.service.js'
import {
  eligibleCount,
  getPolicy,
  setPolicy,
} from './issue-retention.repository.js'

async function authorizedTeam(
  req: { params: unknown },
  res: Parameters<typeof teamContext>[0]
) {
  const { principal } = teamContext(res)
  const { teamId } = z
    .object({ teamId: z.string().trim().min(1) })
    .parse(req.params)
  await assertTeamOwner(principal, teamId)
  return { tenantId: principal.tenantId, teamId }
}

export const get = teamEndpoint(async (req, res) => {
  const team = await authorizedTeam(req, res)
  const policy = await getPolicy(team)
  if (!policy) return sendProjectsError(res, 'projects/team-not-found')
  return sendProjectsResult(res, {
    data: { days: policy.issueArchiveRetentionDays },
    error: null,
  })
})

export const preview = teamEndpoint(async (req, res) => {
  const team = await authorizedTeam(req, res)
  const { days } = z
    .strictObject({ days: issueRetentionWindowSchema })
    .parse(req.body)
  const checkedAt = nowUnixSeconds()
  const eligible = await eligibleCount(team, days, checkedAt)
  return sendProjectsResult(res, {
    data: { days, eligible, checkedAt },
    error: null,
  })
})

export const put = teamEndpoint(async (req, res) => {
  const team = await authorizedTeam(req, res)
  const { days, expectedDays, previewCount } = issueRetentionUpdateSchema.parse(
    req.body
  )
  const now = nowUnixSeconds()
  if (
    days !== null &&
    (previewCount === null ||
      previewCount !== (await eligibleCount(team, days, now)))
  )
    return sendProjectsError(res, 'projects/issue-retention-preview-changed')
  const changed = await setPolicy(team, days, expectedDays, now)
  if (!changed.count)
    return sendProjectsError(res, 'projects/issue-retention-conflict')
  return sendProjectsResult(res, { data: { days }, error: null })
})
