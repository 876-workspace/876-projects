import type { Router, Request, Response } from 'express'
import type { CustomersRouterHelpers } from './kernel/host.js'
import { sendProjectsError, sendProjectsList, sendProjectsResult } from './kernel/result.js'
import { createRequireManageScope } from './route-auth.js'
import type { AgreementsService } from './agreements.service.js'

export function mountAgreementRoutes(router: Router, helpers: CustomersRouterHelpers, service: AgreementsService) {
  const read = createRequireManageScope(helpers.authorizeProjectsScope, 'read')
  const write = createRequireManageScope(helpers.authorizeProjectsScope, 'write')
  const gate = helpers.requireModules('customers')
  const org = (req: Request) => String(req.params.organizationId ?? '')
  const id = (req: Request) => String(req.params.agreementId ?? '')
  const actor = (res: Response) => {
    const locals = res.locals as { session?: { userId?: string }; projectsAuth?: { userId?: string } }
    return locals.session?.userId ?? locals.projectsAuth?.userId ?? ''
  }
  router.get('/agreements', read, gate, async (req, res) => { sendProjectsList(res, await service.list(org(req)), req.originalUrl) })
  router.post('/agreements', write, gate, async (req, res) => { sendProjectsResult(res, await service.create(org(req), req.body), 201) })
  router.get('/agreements/:agreementId', read, gate, async (req, res) => { sendProjectsResult(res, await service.get(org(req), id(req))) })
  router.patch('/agreements/:agreementId', write, gate, async (req, res) => { sendProjectsResult(res, await service.update(org(req), id(req), req.body)) })
  router.post('/agreements/:agreementId/transition', write, gate, async (req, res) => { sendProjectsResult(res, await service.transition(org(req), id(req), req.body)) })
  router.post('/agreements/:agreementId/upload', write, gate, async (req, res) => {
    const user = actor(res)
    if (!user) { sendProjectsError(res, 'projects/unauthorized'); return }
    sendProjectsResult(res, await service.upload(org(req), id(req), user, req.body), 201)
  })
  router.post('/agreements/:agreementId/execute', write, gate, async (req, res) => {
    const user = actor(res)
    if (!user) { sendProjectsError(res, 'projects/unauthorized'); return }
    sendProjectsResult(res, await service.execute(org(req), id(req), user, req.body))
  })
  return router
}
