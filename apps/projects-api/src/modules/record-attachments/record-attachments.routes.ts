import { Router, type Request, type Response } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { sendProjectsResult, toClientError } from '../../http/result.js'
import {
  listRecordAttachmentsQuerySchema,
  readRecordAttachmentContentQuerySchema,
  recordAttachmentParamsSchema,
} from './record-attachments.schemas.js'
import * as service from './record-attachments.service.js'

function actorUserId(req: { header(name: string): string | undefined }) {
  return req.header('x-876-actor-user-id') ?? null
}

export function createRecordAttachmentsRouter() {
  const router = Router({ mergeParams: true })

  router.get(
    '/',
    [requireInternalKey, requireModules('projects')],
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
          },
          actorUserId(req)
        )
      )
    }
  )

  router.get(
    '/:fileId/content',
    [requireInternalKey, requireModules('projects')],
    async (req: Request, res: Response) => {
      const p = recordAttachmentParamsSchema.parse(req.params)
      const query = readRecordAttachmentContentQuerySchema.parse(req.query)
      const result = await service.readContent(
        p.organizationId,
        p.fileId,
        {
          resourceType: query.resourceType,
          resourceId: query.resourceId,
        },
        actorUserId(req)
      )
      if (result.error !== null)
        return res
          .status(result.error.httpStatus)
          .json({ data: null, error: toClientError(result.error) })
      res.setHeader('Content-Type', result.data.contentType)
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('Cache-Control', 'private, no-store')
      res.setHeader('Content-Length', String(result.data.bytes.byteLength))
      return res.status(200).send(result.data.bytes)
    }
  )

  return router
}
