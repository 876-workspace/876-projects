import { resolveClientUrl, sendClientRequest } from '@876/projects/shared/core/client/index'
import type { ClientHttpMethod } from '@876/projects/shared/core/client/index'
import type { z } from 'zod'

import type { Error, Result } from '@876/projects/shared/billing/types/index'

/** Returned when the Billing service's `baseUrl` cannot be reached (down, wrong host/port, or not started in this environment) — distinct from the browser being offline. */
const BILLING_UNREACHABLE_ERROR: Error = {
  code: 'billing/unreachable',
  message:
    'Could not reach the Billing service. It may not be running or reachable at its configured URL.',
}

export interface Transport {
  baseUrl: string
  fetch: typeof fetch
  credentials?: RequestCredentials
  headers?: Record<string, string>
}

export interface TransportRequest {
  method: ClientHttpMethod
  path: string
  body?: unknown
  query?: Record<string, string | number | boolean | undefined>
  headers?: Record<string, string>
  signal?: AbortSignal
}

/** Maps the shared HTTP transport onto Billing's `{ data, error }` contract. */
export async function sendRequest<T>(
  transport: Transport,
  request: TransportRequest,
  responseSchema: z.ZodType<T>
): Promise<Result<T>> {
  const result = await sendClientRequest(
    { baseUrl: transport.baseUrl, fetch: transport.fetch },
    {
      method: request.method,
      path: request.path,
      body: request.body,
      query: request.query,
      credentials: transport.credentials,
      headers: { ...request.headers, ...transport.headers },
      signal: request.signal,
    }
  )

  if (result.networkError)
    return {
      data: null,
      error: BILLING_UNREACHABLE_ERROR,
    }

  if (!isResultEnvelope(result.payload)) return invalidResponse()
  if (result.payload.error !== null)
    return { data: null, error: normalizeError(result.payload.error) }
  if (!result.ok) return invalidResponse()

  return parseData(result.payload.data, responseSchema)
}

function parseData<T>(payload: unknown, schema: z.ZodType<T>): Result<T> {
  const parsed = schema.safeParse(payload)
  if (parsed.success) return { data: parsed.data, error: null }

  return invalidResponse()
}

function invalidResponse<T>(): Result<T> {
  return {
    data: null,
    error: {
      code: 'billing/invalid-response',
      message: 'The Billing service returned an invalid response.',
    },
  }
}

function isResultEnvelope(
  payload: unknown
): payload is { data: unknown; error: unknown } {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    'data' in payload &&
    'error' in payload &&
    Object.keys(payload).every((key) => key === 'data' || key === 'error')
  )
}

function normalizeError(payload: unknown): Error {
  const value = isResultEnvelope(payload) ? payload.error : payload
  const record =
    typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : null

  return {
    code:
      typeof record?.code === 'string' ? record.code : 'billing/unknown-error',
    message:
      typeof record?.message === 'string'
        ? record.message
        : 'The Billing request failed.',
    ...(typeof record?.param === 'string' ? { param: record.param } : {}),
  }
}

/** A file the Billing API returned as raw bytes (a PDF or a ZIP). */
export type DownloadedFile = {
  bytes: Uint8Array
  filename: string
  contentType: string
}

/**
 * Sends a request whose success body is a file, not a JSON envelope. Failures
 * still arrive as the JSON error envelope and come back as values.
 */
export async function sendFileRequest(
  transport: Transport,
  request: TransportRequest
): Promise<Result<DownloadedFile>> {
  let response: Response
  try {
    response = await transport.fetch(
      resolveClientUrl(transport.baseUrl, request.path, request.query),
      {
        method: request.method,
        headers: {
          ...(request.body === undefined
            ? {}
            : { 'content-type': 'application/json' }),
          ...request.headers,
          ...transport.headers,
        },
        ...(request.body === undefined
          ? {}
          : { body: JSON.stringify(request.body) }),
        ...(transport.credentials
          ? { credentials: transport.credentials }
          : {}),
        ...(request.signal ? { signal: request.signal } : {}),
      }
    )
  } catch {
    return { data: null, error: BILLING_UNREACHABLE_ERROR }
  }

  const contentType =
    response.headers.get('content-type')?.split(';')[0]?.trim() ?? ''
  if (!response.ok || contentType === 'application/json') {
    const payload: unknown = await response.json().catch(() => null)
    if (isResultEnvelope(payload) && payload.error !== null)
      return { data: null, error: normalizeError(payload.error) }
    return invalidResponse()
  }

  return {
    data: {
      bytes: new Uint8Array(await response.arrayBuffer()),
      filename: filenameFromDisposition(
        response.headers.get('content-disposition')
      ),
      contentType,
    },
    error: null,
  }
}

/** Prefers the RFC 6266 `filename*` form, which carries the exact UTF-8 name. */
export function filenameFromDisposition(header: string | null): string {
  if (!header) return 'document'
  const extended = /filename\*=UTF-8''([^;]+)/i.exec(header)?.[1]
  if (extended) {
    try {
      return decodeURIComponent(extended.trim())
    } catch {
      // Fall through to the plain form when the encoded name is malformed.
    }
  }
  return /filename="([^"]*)"/i.exec(header)?.[1] ?? 'document'
}
