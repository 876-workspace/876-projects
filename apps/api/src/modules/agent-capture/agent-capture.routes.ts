import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireModules } from '../../http/module-access.js'
import { guardRun } from '../delivery/delivery.access.js'
import { requireProjectAccess } from '../software/project-access.js'
import { requireCaptureWrite } from './agent-capture.auth.js'
import * as controller from './agent-capture.controller.js'

export function createAgentCaptureRouter(): Router {
  const router = Router({ mergeParams: true })

  router.post(
    '/delivery/agent-artifacts/captures',
    [requireCaptureWrite, requireModules('delivery')],
    controller.initializeCapture
  )
  router.get(
    '/delivery/agent-artifacts/projects/:projectId/policy',
    [requireCaptureWrite, requireModules('delivery'), requireProjectAccess('read')],
    controller.getCapturePolicy
  )
  router.post(
    '/delivery/agent-artifacts/captures/:captureId/finalize',
    [requireCaptureWrite, requireModules('delivery')],
    controller.finalizeCapture
  )
  router.post(
    '/delivery/agent-artifacts/captures/:captureId/fail',
    [requireCaptureWrite, requireModules('delivery')],
    controller.failCapture
  )

  router.get(
    '/delivery/runs/:runId/agent-artifacts/:kind/:artifactId/read-url',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.createHumanArtifactReadUrl
  )
  router.get(
    '/delivery/runs/:runId/transcripts/:transcriptId/search',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.searchTranscript
  )
  router.get(
    '/delivery/runs/:runId/traces/:traceId/events',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.listTraceEvents
  )

  // Metadata-only list endpoints are consumed by the human Projects UI. No
  // content bytes or Storage IDs cross this API surface.
  router.get(
    '/delivery/runs/:runId/transcripts',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.listRunTranscripts
  )
  router.get(
    '/delivery/runs/:runId/traces',
    [requireInternalKey, requireModules('delivery'), guardRun],
    controller.listRunTraces
  )

  return router
}
