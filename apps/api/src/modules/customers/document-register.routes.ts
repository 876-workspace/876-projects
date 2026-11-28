import type { Request, Router } from 'express'
import type { CustomersRouterHelpers } from './kernel/host.js'
import { sendProjectsList, sendProjectsResult } from './kernel/result.js'
import { createRequireManageScope } from './route-auth.js'
import type { DocumentRegisterService } from './document-register.service.js'

export function mountDocumentRegisterRoutes(router: Router, helpers: CustomersRouterHelpers, service: DocumentRegisterService) {
  const read = createRequireManageScope(helpers.authorizeProjectsScope, 'read')
  const write = createRequireManageScope(helpers.authorizeProjectsScope, 'write')
  const gate = helpers.requireModules('customers')
  const org = (req: Request) => String(req.params.organizationId ?? '')
  const id = (req: Request) => String(req.params.entryId ?? '')
  router.get('/document-register', read, gate, async (req, res) => { sendProjectsList(res, await service.list(org(req), req.query), req.originalUrl) })
  router.post('/document-register', write, gate, async (req, res) => { sendProjectsResult(res, await service.create(org(req), req.body), 201) })
  router.get('/document-register/:entryId', read, gate, async (req, res) => { sendProjectsResult(res, await service.get(org(req), id(req))) })
  router.patch('/document-register/:entryId', write, gate, async (req, res) => { sendProjectsResult(res, await service.update(org(req), id(req), req.body)) })
  router.delete('/document-register/:entryId', write, gate, async (req, res) => { sendProjectsResult(res, await service.delete(org(req), id(req))) })
}
