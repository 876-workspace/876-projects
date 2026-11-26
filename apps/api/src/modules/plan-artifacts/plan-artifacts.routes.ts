import { Router, type Request, type Response } from 'express'
import { PLAN_ARTIFACT_SOURCE_CONTENT_TYPE } from '@876/projects/contracts'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { requireProjectAccessByMethod } from '../software/project-access.js'
import {
  sendProjectsList,
  sendProjectsResult,
  toClientError,
} from '../../http/result.js'
import {
  artifactCreateBodySchema,
  artifactParamsSchema,
  artifactQuerySchema,
  artifactUploadBodySchema,
  artifactVersionBodySchema,
  artifactVersionParamsSchema,
} from './plan-artifacts.schemas.js'
import * as service from './plan-artifacts.service.js'

function actorUserId(req: { header(name: string): string | undefined }) {
  return req.header('x-876-actor-user-id') ?? null
}

export function createPlanArtifactsRouter() {
  const router = Router({ mergeParams: true })

  router.post(
    '/',
    [requireInternalKey, requireModules('delivery'), requireProjectAccessByMethod],
    async (req: Request, res: Response) => {
      const p = artifactParamsSchema
        .omit({ artifactRef: true })
        .parse(req.params)
      const body = artifactCreateBodySchema.parse(req.body)
      return sendProjectsResult(
        res,
        await service.create(p.organizationId, p.projectId, body),
        201
      )
    }
  )

  router.get(
    '/',
    [requireInternalKey, requireModules('delivery'), requireProjectAccessByMethod],
    async (req: Request, res: Response) => {
      const p = artifactParamsSchema
        .omit({ artifactRef: true })
        .parse(req.params)
      const query = artifactQuerySchema.parse(req.query)
      const result = await service.list(p.organizationId, p.projectId, {
        limit: query.limit,
        startingAfter: query.starting_after,
      })
      if (result.error !== null) return sendProjectsResult(res, result)
      return sendProjectsList(
        res,
        {
          data: {
            items: result.data.rows,
            hasMore: result.data.hasMore,
            totalCount: null,
          },
          error: null,
        },
        `/v1/organizations/${p.organizationId}/projects/${p.projectId}/plan-artifacts`
      )
    }
  )

  router.get(
    '/:artifactRef',
    [requireInternalKey, requireModules('delivery'), requireProjectAccessByMethod],
    async (req: Request, res: Response) => {
      const p = artifactParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await service.retrieve(p.organizationId, p.projectId, p.artifactRef)
      )
    }
  )

  router.post(
    '/:artifactRef/uploads',
    [requireInternalKey, requireModules('delivery'), requireProjectAccessByMethod],
    async (req: Request, res: Response) => {
      const p = artifactParamsSchema.parse(req.params)
      const body = artifactUploadBodySchema.parse(req.body)
      return sendProjectsResult(
        res,
        await service.openUpload(
          p.organizationId,
          p.projectId,
          p.artifactRef,
          body,
          actorUserId(req)
        ),
        201
      )
    }
  )

  router.post(
    '/:artifactRef/versions',
    [requireInternalKey, requireModules('delivery'), requireProjectAccessByMethod],
    async (req: Request, res: Response) => {
      const p = artifactParamsSchema.parse(req.params)
      const body = artifactVersionBodySchema.parse(req.body)
      return sendProjectsResult(
        res,
        await service.createVersion(
          p.organizationId,
          p.projectId,
          p.artifactRef,
          body
        ),
        201
      )
    }
  )

  router.get(
    '/:artifactRef/versions/:versionRef',
    [requireInternalKey, requireModules('delivery'), requireProjectAccessByMethod],
    async (req: Request, res: Response) => {
      const p = artifactVersionParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await service.resolve(
          p.organizationId,
          p.projectId,
          p.artifactRef,
          Number(p.versionRef)
        )
      )
    }
  )

  router.get(
    '/:artifactRef/versions/:versionRef/content',
    [requireInternalKey, requireModules('delivery'), requireProjectAccessByMethod],
    async (req: Request, res: Response) => {
      const p = artifactVersionParamsSchema.parse(req.params)
      const result = await service.readContent(
        p.organizationId,
        p.projectId,
        p.artifactRef,
        Number(p.versionRef),
        actorUserId(req)
      )
      if (result.error !== null)
        return res
          .status(result.error.httpStatus)
          .json({ data: null, error: toClientError(result.error) })
      res.setHeader(
        'Content-Type',
        `${PLAN_ARTIFACT_SOURCE_CONTENT_TYPE}; charset=utf-8`
      )
      res.setHeader(
        'Content-Security-Policy',
        result.data.contentSecurityPolicy
      )
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Referrer-Policy', 'no-referrer')
      // Access and revocation can change even though source bytes are immutable.
      res.setHeader('Cache-Control', 'private, no-store')
      res.setHeader('Content-Length', String(result.data.byteSize))
      res.setHeader('ETag', `"sha256-${result.data.contentHash}"`)
      return res.status(200).send(result.data.bytes)
    }
  )

  router.post(
    '/:artifactRef/revoke',
    [requireInternalKey, requireModules('delivery'), requireProjectAccessByMethod],
    async (req: Request, res: Response) => {
      const p = artifactParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await service.revoke(p.organizationId, p.projectId, p.artifactRef)
      )
    }
  )

  router.delete(
    '/:artifactRef',
    [requireInternalKey, requireModules('delivery'), requireProjectAccessByMethod],
    async (req: Request, res: Response) => {
      const p = artifactParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await service.destroy(p.organizationId, p.projectId, p.artifactRef)
      )
    }
  )

  return router
}
