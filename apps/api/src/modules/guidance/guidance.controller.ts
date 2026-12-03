import { z } from 'zod'
import type { Request, Response } from 'express'
import {
  guidanceArtifactInputSchema,
  guidancePatchApplicabilityInputSchema,
  guidanceRevisionInputSchema,
  guidanceResolveInputSchema,
  guidanceDeliverInputSchema,
  guidanceScopeTypeSchema,
  instructionArchiveInputSchema,
  guidanceProposeUpstreamInputSchema,
  standardsCheckInputSchema,
  type GuidancePermission,
} from '@876/projects/guidance'
import * as repository from './guidance.repository.js'
import type { GuidanceActor } from './guidance.repository.js'
import { authorizeAnyProjectsScope } from '../../http/scoped-auth.js'
import { sendProjectsResult, sendProjectsError } from '../../http/result.js'
import * as service from './guidance.service.js'
import { archiveInstructions as archiveInstructionsService } from './guidance.instruction-archive.js'

const params = z.object({
  organizationId: z.string(),
  slug: z.string().optional(),
})
const scopeQuery = z.object({
  scopeType: guidanceScopeTypeSchema.default('system'),
  scopeId: z.string().min(1).nullable().default(null),
})
export async function resolve(req: Request, res: Response) {
  if (!(await authorizeGuidanceRead(req, res)))
    return sendProjectsError(res, 'projects/forbidden')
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
      revisionId: z.string().min(1).optional(),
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
  if (!(await authorizeGuidanceRead(req, res)))
    return sendProjectsError(res, 'projects/forbidden')
  return sendProjectsResult(
    res,
    await service.list(params.parse(req.params).organizationId)
  )
}
export async function detail(req: Request, res: Response) {
  if (!(await authorizeGuidanceRead(req, res)))
    return sendProjectsError(res, 'projects/forbidden')
  const p = params.extend({ slug: z.string() }).parse(req.params)
  return sendProjectsResult(
    res,
    await service.detail(p.organizationId, p.slug, scopeQuery.parse(req.query))
  )
}
export async function revision(req: Request, res: Response) {
  if (!(await authorizeGuidanceRead(req, res)))
    return sendProjectsError(res, 'projects/forbidden')
  const p = z
    .object({
      organizationId: z.string(),
      revisionId: z.string(),
      slug: z.string().optional(),
    })
    .parse(req.params)
  return sendProjectsResult(
    res,
    await service.retrieveRevision(p.organizationId, p.revisionId, p.slug)
  )
}
async function authorizeGuidanceRead(
  req: Request,
  res?: Response
): Promise<boolean> {
  if (res?.locals?.projectsAuth?.role === 'worker') return true
  const decision = await authorizeAnyProjectsScope(req, [
    'guidance.read',
    'projects.platform.manage',
  ])
  if (!decision.ok) return false
  // A verified operator must itself hold guidance.read; service-only reads rely on the scope.
  const { operator } = decision.principal
  return operator ? operator.permissions.has('guidance.read') : true
}
/**
 * Authorize a guidance write for the verified operator behind the calling
 * service. The operator comes only from the signed service token: headers and
 * bodies are never consulted, so an unverified claim is ignored and yields no
 * operator. A write without an operator holding the permission is forbidden,
 * even when the service itself is trusted.
 */
async function authorizeGuidance(
  req: Request,
  permission: GuidancePermission
): Promise<GuidanceActor | null> {
  const decision = await authorizeAnyProjectsScope(req, [permission])
  if (!decision.ok) return null
  const { operator, appId, scopes } = decision.principal
  if (!operator) return null
  // Two keys: the calling service must hold the scope and the verified operator the permission.
  if (!scopes.has(permission) || !operator.permissions.has(permission))
    return null
  return {
    actorId: appId,
    serviceAppId: appId,
    operatorId: operator.userId,
    operatorName: operator.displayName,
  }
}

export async function version(req: Request, res: Response) {
  const { organizationId } = params.parse(req.params)
  const { channel } = z
    .object({ channel: z.enum(['stable', 'canary']).default('stable') })
    .parse(req.query)
  res.setHeader('Cache-Control', 'private, max-age=5')
  return sendProjectsResult(res, await service.version(organizationId, channel))
}

