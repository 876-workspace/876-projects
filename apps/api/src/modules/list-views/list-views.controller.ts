import type { Request, Response } from 'express'
import { z } from 'zod'
import {
  createListViewSchema,
  duplicateListViewSchema,
  listViewIdSchema,
  updateListViewSchema,
  viewOptionRecordSchema,
} from '@876/projects/list-views'
import { resourceKeySchema } from '@876/projects/views'

import {
  parseRequestInput,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import {
  actorFromRequest,
  readableTeamIdsFor,
} from '../software/project-access.js'
import { listViewerFrom } from './list-views.viewer.js'
import * as service from './list-views.service.js'
import { viewOptions } from './view-options.service.js'

const organizationParams = z.object({ organizationId: z.string().min(1) })
const viewParams = organizationParams.extend({ viewId: listViewIdSchema })
const listQuery = z.strictObject({
  resource: resourceKeySchema,
  projectId: z.string().trim().min(1).max(160).optional(),
})

const id = z.string().trim().min(1).max(160)
const optionsQuery = z.strictObject({
  record: viewOptionRecordSchema,
  q: z.string().trim().max(200).optional(),
  cursor: id.optional(),
  ids: z
    .string()
    .transform((value) => value.split(',').filter(Boolean))
    .pipe(z.array(id).min(1).max(100))
    .optional(),
  projectId: id.optional(),
})

export async function options(req: Request, res: Response) {
  const { organizationId } = organizationParams.parse(req.params)
  const query = parseRequestInput(optionsQuery, req.query, {
    rootParam: 'query',
  })
  if (query.error !== null) return sendProjectsResult(res, query)
  const { readableProjectIds } = listViewerFrom(req, res)
  const { projectId, ...search } = query.data
  // A project narrows what the caller may read; it never adds to it.
  const projectIds =
    projectId === undefined
      ? readableProjectIds
      : new Set(
          readableProjectIds === null || readableProjectIds.has(projectId)
            ? [projectId]
            : []
        )
  return sendProjectsResult(
    res,
    await viewOptions(organizationId, search, {
      projectIds,
      teamIds: await readableTeamIdsFor(actorFromRequest(req, res)),
    })
  )
}

export async function list(req: Request, res: Response) {
  const { organizationId } = organizationParams.parse(req.params)
  const query = parseRequestInput(listQuery, req.query, { rootParam: 'query' })
  if (query.error !== null) return sendProjectsResult(res, query)
  const result = await service.list(
    organizationId,
    query.data,
    listViewerFrom(req, res)
  )
  return sendProjectsList(
    res,
    result.error === null
      ? { data: { items: result.data, hasMore: false }, error: null }
      : result,
    `/v1/organizations/${organizationId}/list-views`
  )
}

export async function create(req: Request, res: Response) {
  const { organizationId } = organizationParams.parse(req.params)
  const body = parseRequestInput(createListViewSchema, req.body, {
    rootParam: 'body',
  })
  if (body.error !== null) return sendProjectsResult(res, body)
  return sendProjectsResult(
    res,
    await service.create(organizationId, body.data, listViewerFrom(req, res)),
    201
  )
}

export async function retrieve(req: Request, res: Response) {
  const { organizationId, viewId } = viewParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieve(organizationId, viewId, listViewerFrom(req, res))
  )
}

export async function update(req: Request, res: Response) {
  const { organizationId, viewId } = viewParams.parse(req.params)
  const body = parseRequestInput(updateListViewSchema, req.body, {
    rootParam: 'body',
  })
  if (body.error !== null) return sendProjectsResult(res, body)
  return sendProjectsResult(
    res,
    await service.update(
      organizationId,
      viewId,
      body.data,
      listViewerFrom(req, res)
    )
  )
}

export async function duplicate(req: Request, res: Response) {
  const { organizationId, viewId } = viewParams.parse(req.params)
  const body = parseRequestInput(duplicateListViewSchema, req.body ?? {}, {
    rootParam: 'body',
  })
  if (body.error !== null) return sendProjectsResult(res, body)
  return sendProjectsResult(
    res,
    await service.duplicate(
      organizationId,
      viewId,
      body.data,
      listViewerFrom(req, res)
    ),
    201
  )
}

export async function remove(req: Request, res: Response) {
  const { organizationId, viewId } = viewParams.parse(req.params)
  return sendProjectsResult(
    res,
    await service.remove(organizationId, viewId, listViewerFrom(req, res))
  )
}
