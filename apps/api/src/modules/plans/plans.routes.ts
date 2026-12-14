import { requireWorkspaceExport } from '../tenants/export-policy.js'
import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import {
  planCreateSchema,
  planUpdateSchema,
  plansQuerySchema,
  planLinksSchema,
  planWorkSchema,
  planFeedbackCreateSchema,
  planFeedbackResolveSchema,
  planFeedbackQuerySchema,
} from '@876/projects/contracts'
import { requireInternalKey } from '../../http/internal-auth.js'
import { isAgentRequest } from '../../http/person-attestation.js'
import {
  requireProjectAccess,
  requireProjectAccessByMethod,
  requireProjectAccessVia,
} from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import { resolvePlanById } from './plans.reads.js'
import {
  requireInternalKeyOrSession,
  getActorUserId,
  getSessionUserId,
} from '../../http/session-auth.js'
import { requireModules } from '../../http/module-access.js'
import {
  sendProjectsError,
  sendProjectsList,
  sendProjectsResult,
} from '../../http/result.js'
import {
  projectParamsSchema,
  planIdParamsSchema,
  summariesQuerySchema,
  planDocumentsQuerySchema,
  planDocumentQuerySchema,
  planDocumentParamsSchema,
} from './plans.schemas.js'
import {
  phaseNoteCreateSchema,
  phaseNotesQuerySchema,
  planPhaseCreateSchema,
  planPhaseIssuesSchema,
  planPhaseParamsSchema,
  planPhaseUpdateSchema,
} from './plan-phases.schemas.js'
import * as phases from './plan-phases.service.js'
import { buildPhaseDocsDraft } from '../delivery/index.js'
import * as service from './plans.service.js'
import * as lineage from './lineage.service.js'
import * as pageService from './plans.service.js'

const planParamsSchema = planIdParamsSchema

const linksBodySchema = z.strictObject({
  associations: planLinksSchema,
  authorUserId: z.string().min(1).optional(),
  authorExecutionId: z.string().min(1).optional(),
})

/**
 * Feedback is human-only. A verified session names its own user. The web BFF
 * authenticates the session itself and attests the user over a service
 * credential, as other first-party writes do. Agents, delegated workers and
 * unattested service calls are refused.
 */
export function getFeedbackAuthorId(
  req: Request,
  res: Response,
  attestedUserId: string | undefined
): string | null {
  if (isAgentRequest(req, res)) return null
  const sessionUserId = getSessionUserId(res)
  if (sessionUserId) return sessionUserId
  if (res.locals.projectsAuth?.role !== 'service') return null
  return attestedUserId?.trim() || null
}

