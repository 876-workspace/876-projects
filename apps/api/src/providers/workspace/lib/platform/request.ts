/**
 * Admin request layer — maps the shared `@876/core/client` transport onto the
 * admin tier's `{ data, error }` envelope and `admin/*` error codes.
 *
 * @module @876/admin/request
 */

import { NETWORK_OFFLINE_ERROR, sendClientRequest } from '@876/projects/shared/core/client/index'
import type { ClientHttpMethod } from '@876/projects/shared/core/client/index'

import type { AdminRuntime } from './runtime.js'
import type { AdminResult, RequestOptions } from './types.js'

/** A single admin API request. */
export type AdminRequestInit = {
  method: ClientHttpMethod
  path: string
  options?: RequestOptions
  body?: unknown
  query?: Record<string, string | number | boolean | undefined>
}

const CORE_AUDIENCE = 'core' as const

/**
 * Returns the service credential headers for the runtime. A credential
 * failure passes through as-is: it is already a `{ data, error }` value with
 * a registered `service-auth/*` code.
 */
async function adminHeaders(
  runtime: AdminRuntime,
  options?: RequestOptions
): Promise<
  | { headers: Record<string, string>; error: null }
  | { headers: null; error: { code: string; message: string } }
> {
  const credential = await runtime.credential.headersFor(CORE_AUDIENCE)
  if (credential.error) return { headers: null, error: credential.error }

  const headers: Record<string, string> = { ...credential.data }

  if (runtime.requestId) headers['x-request-id'] = runtime.requestId

  if (options?.operatorUserId)
    headers['x-876-operator-user-id'] = options.operatorUserId

  return { headers, error: null }
}

/**
 * Sends an admin API request and returns a `{ data, error }` envelope.
 *
 * Non-OK responses surface the server's client-safe `{ code, message }` error
 * (or an `admin/error` fallback); network failures map to
 * `network/offline`.
 */
export async function adminRequest<T>(
  runtime: AdminRuntime,
  init: AdminRequestInit
): Promise<AdminResult<T>> {
  const auth = await adminHeaders(runtime, init.options)
  if (auth.error) return { data: null, error: auth.error }

  const result = await sendClientRequest(
    { baseUrl: runtime.baseUrl, fetch: runtime.fetch },
    {
      method: init.method,
      path: init.path,
      body: init.body,
      query: init.query,
      headers: auth.headers,
    }
  )

  if (result.networkError)
    return {
      data: null,
      error: NETWORK_OFFLINE_ERROR,
    }

  if (result.ok) {
    const payload = result.payload
    if (isAdminResultPayload(payload)) {
      if (payload.error === null)
        return { data: payload.data as T, error: null }

      const err = normalizeAdminError(payload.error)
      return { data: null, error: err }
    }

    return { data: payload as T, error: null }
  }

  const err = normalizeAdminError(result.payload)

  return {
    data: null,
    error: err,
  }
}

function isAdminResultPayload(
  payload: unknown
): payload is { data: unknown; error: unknown } {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    'data' in payload &&
    'error' in payload
  )
}

function normalizeAdminError(errorPayload: unknown): {
  code: string
  message: string
} {
  const payload = isAdminResultPayload(errorPayload)
    ? errorPayload.error
    : errorPayload
  const record =
    typeof payload === 'object' && payload !== null
      ? (payload as Record<string, unknown>)
      : null
  const error =
    record && typeof record.error === 'object' && record.error !== null
      ? (record.error as Record<string, unknown>)
      : record

  return {
    code: typeof error?.code === 'string' ? error.code : 'admin/error',
    message:
      typeof error?.message === 'string' ? error.message : 'An error occurred.',
  }
}
