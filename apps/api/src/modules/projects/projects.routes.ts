import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import * as baselinesController from './baselines.controller.js'
import * as dependenciesController from './project-dependencies.controller.js'
import * as ganttController from './gantt.controller.js'
import * as controller from './projects.controller.js'
import { createProjectTeamsRouter } from '../teams/project-teams.routes.js'
import { createProjectCollaboratorsRouter } from '../teams/project-collaborators.routes.js'

export function createProjectsRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/',
    requireInternalKeyOrSession({
      operatorRead: true,
      module: 'projects',
      permission: 'projects.view',
    }),
    controller.list
  )
  router.use('/:projectId/teams', createProjectTeamsRouter())
  router.use('/:projectId/collaborators', createProjectCollaboratorsRouter())
  router.post(
    '/',
    [requireInternalKey, requireModules('projects')],
    controller.create
  )
  router.post(
    '/identity-backfill',
    requireInternalKey,
    controller.backfillIdentities
  )
  router.get(
    '/baselines/:baselineId',
    [requireInternalKey, requireModules('projects')],
    baselinesController.retrieveBaseline
  )
  router.delete(
    '/baselines/:baselineId',
    [requireInternalKey, requireModules('projects')],
    baselinesController.removeBaseline
  )
  router.get(
    '/:projectId',
    requireInternalKeyOrSession({
      operatorRead: true,
      module: 'projects',
      permission: 'projects.view',
    }),
    controller.retrieve
  )
  router.get(
    '/:projectId/overview',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    controller.overview
  )
  router.get(
    '/:projectId/runs',
    requireInternalKeyOrSession({
      module: 'delivery',
      permission: 'projects.view',
    }),
    controller.runsRollup
  )
  router.get(
    '/:projectId/verification',
    requireInternalKeyOrSession({
      module: 'delivery',
      permission: 'projects.view',
    }),
    controller.verificationRollup
  )
  router.get(
    '/:projectId/progress',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    controller.progress
  )
  router.get(
    '/:projectId/progress/history',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    controller.progressHistory
  )
  router.get(
    '/:projectId/progress/:dimension',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    controller.progressDrilldown
  )
  router.get(
    '/:projectId/labels',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    controller.listLabels
  )
  router.put(
    '/:projectId/labels',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    controller.setLabels
  )
  router.get(
    '/:projectId/dependencies',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    dependenciesController.listDependencies
  )
  router.post(
    '/:projectId/dependencies',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    dependenciesController.addDependency
  )
  router.delete(
    '/:projectId/dependencies/:dependencyId',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    dependenciesController.removeDependency
  )
  router.patch(
    '/:projectId',
    [requireInternalKey, requireModules('projects')],
    controller.update
  )
  router.delete(
    '/:projectId',
    [requireInternalKey, requireModules('projects')],
    controller.remove
  )
  router.get(
    '/:projectId/members',
    [requireInternalKey, requireModules('projects')],
    controller.listMembers
  )
  router.post(
    '/:projectId/members',
    [requireInternalKey, requireModules('projects')],
    controller.addMember
  )
  router.delete(
    '/:projectId/members/:userId',
    [requireInternalKey, requireModules('projects')],
    controller.removeMember
  )
  router.get(
    '/:projectId/gantt',
    [requireInternalKey, requireModules('projects')],
    ganttController.getGantt
  )
  router.get(
    '/:projectId/baselines',
    [requireInternalKey, requireModules('projects')],
    baselinesController.listBaselines
  )
  router.post(
    '/:projectId/baselines',
    [requireInternalKey, requireModules('projects')],
    baselinesController.createBaseline
  )
  router.get(
    '/:projectId/baselines/:baselineId/comparison',
    [requireInternalKey, requireModules('projects')],
    baselinesController.compareBaseline
  )

  return router
}