export function createPlansRouter() {
  const router = Router({ mergeParams: true })
  router.post(
    '/-/exhibits/describe',
    [
      requireInternalKey,
      requireModules('delivery'),
      // A POST that only reads: a viewer may render exhibits.
      requireProjectAccess('read'),
    ],
    async (req: Request, res: Response) => {
      const p = projectParamsSchema.parse(req.params)
      const { ids } = z
        .strictObject({ ids: z.array(z.string().min(1)).min(1).max(10) })
        .parse(req.body)
      return sendProjectsResult(
        res,
        await service.describeExhibits(p.organizationId, p.projectId, ids)
      )
    }
  )
  router.get(
    '/-/summaries',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    async (req: Request, res: Response) => {
      const p = projectParamsSchema.parse(req.params)
      const q = summariesQuerySchema.parse(req.query)
      return sendProjectsList(
        res,
        await pageService.listPageSummaries(p.organizationId, p.projectId, {
          limit: q.limit ?? 25,
          starting_after: q.starting_after,
          issue_id: q.issueId,
          run_id: q.runId,
        }),
        `/v1/organizations/${p.organizationId}/projects/${p.projectId}/plans/-/summaries`
      )
    }
  )
  router.post(
    '/:planId/supersede',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await lineage.supersede(
          p.organizationId,
          p.projectId,
          p.planId,
          req.body
        ),
        201
      )
    }
  )
  router.get(
    '/:planId/lineage',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      return sendProjectsList(
        res,
        await lineage.lineage(p.organizationId, p.projectId, p.planId),
        `/v1/organizations/${p.organizationId}/projects/${p.projectId}/plans/${p.planId}/lineage`
      )
    }
  )
  router.post(
    '/:planId/work',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      const body = z
        .strictObject({
          input: planWorkSchema,
          authorUserId: z.string().min(1).optional(),
        })
        .parse(req.body)
      const actorUserId =
        getActorUserId(req, res) ??
        (!res.locals.projectsDelegation &&
        res.locals.projectsAuth?.role === 'service'
          ? (body.authorUserId ?? null)
          : null)
      if (!actorUserId) {
        return sendProjectsError(res, 'projects/invalid-request', {
          param: 'authorUserId',
          description: 'authorUserId is required.',
        })
      }
      return sendProjectsResult(
        res,
        await service.createWork(
          p.organizationId,
          p.projectId,
          p.planId,
          body.input,
          actorUserId
        ),
        201
      )
    }
  )
  router.get(
    '/',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    async (req: Request, res: Response) => {
      const p = projectParamsSchema.parse(req.params)
      return sendProjectsList(
        res,
        await service.list(
          p.organizationId,
          p.projectId,
          plansQuerySchema.parse(req.query)
        ),
        `/v1/organizations/${p.organizationId}/projects/${p.projectId}/plans`
      )
    }
  )
  router.post(
    '/',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    async (req: Request, res: Response) => {
      const p = projectParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await service.create(
          p.organizationId,
          p.projectId,
          planCreateSchema.parse(req.body)
        ),
        201
      )
    }
  )
  router.get(
    '/:planId',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await service.retrieve(p.organizationId, p.projectId, p.planId)
      )
    }
  )
  router.patch(
    '/:planId',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await service.update(
          p.organizationId,
          p.projectId,
          p.planId,
          planUpdateSchema.parse(req.body)
        )
      )
    }
  )
  router.put(
    '/:planId/links',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      const body = linksBodySchema.parse(req.body)
      const actorUserId =
        getActorUserId(req, res) ??
        (!res.locals.projectsDelegation &&
        res.locals.projectsAuth?.role === 'service'
          ? body.authorUserId
          : undefined)
      return sendProjectsResult(
        res,
        await service.linksUpdate(
          p.organizationId,
          p.projectId,
          p.planId,
          body.associations,
          actorUserId,
          body.authorExecutionId
        )
      )
    }
  )
  const phaseGuards = [
    requireInternalKey,
    requireModules('delivery'),
    requireProjectAccessByMethod,
  ]
  const phasesUrl = (p: {
    organizationId: string
    projectId: string
    planId: string
  }) =>
    `/v1/organizations/${p.organizationId}/projects/${p.projectId}/plans/${p.planId}/phases`
  router.get(
    '/:planId/phases',
    phaseGuards,
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      return sendProjectsList(
        res,
        await phases.listPhases(p.organizationId, p.projectId, p.planId),
        phasesUrl(p)
      )
    }
  )
  router.post(
    '/:planId/phases',
    phaseGuards,
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await phases.createPhase(
          p.organizationId,
          p.projectId,
          p.planId,
          planPhaseCreateSchema.parse(req.body)
        ),
        201
      )
    }
  )
  router.get(
    '/:planId/phases/:phaseId',
    phaseGuards,
    async (req: Request, res: Response) => {
      const p = planPhaseParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await phases.retrievePhase(
          p.organizationId,
          p.projectId,
          p.planId,
          p.phaseId
        )
      )
    }
  )
  router.patch(
    '/:planId/phases/:phaseId',
    phaseGuards,
    async (req: Request, res: Response) => {
      const p = planPhaseParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await phases.updatePhase(
          p.organizationId,
          p.projectId,
          p.planId,
          p.phaseId,
          planPhaseUpdateSchema.parse(req.body)
        )
      )
    }
  )
  router.put(
    '/:planId/phases/:phaseId/issues',
    phaseGuards,
    async (req: Request, res: Response) => {
      const p = planPhaseParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await phases.setPhaseIssues(
          p.organizationId,
          p.projectId,
          p.planId,
          p.phaseId,
          planPhaseIssuesSchema.parse(req.body).issueIds
        )
      )
    }
  )
  router.get(
    '/:planId/phases/:phaseId/docs-draft',
    phaseGuards,
    async (req: Request, res: Response) => {
      const p = planPhaseParamsSchema.parse(req.params)
      return sendProjectsResult(
        res,
        await buildPhaseDocsDraft(
          p.organizationId,
          p.projectId,
          p.planId,
          p.phaseId
        )
      )
    }
  )
  router.get(
    '/:planId/phases/:phaseId/notes',
    phaseGuards,
    async (req: Request, res: Response) => {
      const p = planPhaseParamsSchema.parse(req.params)
      const query = phaseNotesQuerySchema.parse(req.query)
      return sendProjectsList(
        res,
        await phases.listNotes(
          p.organizationId,
          p.projectId,
          p.planId,
          p.phaseId,
          query.limit
        ),
        `${phasesUrl(p)}/${p.phaseId}/notes`
      )
    }
  )
  router.post(
    '/:planId/phases/:phaseId/notes',
    phaseGuards,
    async (req: Request, res: Response) => {
      const p = planPhaseParamsSchema.parse(req.params)
      const actorUserId = getActorUserId(req, res)
      return sendProjectsResult(
        res,
        await phases.addNote(
          p.organizationId,
          p.projectId,
          p.planId,
          p.phaseId,
          phaseNoteCreateSchema.parse(req.body),
          { actorUserId }
        ),
        201
      )
    }
  )
  router.post(
    '/:planId/phases/:phaseId/notes/:noteId/resolve',
    phaseGuards,
    async (req: Request, res: Response) => {
      const p = planPhaseParamsSchema
        .extend({ noteId: z.string().trim().min(1).max(320) })
        .parse(req.params)
      return sendProjectsResult(
        res,
        await phases.resolveNote(
          p.organizationId,
          p.projectId,
          p.planId,
          p.phaseId,
          p.noteId
        )
      )
    }
  )
  router.get(
    '/:planId/history',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      const query = plansQuerySchema
        .pick({ limit: true, starting_after: true })
        .parse(req.query)
      return sendProjectsList(
        res,
        await service.history(p.organizationId, p.projectId, p.planId, query),
        req.originalUrl.split('?')[0]!
      )
    }
  )
  router.get(
    '/:planId/export',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessByMethod,
    ],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      if (!(await requireWorkspaceExport(req, res, p.organizationId))) return
      const query = z
        .strictObject({
          format: z
            .enum(['markdown', 'static-html', 'self-contained-html'])
            .optional(),
          revisionId: z.string().trim().min(1).optional(),
        })
        .parse(req.query)
      return sendProjectsResult(
        res,
        await service.exportPlan(p.organizationId, p.projectId, p.planId, query)
      )
    }
  )
  router.post(
    '/:planId/feedback',
    [
      requireInternalKeyOrSession({
        permission: 'projects.read',
        module: 'delivery',
      }),
      requireProjectAccess('read'),
    ],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      const body = planFeedbackCreateSchema.parse(req.body)
      const humanUserId = getFeedbackAuthorId(req, res, body.authorUserId)
      if (!humanUserId) {
        return sendProjectsError(res, 'projects/forbidden')
      }
      return sendProjectsResult(
        res,
        await service.createFeedback(
          p.organizationId,
          p.projectId,
          p.planId,
          body,
          humanUserId
        ),
        201
      )
    }
  )
  router.get(
    '/:planId/feedback',
    [
      requireInternalKeyOrSession({
        permission: 'projects.read',
        module: 'delivery',
      }),
      requireProjectAccess('read'),
    ],
    async (req: Request, res: Response) => {
      const p = planParamsSchema.parse(req.params)
      const query = planFeedbackQuerySchema.parse(req.query)
      return sendProjectsList(
        res,
        await service.listFeedback(
          p.organizationId,
          p.projectId,
          p.planId,
          query
        ),
        `/v1/organizations/${p.organizationId}/projects/${p.projectId}/plans/${p.planId}/feedback`
      )
    }
  )

  const resolveFeedbackHandler = async (req: Request, res: Response) => {
    const p = projectParamsSchema.parse(req.params)
    const feedbackId = String(req.params.id)
    const body = planFeedbackResolveSchema.parse(req.body)
    return sendProjectsResult(
      res,
      await service.resolveFeedback(
        p.organizationId,
        p.projectId,
        feedbackId,
        body
      )
    )
  }

  router.post(
    '/feedback/:id/resolve',
    [
      requireInternalKeyOrSession({
        permission: 'projects.edit',
        module: 'delivery',
      }),
      requireProjectAccess('write'),
    ],
    resolveFeedbackHandler
  )
  return router
}

/** The project of the plan in `:planId`; null when the plan cannot be found. */
async function projectIdOfPlan(req: Request, organizationId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const plan = await resolvePlanById(tenant.id, String(req.params.planId))
  return plan?.projectId ?? null
}

export function createPlanDocumentsRouter() {
  const router = Router({ mergeParams: true })
  router.get(
    '/:planId/documents',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessVia(projectIdOfPlan),
    ],
    async (req: Request, res: Response) => {
      const p = planDocumentParamsSchema.parse(req.params)
      const query = planDocumentsQuerySchema.parse(req.query)
      return sendProjectsResult(
        res,
        await service.listPlanDocuments(p.organizationId, p.planId, query.kind)
      )
    }
  )
  router.get(
    '/:planId/documents/by-path',
    [
      requireInternalKey,
      requireModules('delivery'),
      requireProjectAccessVia(projectIdOfPlan),
    ],
    async (req: Request, res: Response) => {
      const p = planDocumentParamsSchema.parse(req.params)
      const query = planDocumentQuerySchema.parse(req.query)
      return sendProjectsResult(
        res,
        await service.getPlanDocument(p.organizationId, p.planId, query.path)
      )
    }
  )
  return router
}
