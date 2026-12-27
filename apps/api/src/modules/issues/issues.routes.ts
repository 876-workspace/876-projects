import { Router, type RequestHandler } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { createCommentsRouter } from '../comments/comments.routes.js'
import { createCustomFieldValuesRouter } from '../work-structure/work-structure.routes.js'
import * as duplicateEvidence from './duplicate-evidence.controller.js'
import { answerIssueCheck, markIssueCheck } from './issue-check.js'
import * as issueLinksController from './issue-links.controller.js'
import * as controller from './issues.controller.js'
import {
  bulkIssueTeamAuthorization,
  issueTeamAuthorization,
} from './issue-team-authorization.js'

export function createIssuesRouter(
  teamAuthorization: ReturnType<
    typeof issueTeamAuthorization
  > = issueTeamAuthorization(),
  createHandler: RequestHandler = controller.create
): Router {
  const router = Router({ mergeParams: true })

  router.use(
    '/:issueRef/comments',
    requireInternalKeyOrSession({
      module: 'issues',
      anyPermission: [
        'comments.view',
        'comments.create',
        'comments.edit',
        'comments.delete',
      ],
    }),
    teamAuthorization,
    createCommentsRouter()
  )
  router.use(
    '/:issueRef/custom-field-values',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.view',
    }),
    teamAuthorization,
    createCustomFieldValuesRouter()
  )

  router.get(
    '/',
    requireInternalKeyOrSession({
      operatorRead: true,
      module: 'issues',
      permission: 'issues.view',
    }),
    teamAuthorization,
    controller.list
  )
  router.post(
    '/',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.create',
    }),
    teamAuthorization,
    createHandler
  )
  router.post(
    '/check',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.create',
    }),
    teamAuthorization,
    markIssueCheck,
    createHandler,
    answerIssueCheck
  )
  router.patch(
    '/bulk',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.edit',
    }),
    bulkIssueTeamAuthorization(),
    controller.bulkUpdate
  )
  for (const [path, handler] of [
    ['/counts', controller.counts],
    ['/view-fields', controller.viewFields],
  ] as const)
    router.get(
      path,
      requireInternalKeyOrSession({
        operatorRead: true,
        module: 'issues',
        permission: 'issues.view',
      }),
      teamAuthorization,
      handler
    )
  router.get(
    '/neighbours',
    requireInternalKeyOrSession({
      operatorRead: true,
      module: 'issues',
      permission: 'issues.view',
    }),
    teamAuthorization,
    controller.neighbours
  )
  router.get(
    '/:issueRef',
    requireInternalKeyOrSession({
      operatorRead: true,
      module: 'issues',
      permission: 'issues.view',
    }),
    teamAuthorization,
    controller.retrieve
  )
  router.patch(
    '/:issueRef',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.edit',
    }),
    teamAuthorization,
    controller.update
  )
  router.post(
    '/:issueRef/sub-issues',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.create',
    }),
    teamAuthorization,
    controller.createSubIssues
  )
  router.post(
    '/:issueRef/reorder',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.edit',
    }),
    teamAuthorization,
    controller.reorder
  )
  router.post('/:issueRef/duplicate-evidence/preview',
    requireInternalKeyOrSession({ module: 'issues', permission: 'issues.edit' }),
    teamAuthorization, duplicateEvidence.preview)
  router.post('/:issueRef/duplicate-evidence',
    [requireInternalKey, requireModules('issues'), teamAuthorization], duplicateEvidence.apply)
  router.get('/:issueRef/consolidated-evidence',
    [requireInternalKey, requireModules('issues'), teamAuthorization], duplicateEvidence.list)
  router.post(
    '/:issueRef/mark-duplicate',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.edit',
    }),
    teamAuthorization,
    issueLinksController.markDuplicate
  )
  router.post(
    '/:issueRef/archive',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.edit',
    }),
    teamAuthorization,
    controller.archive
  )
  router.post(
    '/:issueRef/restore',
    requireInternalKeyOrSession({
      module: 'issues',
      permission: 'issues.edit',
    }),
    teamAuthorization,
    controller.restore
  )
  router.delete(
    '/:issueRef',
    [requireInternalKey, requireModules('issues'), teamAuthorization],
    controller.remove
  )
  router.patch(
    '/:issueRef/client-visibility',
    [requireInternalKey, requireModules('issues'), teamAuthorization],
    controller.setVisibility
  )
  router.get(
    '/:issueRef/events',
    [requireInternalKey, requireModules('issues'), teamAuthorization],
    controller.listEvents
  )
  router.get(
    '/:issueRef/relations',
    [requireInternalKey, requireModules('issues'), teamAuthorization],
    issueLinksController.listRelations
  )
  router.post(
    '/:issueRef/relations',
    [requireInternalKey, requireModules('issues'), teamAuthorization],
    issueLinksController.createRelation
  )
  router.delete(
    '/:issueRef/relations/:id',
    [requireInternalKey, requireModules('issues'), teamAuthorization],
    issueLinksController.removeRelation
  )
  router.get(
    '/:issueRef/dependencies',
    [requireInternalKey, requireModules('issues'), teamAuthorization],
    issueLinksController.listDependencies
  )
  router.post(
    '/:issueRef/dependencies',
    [requireInternalKey, requireModules('issues'), teamAuthorization],
    issueLinksController.createDependency
  )
  router.post(
    '/:issueRef/dependencies/schedule-suggestion',
    [requireInternalKey, requireModules('issues'), teamAuthorization],
    issueLinksController.suggestSchedule
  )
  router.patch(
    '/:issueRef/dependencies/:id',
    [requireInternalKey, requireModules('issues'), teamAuthorization],
    issueLinksController.updateDependency
  )
  router.delete(
    '/:issueRef/dependencies/:id',
    [requireInternalKey, requireModules('issues'), teamAuthorization],
    issueLinksController.removeDependency
  )

  return router
}
