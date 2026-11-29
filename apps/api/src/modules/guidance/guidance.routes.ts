import { Router } from 'express'
import { requireInternalKey } from '../../http/internal-auth.js'
import * as controller from './guidance.controller.js'

export function createGuidanceRouter() {
  const router = Router({ mergeParams: true })
  router.post('/guidance/resolve', requireInternalKey, controller.resolve)
  router.post('/guidance/cards/deliver', requireInternalKey, controller.deliver)
  router.post(
    '/guidance/instruction-archive/:projectId',
    requireInternalKey,
    controller.archiveInstructions
  )
  router.get('/guidance/version', requireInternalKey, controller.version)
  router.get(
    '/guidance/for-repository',
    requireInternalKey,
    controller.forRepository
  )
  router.post(
    '/guidance/:guidanceId/promote',
    requireInternalKey,
    controller.promote
  )
  router.patch(
    '/guidance/:guidanceId/applicability',
    requireInternalKey,
    controller.patchApplicability
  )
  router.post(
    '/guidance/:guidanceId/proposals',
    requireInternalKey,
    controller.proposeUpstream
  )
  router.post(
    '/repositories/:repositoryId/standards-checks',
    requireInternalKey,
    controller.recordStandardsCheck
  )
  router.get('/guidance/:slug', requireInternalKey, controller.retrieve)
  router.get('/guidance-admin', requireInternalKey, controller.list)
  router.post('/guidance-admin', requireInternalKey, controller.mutate)
  router.get(
    '/guidance-admin/revisions/:revisionId',
    requireInternalKey,
    controller.revision
  )
  router.get(
    '/guidance-admin/:slug/revisions/:revisionId',
    requireInternalKey,
    controller.revision
  )
  router.get('/guidance-admin/:slug', requireInternalKey, controller.detail)
  router.post(
    '/guidance-admin/:slug/revisions',
    requireInternalKey,
    controller.mutate
  )
  router.post(
    '/guidance-admin/:slug/releases',
    requireInternalKey,
    controller.mutate
  )
  return router
}
