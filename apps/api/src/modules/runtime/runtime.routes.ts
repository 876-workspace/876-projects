import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { guardExecution, guardRun } from '../delivery/delivery.access.js'
import {
  ingestEventBatch,
  mintRuntimeObserverCredential,
  readExecutionItems,
  readExecutionTimeline,
  readExecutionTurns,
  readTaskRollups,
  receiveOtlpBatch,
  registerRuntimeObserver,
  revokeRuntimeObserverCredential,
} from './runtime.controller.js'
import { requireRuntimeObserver } from './runtime.observer-auth.js'

export function createRuntimeRouter(): Router {
  const router = Router({ mergeParams: true })
  router.post('/runtime/otlp', requireRuntimeObserver, receiveOtlpBatch)
  router.post('/runtime/events', requireRuntimeObserver, ingestEventBatch)
  const read = [requireInternalKey, requireModules('delivery')]
  const operator = [requireInternalKey, requireModules('delivery')]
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
  router.get(
    '/runtime/executions/:executionId/timeline',
    ...read,
    guardExecution,
    readExecutionTimeline
  )
  router.get(
    '/runtime/executions/:executionId/turns',
    ...read,
    guardExecution,
    readExecutionTurns
  )
  router.get(
    '/runtime/executions/:executionId/items',
    ...read,
    guardExecution,
    readExecutionItems
  )
  router.get(
    '/runtime/runs/:runId/task-rollups',
    ...read,
    guardRun,
    readTaskRollups
  )
  return router
}
