import type { Request, Response, Router } from 'express'
import type { CustomersRouterHelpers } from './kernel/host.js'
import { sendProjectsError, sendProjectsList, sendProjectsResult } from './kernel/result.js'
import { createRequireManageScope } from './route-auth.js'
import type { DeliverablesService } from './deliverables.service.js'

export function mountDeliverableRoutes(router: Router, helpers: CustomersRouterHelpers, service: DeliverablesService) {
  const read = createRequireManageScope(helpers.authorizeProjectsScope, 'read')
  const write = createRequireManageScope(helpers.authorizeProjectsScope, 'write')
  const gate = helpers.requireModules('customers')
  const org = (req: Request) => String(req.params.organizationId ?? '')
  const id = (req: Request) => String(req.params.deliverableId ?? '')
  const actor = (res: Response) => { const locals = res.locals as { session?: { userId?: string }; projectsAuth?: { userId?: string } }; return locals.session?.userId ?? locals.projectsAuth?.userId ?? '' }
  router.get('/deliverables', read, gate, async (req, res) => { sendProjectsList(res, await service.list(org(req), req.query), req.originalUrl) })
  router.get('/engagements/:engagementId/deliverables', read, gate, async (req, res) => { sendProjectsList(res, await service.list(org(req), req.query, String(req.params.engagementId)), req.originalUrl) })
  router.post('/engagements/:engagementId/deliverables', write, gate, async (req, res) => {
    const engagementId = String(req.params.engagementId)
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || (req.body.engagementId !== undefined && req.body.engagementId !== engagementId)) { sendProjectsError(res, 'projects/invalid-request'); return }
    sendProjectsResult(res, await service.create(org(req), { ...req.body, engagementId }), 201)
  })
  router.get('/deliverables/:deliverableId', read, gate, async (req, res) => { sendProjectsResult(res, await service.get(org(req), id(req))) })
  router.patch('/deliverables/:deliverableId', write, gate, async (req, res) => { sendProjectsResult(res, await service.update(org(req), id(req), req.body)) })
  router.post('/deliverables/:deliverableId/transition', write, gate, async (req, res) => { sendProjectsResult(res, await service.transition(org(req), id(req), req.body)) })
  router.post('/deliverables/:deliverableId/evidence/uploads', write, gate, async (req, res) => {
    const user = actor(res)
    if (!user) { sendProjectsError(res, 'projects/unauthorized'); return }
    sendProjectsResult(res, await service.createEvidenceUpload(org(req), id(req), user, req.body), 201)
  })
  router.post('/deliverables/:deliverableId/evidence/uploads/complete', write, gate, async (req, res) => {
    const user = actor(res)
    if (!user) { sendProjectsError(res, 'projects/unauthorized'); return }
    sendProjectsResult(res, await service.completeEvidenceUpload(org(req), id(req), user, req.body))
  })
  return router
}
