import type { Request, Response } from 'express'
import { z } from 'zod'

import {
  parseRequestInput,
  sendProjectsError,
  sendProjectsResult,
} from '../../http/result.js'
import {
  mintObserverCredential,
  registerObserver,
  revokeObserverCredential,
} from './runtime.observer.service.js'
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
  ingestEventsBodySchema,
  mintObserverCredentialBodySchema,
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
  const params = parseRequestInput(organizationParamsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const query = parseRequestInput(otlpQuerySchema, req.query, {
    rootParam: 'query',
  })
  if (query.error !== null) return sendProjectsResult(res, query)
  const principal = runtimeObserverPrincipal(res)
  const body = req.body as unknown
  if (!(body instanceof Uint8Array)) {
    sendProjectsError(res, 'projects/runtime-otlp-unsupported-media', {
      param: 'content-type',
    })
    return
  }
  const headerSignal = headerValue(req.headers['x-876-otlp-signal'])
  const signal: OtlpSignal | null =
    query.data.signal ??
    (headerSignal === 'traces' || headerSignal === 'logs' ? headerSignal : null)
  return sendProjectsResult(
    res,
    await receiveOtlp(params.data.organizationId, principal.rawToken, {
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
  const params = parseRequestInput(organizationParamsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const body = parseRequestInput(ingestEventsBodySchema, req.body)
  if (body.error !== null) return sendProjectsResult(res, body)
  const principal = runtimeObserverPrincipal(res)
  return sendProjectsResult(
    res,
    await ingestRuntimeEvents(
      params.data.organizationId,
      principal.rawToken,
      body.data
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
  const params = parseRequestInput(organizationParamsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const body = parseRequestInput(registerObserverBodySchema, req.body)
  if (body.error !== null) return sendProjectsResult(res, body)
  return sendProjectsResult(
    res,
    await registerObserver(params.data.organizationId, body.data),
    201
  )
}

export async function mintRuntimeObserverCredential(
  req: Request,
  res: Response
) {
  const params = parseRequestInput(observerParamsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const body = parseRequestInput(mintObserverCredentialBodySchema, req.body)
  if (body.error !== null) return sendProjectsResult(res, body)
  return sendProjectsResult(
    res,
    await mintObserverCredential(
      params.data.organizationId,
      params.data.observerId,
      body.data
    ),
    201
  )
}

export async function revokeRuntimeObserverCredential(
  req: Request,
  res: Response
) {
  const params = parseRequestInput(observerCredentialParamsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  return sendProjectsResult(
    res,
    await revokeObserverCredential(
      params.data.organizationId,
      params.data.credentialId
    ),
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
export async function readExecutionTimeline(req: Request, res: Response) {
  const params = parseRequestInput(executionParamsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const query = parseRequestInput(timelineQuerySchema, req.query, {
    rootParam: 'query',
  })
  if (query.error !== null) return sendProjectsResult(res, query)
  const result = await getExecutionTimeline(
    params.data.organizationId,
    params.data.executionId,
    {
      ...(query.data.turnId !== undefined ? { turnId: query.data.turnId } : {}),
      ...(query.data.kinds !== undefined ? { kinds: query.data.kinds } : {}),
      ...(query.data.limit !== undefined ? { limit: query.data.limit } : {}),
      ...(query.data.cursor !== undefined ? { cursor: query.data.cursor } : {}),
    }
  )
  if (result.error) return sendProjectsResult(res, result)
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

export async function readExecutionTurns(req: Request, res: Response) {
  const params = parseRequestInput(executionParamsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const result = await listExecutionTurns(
    params.data.organizationId,
    params.data.executionId
  )
  if (result.error) return sendProjectsResult(res, result)
  return sendProjectsResult(
    res,
    { data: result.data.map(serializeExecutionTurn), error: null },
    200
  )
}

export async function readExecutionItems(req: Request, res: Response) {
  const params = parseRequestInput(executionParamsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const query = parseRequestInput(timelineQuerySchema, req.query, {
    rootParam: 'query',
  })
  if (query.error !== null) return sendProjectsResult(res, query)
  const result = await listExecutionItems(
    params.data.organizationId,
    params.data.executionId,
    {
      ...(query.data.turnId !== undefined ? { turnId: query.data.turnId } : {}),
      ...(query.data.kinds !== undefined ? { kinds: query.data.kinds } : {}),
      ...(query.data.limit !== undefined ? { limit: query.data.limit } : {}),
      ...(query.data.cursor !== undefined ? { cursor: query.data.cursor } : {}),
    }
  )
  if (result.error) return sendProjectsResult(res, result)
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
  const params = parseRequestInput(runParamsSchema, req.params, {
    rootParam: 'params',
  })
  if (params.error !== null) return sendProjectsResult(res, params)
  const result = await getTaskRollups(
    params.data.organizationId,
    params.data.runId
  )
  if (result.error) return sendProjectsResult(res, result)
  return sendProjectsResult(
    res,
    { data: result.data.map(serializeTaskRollup), error: null },
    200
  )
}
