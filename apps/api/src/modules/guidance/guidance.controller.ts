import { z } from 'zod'
import type { Request, Response } from 'express'
import {
  guidanceArtifactInputSchema,
  guidanceRevisionInputSchema,
  guidanceResolveInputSchema,
  guidanceDeliverInputSchema,
  guidanceScopeTypeSchema,
} from '@876/projects/guidance'
import { authorizeProjectsScope } from '../../http/scoped-auth.js'
import { sendProjectsResult, sendProjectsError } from '../../http/result.js'
import * as service from './guidance.service.js'

const params = z.object({
  organizationId: z.string(),
  slug: z.string().optional(),
})
const scopeQuery = z.object({
  scopeType: guidanceScopeTypeSchema.default('system'),
  scopeId: z.string().min(1).nullable().default(null),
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
      projectId: z.string().min(1).optional(),
    })
    .parse(req.query)
  return sendProjectsResult(
    res,
    await service.retrieve(p.organizationId, p.slug, q)
  )
}
export async function list(req: Request, res: Response) {
  return sendProjectsResult(
    res,
    await service.list(params.parse(req.params).organizationId)
  )
}
export async function detail(req: Request, res: Response) {
  const p = params.extend({ slug: z.string() }).parse(req.params)
  return sendProjectsResult(
    res,
    await service.detail(p.organizationId, p.slug, scopeQuery.parse(req.query))
  )
}
export async function mutate(req: Request, res: Response) {
  const decision = await authorizeProjectsScope(req, 'projects.platform.manage')
  if (!decision.ok) return sendProjectsError(res, 'projects/forbidden')
  // Audit the authenticated service identity, never a model-supplied actor header.
  const actorId = decision.principal.appId
  const { organizationId, slug } = params.parse(req.params)
  if (!slug)
    return sendProjectsResult(
      res,
      await service.create(
        organizationId,
        guidanceArtifactInputSchema.parse(req.body),
        actorId
      ),
      201
    )
  const scope = scopeQuery.parse(req.query)
  if (req.path.endsWith('/revisions'))
    return sendProjectsResult(
      res,
      await service.draft(
        organizationId,
        slug,
        scope,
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
  return sendProjectsResult(
    res,
    await service.release(organizationId, slug, scope, input, actorId)
  )
}
