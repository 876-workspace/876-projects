import { Router } from 'express'

import { requireInternalKey } from '../../http/internal-auth.js'
import { requireCaptureWrite } from './agent-capture.auth.js'
import * as controller from './agent-capture.controller.js'

export function createAgentCaptureRouter(): Router {
  const router = Router({ mergeParams: true })

  router.post(
    '/delivery/agent-artifacts/captures',
    requireCaptureWrite,
    controller.initializeCapture
  )
  router.get(
    '/delivery/agent-artifacts/projects/:projectId/policy',
    requireCaptureWrite,
    controller.getCapturePolicy
  )
  router.post(
    '/delivery/agent-artifacts/captures/:captureId/finalize',
    requireCaptureWrite,
    controller.finalizeCapture
  )
  router.post(
    '/delivery/agent-artifacts/captures/:captureId/fail',
    requireCaptureWrite,
    controller.failCapture
  )

  router.get(
    '/delivery/runs/:runId/agent-artifacts/:kind/:artifactId/read-url',
    requireInternalKey,
    controller.createHumanArtifactReadUrl
  )
  router.get(
    '/delivery/runs/:runId/transcripts/:transcriptId/search',
    requireInternalKey,
    controller.searchTranscript
  )
  router.get(
    '/delivery/runs/:runId/traces/:traceId/events',
    requireInternalKey,
    controller.listTraceEvents
  )

  // Metadata-only list endpoints are consumed by the human Projects UI. No
  // content bytes or Storage IDs cross this API surface.
  router.get(
    '/delivery/runs/:runId/transcripts',
    requireInternalKey,
    controller.listRunTranscripts
  )
  router.get(
    '/delivery/runs/:runId/traces',
    requireInternalKey,
    controller.listRunTraces
  )

  return router
}
