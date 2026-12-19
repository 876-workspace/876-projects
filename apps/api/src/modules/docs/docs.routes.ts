import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import {
  docsTeamAuthorization,
  organizationDocsTeamAuthorization,
} from './docs-team-authorization.js'
import * as controller from './docs.controller.js'
import { requireInternalKeyOrSession } from '../../http/session-auth.js'

export function createDocsRouter(): Router {
  const router = Router({ mergeParams: true })
  router.post(
    '/pages/:pageRef/approve',
    requireInternalKeyOrSession({ module: 'documentation' }),
    docsTeamAuthorization(),
    controller.approve
  )
  const maintainPagesAccess = [
    requireInternalKeyOrSession({ module: 'documentation' }),
    docsTeamAuthorization(),
  ]
  router.post('/pages/archive', maintainPagesAccess, controller.archivePages)
  router.post('/pages/restore', maintainPagesAccess, controller.restorePages)
  router.post('/pages/delete', maintainPagesAccess, controller.deletePages)
  const docsAccess = [
    requireInternalKey,
    requireModules('documentation'),
    docsTeamAuthorization(),
  ]
  router.post('/references/collect', docsAccess, controller.collect)
  router.put('/errors/:code', docsAccess, controller.annotate)
  router.post('/revisions/:revisionId/publish', docsAccess, controller.publish)

  router.post('/pages/patch', docsAccess, controller.patch)
  router.post('/check', docsAccess, controller.checkUnits)
  router.post('/units', docsAccess, controller.writeUnits)
  router.post('/init', docsAccess, controller.initDocs)
  router.post('/contracts', docsAccess, controller.upsertContracts)
  const readDocs = docsAccess
  // Phase 13: references are read across projects with the launcher's access.
  const referenceRead = [
    requireInternalKey,
    requireModules('documentation'),
    docsTeamAuthorization({ launcherReads: true }),
  ]
  router.get('/gaps', readDocs, controller.gaps)
  router.get('/project-config', readDocs, controller.getProjectConfig)
  router.put('/project-config', readDocs, controller.updateProjectConfig)
  router.get('/coverage', readDocs, controller.coverage)
  router.get('/coverage/contracts', referenceRead, controller.contractCoverage)
  router.get('/why', readDocs, controller.why)
  router.get('/changes', readDocs, controller.changes)
  router.get('/undecided', readDocs, controller.undecided)
  router.post(
    '/undecided/:itemId/propose',
    [...docsAccess, requireModules('delivery')],
    controller.proposeDecision
  )
  router.get('/pages', referenceRead, controller.listNav)
  router.get('/catalog', readDocs, controller.catalog)
  router.get('/catalog/sets/:setKey', readDocs, controller.catalogSet)
  // Documentation policy (D08): reads with Docs read access; writes need
  // project edit for people and documentation.manage for agents.
  const policyRead = [
    requireInternalKeyOrSession({
      module: 'documentation',
      anyPermission: ['projects.view', 'docs.maintain'],
    }),
    docsTeamAuthorization({ access: 'read' }),
  ]
  router.get('/policy', policyRead, controller.getProjectPolicy)
  router.get('/policy/effective', policyRead, controller.getEffectivePolicy)
  router.put(
    '/policy',
    [
      requireInternalKeyOrSession({
        module: 'documentation',
        permission: 'projects.edit',
      }),
      docsTeamAuthorization(),
    ],
    controller.updateProjectPolicy
  )
  // D08: the docs status a Run's pull request check reports.
  router.get('/runs/:runId/status', readDocs, controller.runDocsStatus)
  // D10: an exception releases a Run's documentation completion hold.
  router.post(
    '/runs/:runId/exception',
    [
      requireInternalKeyOrSession({
        module: 'documentation',
        permission: 'docs.maintain',
      }),
      docsTeamAuthorization(),
    ],
    controller.recordRunDocsException
  )
  router.get('/publications', referenceRead, controller.listPublications)
  router.get(
    '/publications/:publicationRef',
    referenceRead,
    controller.retrievePublication
  )
  const pageDetailAccess = [
    requireInternalKeyOrSession({ module: 'documentation' }),
    docsTeamAuthorization({ launcherReads: true }),
  ]
  const pageReadAccess = [
    requireInternalKeyOrSession({
      module: 'documentation',
      anyPermission: ['projects.view', 'docs.maintain'],
    }),
    docsTeamAuthorization({ access: 'read' }),
  ]
  router.get('/page-reads', pageReadAccess, controller.getPageReads)
  router.post(
    '/page-reads/stop-generating',
    [
      requireInternalKeyOrSession({
        module: 'documentation',
        permission: 'docs.maintain',
      }),
      docsTeamAuthorization(),
    ],
    controller.stopGeneratingPageKind
  )
  router.post(
    '/pages/:pageRef/reads',
    pageReadAccess,
    controller.recordPageRead
  )
  router.get('/pages/by-key', pageDetailAccess, controller.retrieveByKey)
  router.get('/pages/:pageRef', pageDetailAccess, controller.retrieve)
  router.get('/pages/:pageRef/revisions', readDocs, controller.listRevisions)
  router.get('/pages/:pageRef/review', readDocs, controller.reviewDraft)
  router.get('/search', referenceRead, controller.search)
  // Phase 13: bounded reference reads, one contract or error code at a time.
  router.get(
    '/entities/by-key',
    referenceRead,
    controller.retrieveEntityReference
  )
  router.get('/errors', referenceRead, controller.listErrorReference)
  router.get(
    '/errors/by-code',
    referenceRead,
    controller.retrieveErrorReference
  )
  router.post('/merge-reconcile', docsAccess, controller.merge)

  return router
}

/** Organization-level Docs reads, mounted under `/organizations/:organizationId/docs`. */
export function createOrganizationDocsRouter(): Router {
  const router = Router({ mergeParams: true })
  router.get(
    '/system-map',
    [
      requireInternalKey,
      requireModules('documentation'),
      organizationDocsTeamAuthorization(),
    ],
    controller.systemMap
  )
  router.get(
    '/policy',
    requireInternalKeyOrSession({
      module: 'documentation',
      permission: 'settings.view',
    }),
    controller.getOrganizationPolicy
  )
  router.put(
    '/policy',
    requireInternalKeyOrSession({
      module: 'documentation',
      permission: 'settings.edit',
    }),
    controller.updateOrganizationPolicy
  )
  return router
}
