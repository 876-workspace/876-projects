import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'
import { requireProjectAccess } from '../software/project-access.js'
import { resolveTeamContext } from '../teams/index.js'
import * as issueTemplates from './issue-templates.controller.js'
import * as schedules from './issue-template-schedule.controller.js'
import * as controller from './templates.controller.js'

export function createTemplatesRouter(): Router {
  const router = Router({ mergeParams: true })

  router.get(
    '/project-templates',
    [requireInternalKey, requireModules('projects')],
    controller.list
  )
  router.post(
    '/project-templates',
    [requireInternalKey, requireModules('projects')],
    controller.create
  )
  router.get(
    '/project-templates/:templateId',
    [requireInternalKey, requireModules('projects')],
    controller.retrieve
  )
  router.patch(
    '/project-templates/:templateId',
    [requireInternalKey, requireModules('projects')],
    controller.update
  )
  router.delete(
    '/project-templates/:templateId',
    [requireInternalKey, requireModules('projects')],
    controller.remove
  )
  router.get(
    '/project-templates/:templateId/versions',
    [requireInternalKey, requireModules('projects')],
    controller.listVersions
  )
  router.post(
    '/project-templates/:templateId/preview',
    [requireInternalKey, requireModules('projects')],
    controller.preview
  )
  router.post(
    '/project-templates/:templateId/instantiate',
    [requireInternalKey, requireModules('projects')],
    controller.instantiate
  )
  router.post(
    '/projects/:projectId/save-as-template',
    [requireInternalKey, requireModules('projects')],
    controller.saveAsTemplate
  )
  router.post(
    '/projects/:projectId/clone',
    [requireInternalKey, requireModules('projects')],
    controller.clone
  )

  const view = requireInternalKeyOrSession({
    module: 'projects',
    permission: 'projects.view',
  })
  const edit = requireInternalKeyOrSession({
    module: 'projects',
    permission: 'projects.edit',
  })
  const create = requireInternalKeyOrSession({
    module: 'issues',
    permission: 'issues.create',
  })
  router.get('/issue-templates', view, resolveTeamContext, issueTemplates.list)
  router.post(
    '/issue-templates',
    edit,
    resolveTeamContext,
    issueTemplates.create
  )
  router.get(
    '/issue-templates/:templateId',
    view,
    resolveTeamContext,
    issueTemplates.retrieve
  )
  router.patch(
    '/issue-templates/:templateId',
    edit,
    resolveTeamContext,
    issueTemplates.update
  )
  router.delete(
    '/issue-templates/:templateId',
    edit,
    resolveTeamContext,
    issueTemplates.remove
  )
  router.get(
    '/issue-templates/:templateId/versions',
    view,
    resolveTeamContext,
    issueTemplates.listVersions
  )
  router.post(
    '/issue-templates/:templateId/issues',
    create,
    issueTemplates.createIssue
  )
  const schedulePath =
    '/projects/:projectId/issue-templates/:templateId/schedules'
  router.get(
    schedulePath,
    view,
    requireModules('issues'),
    requireProjectAccess('read'),
    schedules.list
  )
  router.post(
    schedulePath,
    create,
    requireModules('projects'),
    schedules.create
  )
  router.post(
    `${schedulePath}/:scheduleId/pause`,
    create,
    requireModules('projects'),
    schedules.pause
  )
  router.get(
    '/teams/:teamId/issue-template-defaults',
    view,
    resolveTeamContext,
    issueTemplates.getDefaults
  )
  router.put(
    '/teams/:teamId/issue-template-defaults',
    edit,
    resolveTeamContext,
    issueTemplates.putDefaults
  )

  return router
}
