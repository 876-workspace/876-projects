import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import * as controller from './imports.controller.js'

export function createImportsRouter(): Router {
  const router = Router({ mergeParams: true })

  router.post(
    '/',
    [requireInternalKey, requireModules('projects')],
    controller.createJob
  )
  router.get(
    '/',
    [requireInternalKey, requireModules('projects')],
    controller.listJobs
  )
  router.get(
    '/:id',
    [requireInternalKey, requireModules('projects')],
    controller.retrieveJob
  )
  router.get(
    '/:id/rows',
    [requireInternalKey, requireModules('projects')],
    controller.listJobRows
  )
  // Start and resume fetch bounded pages from GitHub; the BFF enforces projects.edit.
  router.post(
    '/github',
    [requireInternalKey, requireModules('integrations')],
    controller.startGitHubImportJob
  )
  router.post(
    '/:id/resume',
    [requireInternalKey, requireModules('integrations')],
    controller.resumeGitHubImportJob
  )
  router.post(
    '/linear',
    [requireInternalKey, requireModules('integrations')],
    controller.startLinearImportJob
  )
  router.post(
    '/:id/linear/resume',
    [requireInternalKey, requireModules('integrations')],
    controller.resumeLinearImportJob
  )
  router.get(
    '/:id/linear/people',
    [requireInternalKey, requireModules('projects')],
    controller.listLinearJobPeople
  )
  router.put(
    '/:id/linear/people/:linearId',
    [requireInternalKey, requireModules('projects')],
    controller.mapLinearJobPerson
  )
  router.get(
    '/:id/linear/report',
    [requireInternalKey, requireModules('projects')],
    controller.retrieveLinearJobReport
  )
  router.post(
    '/:id/commit',
    [requireInternalKey, requireModules('projects')],
    controller.commitJob
  )

  return router
}
