import type { Request, Response } from 'express'
import { z } from 'zod'

import { sendProjectsList } from '../../http/result.js'
import {
  organizationParamsSchema,
  goalStatusSchema,
} from './work-structure.schemas.js'
import { listOrganizationGoals } from './goal-list.service.js'

const querySchema = z.strictObject({
  status: goalStatusSchema.optional(),
})

export async function listOrganizationGoalsController(
  req: Request,
  res: Response
) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  const { status } = querySchema.parse(req.query)

  return sendProjectsList(
    res,
    await listOrganizationGoals(organizationId, status),
    `/v1/organizations/${organizationId}/goals/all`
  )
}
