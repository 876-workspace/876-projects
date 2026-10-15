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
