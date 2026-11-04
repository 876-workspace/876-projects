import type { Request, Response } from 'express'

import { sendProjectsResult } from '../../http/result.js'
import * as policyService from '../delivery/delivery.policy-service.js'
import * as service from './agent-capture.service.js'
import * as archiveService from './agent-capture.archive-service.js'
import {
  captureProjectParamsSchema,
  artifactReadParamsSchema,
  artifactReadQuerySchema,
  captureFinalizeBodySchema,
  captureFailBodySchema,
  captureInitBodySchema,
  captureParamsSchema,
  organizationCaptureParamsSchema,
  runCaptureParamsSchema,
  transcriptSearchParamsSchema,
  transcriptSearchQuerySchema,
  traceEventsParamsSchema,
  traceEventsQuerySchema,
} from './agent-capture.schemas.js'

export async function getCapturePolicy(req: Request, res: Response) {
  const params = captureProjectParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await policyService.getDevelopmentPolicy(
      params.organizationId,
      params.projectId
    )
  )
}

export async function initializeCapture(req: Request, res: Response) {
  const params = organizationCaptureParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.initializeCapture(
      params.organizationId,
      captureInitBodySchema.parse(req.body)
    )
  )
}

export async function finalizeCapture(req: Request, res: Response) {
  const params = captureParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.finalizeCapture(
      params.organizationId,
      params.captureId,
      captureFinalizeBodySchema.parse(req.body)
    )
  )
}

export async function failCapture(req: Request, res: Response) {
  const params = captureParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.failCapture(
      params.organizationId,
      params.captureId,
      captureFailBodySchema.parse(req.body)
    )
  )
}

export async function listRunTranscripts(req: Request, res: Response) {
  const params = runCaptureParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.listRunTranscripts(params.organizationId, params.runId)
  )
}

export async function listRunTraces(req: Request, res: Response) {
  const params = runCaptureParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await service.listRunTraces(params.organizationId, params.runId)
  )
}

export async function createHumanArtifactReadUrl(req: Request, res: Response) {
  const params = artifactReadParamsSchema.parse(req.params)
  const query = artifactReadQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await archiveService.createHumanArtifactReadUrl(params.organizationId, {
      runId: params.runId,
      artifactId: params.artifactId,
      kind: params.kind,
      actorUserId: query.actorUserId,
      action: query.action,
    })
  )
}

export async function searchTranscript(req: Request, res: Response) {
  const params = transcriptSearchParamsSchema.parse(req.params)
  const query = transcriptSearchQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await archiveService.searchTranscript(params.organizationId, {
      runId: params.runId,
      transcriptId: params.transcriptId,
      actorUserId: query.actorUserId,
      query: query.query,
      limit: query.limit ?? 10,
    })
  )
}

export async function listTraceEvents(req: Request, res: Response) {
  const params = traceEventsParamsSchema.parse(req.params)
  const query = traceEventsQuerySchema.parse(req.query)
  return sendProjectsResult(
    res,
    await archiveService.listTraceEvents(params.organizationId, {
      runId: params.runId,
      traceId: params.traceId,
      actorUserId: query.actorUserId,
      event: query.event,
      tool: query.tool,
      agentId: query.agentId,
      failedOnly: query.failedOnly === '1',
      from: query.from,
      to: query.to,
      limit: query.limit ?? 50,
    })
  )
}
