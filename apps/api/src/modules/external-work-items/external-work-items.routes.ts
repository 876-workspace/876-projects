import { requireModules } from '../../http/module-access.js'
import { Router } from 'express'
import { requireInternalKey } from '../../http/internal-auth.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { guardIssue } from '../delivery/delivery.access.js'
import { requireProjectAccessByMethod } from '../software/project-access.js'
import { externalWorkItemsOpenApi } from './external-work-items.docs.js'
import * as controller from './external-work-items.controller.js'

export function createExternalWorkItemsRouter() {
  const router = Router({ mergeParams: true })
  const read = requireInternalKeyOrSession({
    module: 'issues',
    permission: 'issues.view',
  })
  const write = requireInternalKeyOrSession({
    module: 'issues',
    permission: 'issues.edit',
  })
  router.get('/github/openapi', read, (_req, res) =>
    res.json(externalWorkItemsOpenApi)
  )
  router.put(
    '/github/installation',
    [requireInternalKey, requireModules('integrations')],
    controller.registerInstallation
  )
  router.get(
    '/issues/:issueRef/external-work-items',
    read,
    guardIssue,
    controller.list
  )
  router.post(
    '/issues/:issueRef/github/preview',
    read,
    guardIssue,
    controller.preview
  )
  router.post(
    '/issues/:issueRef/github/publish',
    write,
    guardIssue,
    controller.publish
  )
  router.post(
    '/issues/:issueRef/github/link',
    write,
    guardIssue,
    controller.link
  )
  router.get('/issues/:issueRef/github/:id', read, guardIssue, controller.get)
  router.post(
    '/issues/:issueRef/github/:id/refresh',
    write,
    guardIssue,
    controller.refresh
  )
  router.patch(
    '/issues/:issueRef/github/:id',
    write,
    guardIssue,
    controller.update
  )
  router.delete(
    '/issues/:issueRef/github/:id',
    write,
    guardIssue,
    controller.unlink
  )
  router.get(
    '/projects/:projectId/github',
    read,
    requireProjectAccessByMethod,
    controller.getConfig
  )
  router.put(
    '/projects/:projectId/github',
    [
      requireInternalKey,
      requireModules('integrations'),
      requireProjectAccessByMethod,
    ],
    controller.saveConfig
  )
  router.put(
    '/repositories/:repositoryId/github',
    [requireInternalKey, requireModules('integrations')],
    controller.connect
  )
  return router
}