export async function mutate(req: Request, res: Response) {
  const isRelease = req.path.endsWith('/releases')
  const actor = await authorizeGuidance(
    req,
    isRelease ? 'guidance.publish' : 'guidance.draft'
  )
  if (!actor) return sendProjectsError(res, 'projects/forbidden')
  const { organizationId, slug } = params.parse(req.params)
  if (!slug)
    return sendProjectsResult(
      res,
      await service.create(
        organizationId,
        guidanceArtifactInputSchema.parse(req.body),
        actor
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
        actor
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
    await service.release(organizationId, slug, scope, input, actor)
  )
}

export async function archiveInstructions(req: Request, res: Response) {
  const p = params.extend({ projectId: z.string().min(1) }).parse(req.params)
  const body = instructionArchiveInputSchema.parse(req.body)
  const actor = repository.serviceActor('instruction-archive')
  return sendProjectsResult(
    res,
    await archiveInstructionsService(p.organizationId, p.projectId, body, actor)
  )
}

export async function promote(req: Request, res: Response) {
  const actor = await authorizeGuidance(req, 'guidance.draft')
  if (!actor) return sendProjectsError(res, 'projects/forbidden')
  const p = params.extend({ guidanceId: z.string().min(1) }).parse(req.params)
  return sendProjectsResult(
    res,
    await service.promote(p.organizationId, p.guidanceId, actor),
    201
  )
}

export async function patchApplicability(req: Request, res: Response) {
  const actor = await authorizeGuidance(req, 'guidance.draft')
  if (!actor) return sendProjectsError(res, 'projects/forbidden')
  const p = params.extend({ guidanceId: z.string().min(1) }).parse(req.params)
  const body = guidancePatchApplicabilityInputSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.patchApplicability(p.organizationId, p.guidanceId, body, actor)
  )
}

export async function forRepository(req: Request, res: Response) {
  if (!(await authorizeGuidanceRead(req, res)))
    return sendProjectsError(res, 'projects/forbidden')
  const p = params.parse(req.params)
  const q = z
    .object({
      repository: z.string().trim().min(1),
      channel: z.enum(['stable', 'canary']).default('stable'),
    })
    .parse(req.query)
  return sendProjectsResult(
    res,
    await service.forRepository(p.organizationId, q.repository, q.channel)
  )
}

/**
 * A proposal is a draft revision that nobody publishes without the owner, so
 * agent credentials may send one: a delegated worker or orchestrator token
 * (capability `guidance.propose`, checked on the worker route) or a machine
 * service credential holding the `guidance.draft` scope. Only a verified
 * operator is checked for the permission; publishing keeps requiring it.
 */
const proposalForbiddenMessage =
  'This credential cannot propose a guidance revision. It needs the guidance.draft scope (service credentials) or the guidance.propose capability (agent credentials). An owner grants guidance.draft to the service app in the organization settings, or issues the agent a credential with guidance.propose.'

async function authorizeProposal(
  req: Request,
  res: Response
): Promise<GuidanceActor | null> {
  const delegation = res.locals?.projectsDelegation
  if (res.locals?.projectsAuth?.role === 'worker' && delegation?.executionId)
    return { actorId: String(delegation.executionId) }
  const decision = await authorizeAnyProjectsScope(req, ['guidance.draft'])
  if (!decision.ok) return null
  const { operator, appId, scopes } = decision.principal
  if (!scopes.has('guidance.draft')) return null
  if (operator && !operator.permissions.has('guidance.draft')) return null
  return {
    actorId: appId,
    serviceAppId: appId,
    operatorId: operator?.userId ?? null,
    operatorName: operator?.displayName ?? null,
  }
}

export async function proposeUpstream(req: Request, res: Response) {
  const actor = await authorizeProposal(req, res)
  if (!actor)
    return sendProjectsError(res, 'projects/forbidden', {
      message: proposalForbiddenMessage,
    })
  const p = params.extend({ guidanceId: z.string().min(1) }).parse(req.params)
  const body = guidanceProposeUpstreamInputSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.proposeUpstream(p.organizationId, p.guidanceId, body, actor),
    201
  )
}

export async function recordStandardsCheck(req: Request, res: Response) {
  if (!(await authorizeGuidanceRead(req, res)))
    return sendProjectsError(res, 'projects/forbidden')
  const p = params.extend({ repositoryId: z.string().min(1) }).parse(req.params)
  const body = standardsCheckInputSchema.parse(req.body)
  return sendProjectsResult(
    res,
    await service.recordStandardsCheck(p.organizationId, p.repositoryId, body),
    201
  )
}
