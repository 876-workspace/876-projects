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
  projectId: z.string().trim().min(1).optional(),
  q: z.string().trim().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  after: z.string().trim().min(1).max(160).optional(),
  teamId: z.string().trim().min(1).optional(),
  ownerUserId: z.string().trim().min(1).optional(),
})

function readableProjects(res: Response) {
  const scope = getRequestProjectAccessScope(res)
  return scope && !scope.unrestricted
    ? { readableProjectIds: [...scope.readableIds] }
    : {}
}

export async function listOrganizationGoalsController(
  req: Request,
  res: Response
) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  const query = querySchema.parse(req.query)
  const result = await listOrganizationGoals(organizationId, {
    ...query,
    ...(query.after && query.limit === undefined ? { limit: 25 } : {}),
    ...readableProjects(res),
  })

  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${organizationId}/goals/all`
  )
}
