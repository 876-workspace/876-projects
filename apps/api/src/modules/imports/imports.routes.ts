import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { attachOrganizationProjectScope } from '../software/project-access.js'
import * as controller from './imports.controller.js'

export function createImportsRouter(): Router {
  const router = Router({ mergeParams: true })
  const orgScope = attachOrganizationProjectScope()

  router.post(
    '/',
    [requireInternalKey, requireModules('projects'), orgScope],
    controller.createJob
  )
  router.get(
    '/',
    [requireInternalKey, requireModules('projects'), orgScope],
    controller.listJobs
  )
  router.get(
    '/:id',
    [requireInternalKey, requireModules('projects'), orgScope],
    controller.retrieveJob
  )
  router.get(
    '/:id/rows',
    [requireInternalKey, requireModules('projects'), orgScope],
    controller.listJobRows
  )
  // Start and resume fetch bounded pages from GitHub; the BFF enforces projects.edit.
  router.post(
    '/github',
    [requireInternalKey, requireModules('integrations'), orgScope],
    controller.startGitHubImportJob
  )
  router.post(
    '/:id/resume',
    [requireInternalKey, requireModules('integrations'), orgScope],
    controller.resumeGitHubImportJob
  )
  router.post(
    '/linear',
    [requireInternalKey, requireModules('integrations'), orgScope],
    controller.startLinearImportJob
  )
  router.post(
    '/:id/linear/resume',
    [requireInternalKey, requireModules('integrations'), orgScope],
    controller.resumeLinearImportJob
  )
  router.get(
    '/:id/linear/people',
    [requireInternalKey, requireModules('projects'), orgScope],
    controller.listLinearJobPeople
  )
  router.put(
    '/:id/linear/people/:linearId',
    [requireInternalKey, requireModules('projects'), orgScope],
    controller.mapLinearJobPerson
  )
  router.get(
    '/:id/linear/report',
    [requireInternalKey, requireModules('projects'), orgScope],
    controller.retrieveLinearJobReport
  )
  router.post(
    '/:id/commit',
    [requireInternalKey, requireModules('projects'), orgScope],
    controller.commitJob
  )

  return router
}
