import type { Request, Response } from 'express'
import { z } from 'zod'

import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import {
  getExecutionObserverStatus,
  mintObserverCredential,
  recordObserverHeartbeat,
  registerObserver,
  revokeObserverCredential,
} from './runtime.observer.service.js'
import { claimBindingForExecution } from './runtime.binding.service.js'
import { reconcileScope } from './runtime.reconcile.service.js'
import { getTaskRollups } from './runtime.rollup.service.js'
import { ingestRuntimeEvents } from './runtime.ingest.service.js'
import {
  getExecutionTimeline,
  listExecutionItems,
  listExecutionTurns,
} from './runtime.timeline.service.js'
import {
  serializeExecutionItem,
  serializeExecutionTurn,
  serializeTaskRollup,
  serializeTimelineEntry,
} from './runtime.serializers.js'
import { runtimeObserverPrincipal } from './runtime.observer-auth.js'
import {
  OTLP_PROTOBUF_CONTENT_TYPE,
  receiveOtlp,
} from './runtime.otlp.service.js'
import {
  claimBindingRouteBodySchema,
  ingestEventsBodySchema,
  mintObserverCredentialBodySchema,
  observerHeartbeatBodySchema,
  reconcileScopeBodySchema,
  registerObserverBodySchema,
} from './runtime.schemas.js'
import type { OtlpSignal } from './runtime.otlp.protobuf.js'

const organizationParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
})

const otlpQuerySchema = z.strictObject({
  signal: z.enum(['traces', 'logs']).optional(),
})

function headerValue(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0]
  return null
}

export async function receiveOtlpBatch(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const query = otlpQuerySchema.parse(req.query)
  const principal = runtimeObserverPrincipal(res)
  const body = req.body as unknown
  if (!(body instanceof Uint8Array)) {
    sendProjectsError(res, 'projects/runtime-otlp-unsupported-media')
    return
  }
  const headerSignal = headerValue(req.headers['x-876-otlp-signal'])
  const signal: OtlpSignal | null =
    query.signal ??
    (headerSignal === 'traces' || headerSignal === 'logs' ? headerSignal : null)
  return sendProjectsResult(
    res,
    await receiveOtlp(params.organizationId, principal.rawToken, {
      contentType:
        headerValue(req.headers['content-type']) ?? OTLP_PROTOBUF_CONTENT_TYPE,
      body,
      signal,
      harnessKey: headerValue(req.headers['x-876-harness']),
      harnessVersion: headerValue(req.headers['x-876-harness-version']),
    }),
    202
  )
}

export async function ingestEventBatch(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const principal = runtimeObserverPrincipal(res)
  return sendProjectsResult(
    res,
    await ingestRuntimeEvents(
      params.organizationId,
      principal.rawToken,
      ingestEventsBodySchema.parse(req.body)
    ),
    202
  )
}

const executionParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  executionId: z.string().trim().min(1),
})

const runParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  runId: z.string().trim().min(1),
})

const timelineQuerySchema = z.strictObject({
  turnId: z.string().trim().min(1).optional(),
  kinds: z
    .string()
    .trim()
    .min(1)
    .optional()
    .transform((value) =>
      value === undefined
        ? undefined
        : value
            .split(',')
            .map((kind) => kind.trim())
            .filter((kind) => kind.length > 0)
    ),
  limit: z.coerce.number().int().min(1).max(1000).optional(),
  cursor: z.string().trim().min(1).optional(),
})

const observerParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  observerId: z.string().trim().min(1),
})

const observerCredentialParamsSchema = z.strictObject({
  organizationId: z.string().trim().min(1),
  credentialId: z.string().trim().min(1),
})

/**
 * Operator-authorized observer registration. The tracked launcher calls
 * this before spawning a child so the child observer credential can be
 * minted against a registered observer instance.
 */
export async function registerRuntimeObserver(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = registerObserverBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await registerObserver(params.organizationId, body),
    201
  )
}

export async function mintRuntimeObserverCredential(
  req: Request,
  res: Response
) {
  const params = observerParamsSchema.parse(req.params)
  const body = mintObserverCredentialBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await mintObserverCredential(
      params.organizationId,
      params.observerId,
      body
    ),
    201
  )
}

export async function revokeRuntimeObserverCredential(
  req: Request,
  res: Response
) {
  const params = observerCredentialParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await revokeObserverCredential(params.organizationId, params.credentialId),
    200
  )
}

