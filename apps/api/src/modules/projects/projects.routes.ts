import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import {
  attachOrganizationProjectScope,
  requireProjectAccess,
  requireProjectAccessByMethod,
  requireProjectAccessVia,
} from '../software/project-access.js'
import { viewOr } from '../list-views/resource-list.js'
import * as tenants from '../tenants/index.js'
import * as baselinesController from './baselines.controller.js'
import * as baselinesRepository from './baselines.repository.js'
import * as dependenciesController from './project-dependencies.controller.js'
import * as ganttController from './gantt.controller.js'
import { projectList } from './project-view.js'
import * as controller from './projects.controller.js'
import { createProjectTeamsRouter } from '../teams/project-teams.routes.js'
import { createProjectCollaboratorsRouter } from '../teams/project-collaborators.routes.js'

async function projectIdForBaseline(
  req: { params: Record<string, string | string[] | undefined> },
  organizationId: string
): Promise<string | null> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const baselineId = String(req.params.baselineId ?? '')
  const row = await baselinesRepository.retrieveBaseline(tenant.id, baselineId)
  return row?.projectId ?? null
}

export function createProjectsRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/',
    requireInternalKeyOrSession({
      operatorRead: true,
      module: 'projects',
      permission: 'projects.view',
    }),
    attachOrganizationProjectScope(),
    viewOr(projectList.list, controller.list)
  )
  for (const [path, handler] of [
    ['/counts', projectList.counts],
    ['/view-fields', projectList.viewFields],
  ] as const)
    router.get(
      path,
      requireInternalKeyOrSession({
        operatorRead: true,
        module: 'projects',
        permission: 'projects.view',
      }),
      attachOrganizationProjectScope(),
      handler
    )
  router.use('/:projectId/teams', createProjectTeamsRouter())
  router.use('/:projectId/collaborators', createProjectCollaboratorsRouter())
  router.post(
    '/',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.create',
    }),
    controller.create
  )
  router.post(
    '/identity-backfill',
    requireInternalKey,
    controller.backfillIdentities
  )
  router.get(
    '/baselines/:baselineId',
    [
      requireInternalKey,
      requireModules('projects'),
      requireProjectAccessVia(projectIdForBaseline, 'read'),
    ],
    baselinesController.retrieveBaseline
  )
  router.delete(
    '/baselines/:baselineId',
    [
      requireInternalKey,
      requireModules('projects'),
      requireProjectAccessVia(projectIdForBaseline, 'write'),
    ],
    baselinesController.removeBaseline
  )
  router.get(
    '/:projectId',
    requireInternalKeyOrSession({
      operatorRead: true,
      module: 'projects',
      permission: 'projects.view',
    }),
    requireProjectAccess('read'),
    controller.retrieve
  )
  router.get(
    '/:projectId/overview',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    requireProjectAccess('read'),
    controller.overview
  )
  router.get(
    '/:projectId/logo/:fileId',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    requireProjectAccess('read'),
    controller.retrieveLogo
  )
  router.get(
    '/:projectId/runs',
    requireInternalKeyOrSession({
      module: 'delivery',
      permission: 'projects.view',
    }),
    requireProjectAccess('read'),
    controller.runsRollup
  )
  router.get(
    '/:projectId/verification',
    requireInternalKeyOrSession({
      module: 'delivery',
      permission: 'projects.view',
    }),
    requireProjectAccess('read'),
    controller.verificationRollup
  )
  router.get(
    '/:projectId/progress',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    requireProjectAccess('read'),
    controller.progress
  )
  router.get(
    '/:projectId/progress/history',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    requireProjectAccess('read'),
    controller.progressHistory
  )
  router.get(
    '/:projectId/progress/:dimension',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    requireProjectAccess('read'),
    controller.progressDrilldown
  )
  router.get(
    '/:projectId/labels',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    requireProjectAccess('read'),
    controller.listLabels
  )
  router.put(
    '/:projectId/labels',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    requireProjectAccess('write'),
    controller.setLabels
  )
  router.get(
    '/:projectId/dependencies',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.view',
    }),
    requireProjectAccess('read'),
    dependenciesController.listDependencies
  )
  router.post(
    '/:projectId/dependencies',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    requireProjectAccess('write'),
    dependenciesController.addDependency
  )
  router.delete(
    '/:projectId/dependencies/:dependencyId',
    requireInternalKeyOrSession({
      module: 'projects',
      permission: 'projects.edit',
    }),
    requireProjectAccess('write'),
    dependenciesController.removeDependency
  )
  router.patch(
    '/:projectId',
    [
      requireInternalKey,
      requireModules('projects'),
      requireProjectAccess('write'),
    ],
    controller.update
  )
  router.delete(
    '/:projectId',
    [
      requireInternalKey,
      requireModules('projects'),
      requireProjectAccess('write'),
    ],
    controller.remove
  )
  router.get(
    '/:projectId/members',
    [
      requireInternalKey,
      requireModules('projects'),
      requireProjectAccess('read'),
    ],
    controller.listMembers
  )
  router.post(
    '/:projectId/members',
    [
      requireInternalKey,
      requireModules('projects'),
      requireProjectAccess('write'),
    ],
    controller.addMember
  )
  router.delete(
    '/:projectId/members/:userId',
    [
      requireInternalKey,
      requireModules('projects'),
      requireProjectAccess('write'),
    ],
    controller.removeMember
  )
  router.get(
    '/:projectId/gantt',
    [
      requireInternalKey,
      requireModules('projects'),
      requireProjectAccess('read'),
    ],
    ganttController.getGantt
  )
  router.get(
    '/:projectId/baselines',
    [
      requireInternalKey,
      requireModules('projects'),
      requireProjectAccess('read'),
    ],
    baselinesController.listBaselines
  )
  router.post(
    '/:projectId/baselines',
    [
      requireInternalKey,
      requireModules('projects'),
      requireProjectAccess('write'),
    ],
    baselinesController.createBaseline
  )
  router.get(
    '/:projectId/baselines/:baselineId/comparison',
    [
      requireInternalKey,
      requireModules('projects'),
      requireProjectAccessByMethod,
    ],
    baselinesController.compareBaseline
  )

  return router
}
