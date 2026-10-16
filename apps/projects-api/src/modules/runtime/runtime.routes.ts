import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { requireSessionAccess } from '../../http/session-auth.js'
import {
  checkCommitProvenance,
  readCommitAttestation,
  createCommitAttestation,
  publishHarnessCertification,
} from './runtime.provenance.controller.js'
import {
  claimRuntimeBinding,
  ingestEventBatch,
  mintRuntimeObserverCredential,
  readExecutionItems,
  readExecutionObserver,
  readExecutionTimeline,
  readExecutionTurns,
  readTaskRollups,
  receiveOtlpBatch,
  recordRuntimeObserverHeartbeat,
  registerRuntimeObserver,
  revokeRuntimeObserverCredential,
  runRuntimeReconciliation,
} from './runtime.controller.js'
import { requireRuntimeObserver } from './runtime.observer-auth.js'

export function createRuntimeRouter(): Router {
  const router = Router({ mergeParams: true })
  router.post('/runtime/otlp', requireRuntimeObserver, receiveOtlpBatch)
  router.post('/runtime/events', requireRuntimeObserver, ingestEventBatch)
  const read = [requireInternalKey, requireModules('delivery')]
  const operator = [requireInternalKey, requireModules('delivery')]
  const humanOperator = [
    requireSessionAccess({ module: 'delivery', permission: 'settings.edit' }),
  ]
  router.post('/runtime/provenance/check', ...operator, checkCommitProvenance)
  router.get('/runtime/provenance/attestations', ...read, readCommitAttestation)
  router.post(
    '/runtime/provenance/attestations',
    ...humanOperator,
    createCommitAttestation
  )
  router.post(
    '/runtime/certifications',
    ...humanOperator,
    publishHarnessCertification
  )
  router.post('/runtime/observers', ...operator, registerRuntimeObserver)
  router.post(
    '/runtime/observers/:observerId/credentials',
    ...operator,
    mintRuntimeObserverCredential
  )
  router.post(
    '/runtime/observer-credentials/:credentialId/revoke',
    ...operator,
    revokeRuntimeObserverCredential
  )
  router.post(
    '/runtime/observers/heartbeat',
    requireRuntimeObserver,
    recordRuntimeObserverHeartbeat
  )
  router.post('/runtime/bindings/claim', ...operator, claimRuntimeBinding)
  router.post('/runtime/reconcile', ...operator, runRuntimeReconciliation)
  router.get(
    '/runtime/executions/:executionId/timeline',
    ...read,
    readExecutionTimeline
  )
  router.get(
    '/runtime/executions/:executionId/observer',
    ...read,
    readExecutionObserver
  )
  router.get(
    '/runtime/executions/:executionId/turns',
    ...read,
    readExecutionTurns
  )
  router.get(
    '/runtime/executions/:executionId/items',
    ...read,
    readExecutionItems
  )
  router.get('/runtime/runs/:runId/task-rollups', ...read, readTaskRollups)
  return router
}
