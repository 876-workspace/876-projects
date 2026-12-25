import type { Request, Response } from 'express'
import { z } from 'zod'

import { sendProjectsList, sendProjectsResult } from '../../http/result.js'
import { listViewerFrom } from '../list-views/index.js'
import {
  actorFromRequest,
  getRequestProjectAccessScope,
  readableTeamIdsFor,
} from '../software/project-access.js'
import {
  organizationParamsSchema,
  goalStatusSchema,
} from './work-structure.schemas.js'
import { listOrganizationGoals } from './goal-list.service.js'
import { goalCounts, goalViewFields } from './goal-view.js'

const querySchema = z.strictObject({
  status: goalStatusSchema.optional(),
  projectId: z.string().trim().min(1).optional(),
  q: z.string().trim().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  after: z.string().trim().min(1).max(160).optional(),
  teamId: z.string().trim().min(1).optional(),
  ownerUserId: z.string().trim().min(1).optional(),
  view: z.string().trim().min(1).optional(),
  filter: z.string().min(1).optional(),
  sort: z.string().trim().min(1).optional(),
  starting_after: z.string().trim().min(1).max(160).optional(),
  ending_before: z.string().trim().min(1).max(160).optional(),
})

const countsSchema = z.strictObject({
  view: z.string().trim().min(1).optional(),
  filter: z.string().min(1).optional(),
  views: z.string().trim().min(1).optional(),
  group: z.string().trim().min(1).optional(),
  q: z.string().trim().min(1).max(200).optional(),
  projectId: z.string().trim().min(1).optional(),
  teamId: z.string().trim().min(1).optional(),
})

function readableProjects(res: Response) {
  const scope = getRequestProjectAccessScope(res)
  return scope && !scope.unrestricted
    ? { readableProjectIds: [...scope.readableIds] }
    : {}
}

export async function goalCountsController(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await goalCounts(
      organizationId,
      { ...countsSchema.parse(req.query), ...readableProjects(res) },
      listViewerFrom(req, res)
    )
  )
}

export async function goalViewFieldsController(req: Request, res: Response) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await goalViewFields(organizationId, {
      projectIds: readableProjects(res).readableProjectIds,
      teamIds: await readableTeamIdsFor(actorFromRequest(req, res)),
    })
  )
}

export async function listOrganizationGoalsController(
  req: Request,
  res: Response
) {
  const { organizationId } = organizationParamsSchema.parse(req.params)
  const query = querySchema.parse(req.query)
  const result = await listOrganizationGoals(
    organizationId,
    {
      ...query,
      ...(query.after && query.limit === undefined ? { limit: 25 } : {}),
      ...readableProjects(res),
    },
    listViewerFrom(req, res)
  )

  return sendProjectsList(
    res,
    result,
    `/v1/organizations/${organizationId}/goals/all`
  )
}