/**
 * Observer-credential heartbeat for hook/plugin writers. The observer is
 * taken from the presenting credential, never from the body, so a
 * credential can only report health for its own binding. The heartbeat
 * itself proves process activity; MCP corroboration stays false because
 * this layer cannot observe MCP traffic.
 */
export async function recordRuntimeObserverHeartbeat(
  req: Request,
  res: Response
) {
  const params = organizationParamsSchema.parse(req.params)
  const principal = runtimeObserverPrincipal(res)
  const body = observerHeartbeatBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await recordObserverHeartbeat(
      params.organizationId,
      principal.observerInstanceId,
      body,
      { hasMcpActivity: false, hasProcessActivity: true },
      principal.credentialId
    ),
    200
  )
}

/**
 * Operator-authorized late-binding claim: associates a native session
 * with an execution through a new immutable binding generation.
 * Automatic triggers (execution↔session link, reconciler healing)
 * belong to PROJ-709; this route is the callable primitive.
 */
/**
 * Operator-authorized runtime reconciliation over a Run or an explicit
 * execution list. Dry by default: findings are computed and returned,
 * while binding heals and finding events require dryRun: false.
 * Findings never move Projects lifecycle state (P3).
 */
export async function runRuntimeReconciliation(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = reconcileScopeBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await reconcileScope(params.organizationId, {
      runId: body.runId,
      executionIds: body.executionIds,
      dryRun: body.dryRun,
    }),
    200
  )
}

export async function claimRuntimeBinding(req: Request, res: Response) {
  const params = organizationParamsSchema.parse(req.params)
  const body = claimBindingRouteBodySchema.parse(req.body)
  return sendProjectsResult(
    res,
    await claimBindingForExecution(
      params.organizationId,
      body.externalSessionId,
      {
        executionId: body.executionId,
        harnessSessionId: body.harnessSessionId ?? null,
      }
    ),
    200
  )
}

export async function readExecutionTimeline(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  const query = timelineQuerySchema.parse(req.query)
  const result = await getExecutionTimeline(
    params.organizationId,
    params.executionId,
    {
      ...(query.turnId !== undefined ? { turnId: query.turnId } : {}),
      ...(query.kinds !== undefined ? { kinds: query.kinds } : {}),
      ...(query.limit !== undefined ? { limit: query.limit } : {}),
      ...(query.cursor !== undefined ? { cursor: query.cursor } : {}),
    }
  )
  if (result.error) {
    sendProjectsError(res, result.error.code)
    return
  }
  return sendProjectsResult(
    res,
    {
      data: {
        executionId: result.data.executionId,
        runId: result.data.runId,
        turns: result.data.turns.map(serializeExecutionTurn),
        entries: result.data.entries.map(serializeTimelineEntry),
        nextCursor: result.data.nextCursor,
        hasMore: result.data.hasMore,
      },
      error: null,
    },
    200
  )
}

export async function readExecutionObserver(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  return sendProjectsResult(
    res,
    await getExecutionObserverStatus(params.organizationId, params.executionId),
    200
  )
}

export async function readExecutionTurns(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  const result = await listExecutionTurns(
    params.organizationId,
    params.executionId
  )
  if (result.error) {
    sendProjectsError(res, result.error.code)
    return
  }
  return sendProjectsResult(
    res,
    { data: result.data.map(serializeExecutionTurn), error: null },
    200
  )
}

export async function readExecutionItems(req: Request, res: Response) {
  const params = executionParamsSchema.parse(req.params)
  const query = timelineQuerySchema.parse(req.query)
  const result = await listExecutionItems(
    params.organizationId,
    params.executionId,
    {
      ...(query.turnId !== undefined ? { turnId: query.turnId } : {}),
      ...(query.kinds !== undefined ? { kinds: query.kinds } : {}),
      ...(query.limit !== undefined ? { limit: query.limit } : {}),
      ...(query.cursor !== undefined ? { cursor: query.cursor } : {}),
    }
  )
  if (result.error) {
    sendProjectsError(res, result.error.code)
    return
  }
  return sendProjectsResult(
    res,
    {
      data: {
        items: result.data.items.map(serializeExecutionItem),
        nextCursor: result.data.nextCursor,
        hasMore: result.data.hasMore,
      },
      error: null,
    },
    200
  )
}

export async function readTaskRollups(req: Request, res: Response) {
  const params = runParamsSchema.parse(req.params)
  const result = await getTaskRollups(params.organizationId, params.runId)
  if (result.error) {
    sendProjectsError(res, result.error.code)
    return
  }
  return sendProjectsResult(
    res,
    { data: result.data.map(serializeTaskRollup), error: null },
    200
  )
}
