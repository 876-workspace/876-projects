import { Router } from 'express'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import * as controller from './releases.controller.js'

export function createReleasesRouter(): Router {
  const router = Router({ mergeParams: true })

  const read = requireInternalKeyOrSession({
    module: 'projects',
    permission: 'projects.view',
  })
  const edit = requireInternalKeyOrSession({
    module: 'projects',
    permission: 'projects.edit',
  })

  router.get('/', read, controller.list)
  router.post('/', edit, controller.create)
  router.get('/:releaseId', read, controller.retrieve)
  router.get('/:releaseId/page', read, controller.page)
  router.patch('/:releaseId', edit, controller.update)
  router.delete('/:releaseId', edit, controller.remove)

  return router
}
