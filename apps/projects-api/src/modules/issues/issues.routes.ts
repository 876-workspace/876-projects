import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { createCommentsRouter } from '../comments/comments.routes.js'
import { createCustomFieldValuesRouter } from '../work-structure/work-structure.routes.js'
import * as issueLinksController from './issue-links.controller.js'
import * as controller from './issues.controller.js'

export function createIssuesRouter(): Router {
  const router = Router({ mergeParams: true })

  router.use('/:issueRef/comments', createCommentsRouter())
  router.use('/:issueRef/custom-field-values', createCustomFieldValuesRouter())

  router.get(
    '/',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.view',
    }),
    controller.list
  )
  router.post(
    '/',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.create',
    }),
    controller.create
  )
  router.get(
    '/:issueRef',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.view',
    }),
    controller.retrieve
  )
  router.patch(
    '/:issueRef',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.edit',
    }),
    controller.update
  )
  router.post(
    '/:issueRef/archive',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.edit',
    }),
    controller.archive
  )
  router.post(
    '/:issueRef/restore',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.edit',
    }),
    controller.restore
  )
  router.delete(
    '/:issueRef',
    [requireInternalKey, requireModules('issues')],
    controller.remove
  )
  router.patch(
    '/:issueRef/client-visibility',
    [requireInternalKey, requireModules('issues')],
    controller.setVisibility
  )
  router.get(
    '/:issueRef/events',
    [requireInternalKey, requireModules('issues')],
    controller.listEvents
  )
  router.get(
    '/:issueRef/relations',
    [requireInternalKey, requireModules('issues')],
    issueLinksController.listRelations
  )
  router.post(
    '/:issueRef/relations',
    [requireInternalKey, requireModules('issues')],
    issueLinksController.createRelation
  )
  router.delete(
    '/:issueRef/relations/:id',
    [requireInternalKey, requireModules('issues')],
    issueLinksController.removeRelation
  )
  router.get(
    '/:issueRef/dependencies',
    [requireInternalKey, requireModules('issues')],
    issueLinksController.listDependencies
  )
  router.post(
    '/:issueRef/dependencies',
    [requireInternalKey, requireModules('issues')],
    issueLinksController.createDependency
  )
  router.post(
    '/:issueRef/dependencies/schedule-suggestion',
    [requireInternalKey, requireModules('issues')],
    issueLinksController.suggestSchedule
  )
  router.patch(
    '/:issueRef/dependencies/:id',
    [requireInternalKey, requireModules('issues')],
    issueLinksController.updateDependency
  )
  router.delete(
    '/:issueRef/dependencies/:id',
    [requireInternalKey, requireModules('issues')],
    issueLinksController.removeDependency
  )

  return router
}
