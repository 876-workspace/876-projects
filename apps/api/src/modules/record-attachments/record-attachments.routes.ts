import { Router, type Request, type Response } from 'express'

import { prisma } from '../../db/index.js'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { sendProjectsResult, toClientError } from '../../http/result.js'
import * as issues from '../issues/index.js'
import * as projects from '../projects/index.js'
import { requireProjectAccessVia } from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import * as workStructure from '../work-structure/index.js'
import {
  listRecordAttachmentsQuerySchema,
  readRecordAttachmentContentQuerySchema,
  recordAttachmentParamsSchema,
} from './record-attachments.schemas.js'
import * as service from './record-attachments.service.js'

function actorUserId(req: { header(name: string): string | undefined }) {
  return req.header('x-876-actor-user-id') ?? null
}

async function projectIdForAttachmentQuery(
  req: Request,
  organizationId: string
): Promise<string | null> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const resourceType = String(req.query.resourceType ?? '')
  const resourceId = String(req.query.resourceId ?? '')
  if (!resourceId) return null
  if (resourceType === 'project') {
    const project = await projects.resolveProject(tenant.id, resourceId)
    return project?.id ?? null
  }
  if (resourceType === 'issue') {
    const issue = await issues.resolveIssue(tenant.id, resourceId)
    return issue?.projectId ?? null
  }
  if (resourceType === 'goal') {
    const goal = await workStructure.resolveGoalById(tenant.id, resourceId)
    return (goal as { projectId?: string | null } | null)?.projectId ?? null
  }
  if (resourceType === 'task-list') {
    const taskList = await workStructure.resolveTaskListById(
      tenant.id,
      resourceId
    )
    return (taskList as { projectId?: string | null } | null)?.projectId ?? null
  }
  if (resourceType === 'comment') {
    const comment = await prisma.comment.findFirst({
      where: { tenantId: tenant.id, id: resourceId },
      select: { issue: { select: { projectId: true } } },
    })
    return comment?.issue?.projectId ?? null
  }
  return null
}

export function createRecordAttachmentsRouter() {
  const router = Router({ mergeParams: true })
  const attachmentRead = [
    requireInternalKey,
    requireModules('projects'),
    requireProjectAccessVia(projectIdForAttachmentQuery, 'read'),
  ]

  router.get(
    '/',
    attachmentRead,
    async (req: Request, res: Response) => {
      const p = recordAttachmentParamsSchema
        .omit({ fileId: true })
        .parse(req.params)
      const query = listRecordAttachmentsQuerySchema.parse(req.query)
      return sendProjectsResult(
        res,
        await service.list(
          p.organizationId,
          {
            resourceType: query.resourceType,
            resourceId: query.resourceId,
            includeComments: query.includeComments,
            ...(query.limit !== undefined ? { limit: query.limit } : {}),
            ...(query.cursor !== undefined ? { cursor: query.cursor } : {}),
          },
          actorUserId(req)
        )
      )
    }
  )

  router.get(
    '/:fileId/content',
    attachmentRead,
    async (req: Request, res: Response) => {
      const p = recordAttachmentParamsSchema.parse(req.params)
      const query = readRecordAttachmentContentQuerySchema.parse(req.query)
      const result = await service.readContent(
        p.organizationId,
        p.fileId,
        {
          resourceType: query.resourceType,
          resourceId: query.resourceId,
          ...(query.offset !== undefined ? { offset: query.offset } : {}),
        },
        actorUserId(req)
      )
      if (result.error !== null)
        return res
          .status(result.error.httpStatus)
          .json({ data: null, error: toClientError(result.error) })
      const start = result.data.startOffset
      const end = start + result.data.bytes.byteLength
      const total = result.data.sizeBytes
      const partial = start > 0 || end < total
      res.setHeader('Content-Type', result.data.contentType)
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('Cache-Control', 'private, no-store')
      res.setHeader('Content-Length', String(result.data.bytes.byteLength))
      res.setHeader(
        'Content-Range',
        end > start ? `bytes ${start}-${end - 1}/${total}` : `bytes */${total}`
      )
      return res.status(partial ? 206 : 200).send(result.data.bytes)
    }
  )

  return router
}
