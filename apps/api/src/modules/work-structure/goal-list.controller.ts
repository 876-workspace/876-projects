import type { Request, Response } from 'express'
import { z } from 'zod'

import { sendProjectsList } from '../../http/result.js'
import { getRequestProjectAccessScope } from '../software/project-access.js'
import {
  organizationParamsSchema,
  goalStatusSchema,
} from './work-structure.schemas.js'
import { listOrganizationGoals } from './goal-list.service.js'

const querySchema = z.strictObject({
  status: goalStatusSchema.optional(),
  teamId: z.string().trim().min(1).optional(),
  ownerUserId: z.string().trim().min(1).optional(),
})

export async function listOrganizationGoalsController(
  req: Request,
  res: Response
) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  const { status, teamId, ownerUserId } = querySchema.parse(req.query)
  const result = await listOrganizationGoals(organizationId, status, { teamId, ownerUserId })
  const scope = getRequestProjectAccessScope(res)
  if (result.error === null && scope && !scope.unrestricted) {
    result.data = result.data.filter((goal) =>
      scope.readableIds.has(goal.projectId)
    )
  }

  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${organizationId}/goals/all`
  )
}
