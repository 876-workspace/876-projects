import { z } from 'zod'
import type { Request, Response } from 'express'
import {
  guidanceArtifactInputSchema,
  guidanceRevisionInputSchema,
  guidanceResolveInputSchema,
  guidanceDeliverInputSchema,
} from '@876/projects/guidance'
import { authorizeProjectsScope } from '../../http/scoped-auth.js'
import { sendProjectsResult, sendProjectsError } from '../../http/result.js'
import * as service from './guidance.service.js'

const params = z.object({
  organizationId: z.string(),
  slug: z.string().optional(),
})
export async function resolve(req: Request, res: Response) {
  return sendProjectsResult(
    res,
    await service.resolve(
      params.parse(req.params).organizationId,
      guidanceResolveInputSchema.parse(req.body)
    )
  )
}
export async function deliver(req: Request, res: Response) {
  return sendProjectsResult(
    res,
    await service.deliver(
      params.parse(req.params).organizationId,
      guidanceDeliverInputSchema.parse(req.body)
    )
  )
}
export async function retrieve(req: Request, res: Response) {
  const p = params.extend({ slug: z.string() }).parse(req.params)
  const q = z
    .object({
      revision: z.coerce.number().int().positive().optional(),
      channel: z.enum(['stable', 'canary']).default('stable'),
    })
    .parse(req.query)
  return sendProjectsResult(
    res,
    await service.retrieve(p.slug, q.revision, q.channel)
  )
}
export async function list(_req: Request, res: Response) {
  return sendProjectsResult(res, await service.list())
}
export async function detail(req: Request, res: Response) {
  return sendProjectsResult(
    res,
    await service.detail(z.string().parse(req.params.slug))
  )
}
export async function mutate(req: Request, res: Response) {
  const decision = await authorizeProjectsScope(req, 'projects.platform.manage')
  if (!decision.ok) return sendProjectsError(res, 'projects/forbidden')
  // Audit the authenticated service identity, never a model-supplied actor header.
  const actorId = decision.principal.appId
  const slug = z.string().optional().parse(req.params.slug)
  if (!slug)
    return sendProjectsResult(
      res,
      await service.create(
        guidanceArtifactInputSchema.parse(req.body),
        actorId
      ),
      201
    )
  if (req.path.endsWith('/revisions'))
    return sendProjectsResult(
      res,
      await service.draft(
        slug,
        guidanceRevisionInputSchema.parse(req.body),
        actorId
      ),
      201
    )
  const input = z
    .object({
      action: z.enum([
        'publish-canary',
        'promote-stable',
        'rollback',
        'retire',
      ]),
      revisionId: z.string().nullable(),
      expectedRevisionId: z.string().nullable(),
    })
    .strict()
    .parse(req.body)
  return sendProjectsResult(res, await service.release(slug, input, actorId))
}
