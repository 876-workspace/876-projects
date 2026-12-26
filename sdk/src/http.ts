import {
  ProjectsApiTimeoutError,
  PROJECTS_API_TOTAL_TIMEOUT_MS,
  projectsApiLongTimeoutMs,
  withProjectsDeadline,
} from './request-timeout.js'

/** Shared, explicitly configured Projects HTTP transport. */
export type ResourceFactory<TRuntime, TResource> = (
  runtime: TRuntime
) => TResource

// ── HTTP transport ───────────────────────────────────────────────────────────
//
// Owns the mechanics every client repeats — URL resolution against
// absolute or same-origin base URLs, query serialization, JSON headers and
// body handling, and safe JSON payload parsing. It deliberately does **not**
// shape errors: each tier package maps the raw transport result onto its own
// client-safe error contract (`auth/*` with Zod validation in the auth client,
// `admin/*` in `@876/admin`).

/** HTTP methods used by 876 client packages. */
export type ClientHttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

/** Transport configuration a tier runtime provides for each request. */
export type ClientTransport = {
  /** Base URL requests are resolved against (absolute or same-origin path). */
  baseUrl: string
  /** Fetch implementation (injectable for tests and custom runtimes). */
  fetch: typeof fetch
}

/** Query parameters; `undefined` values are dropped, a list repeats as `key[]`. */
export type ClientQuery = Record<
  string,
  string | number | boolean | readonly string[] | undefined
>

/** A single request sent through {@link sendClientRequest}. */
export type ClientRequestInit = {
  method: ClientHttpMethod
  /** Endpoint path, resolved against the transport base URL. */
  path: string
  /** JSON-serialized request body (omitted when `undefined`). */
  body?: unknown
  /** Query parameters. */
  query?: ClientQuery | undefined
  /** Extra headers merged over the JSON defaults (e.g. credential headers). */
  headers?: Record<string, string> | undefined
  /** Optional AbortSignal to cancel the request. */
  signal?: AbortSignal | undefined
  /** Credentials mode; only set on the request when provided. */
  credentials?: RequestCredentials | undefined
  /** Retry transient transport failures. Defaults to a small retry budget. */
  retry?: ClientRetryOptions | false | undefined
  /** Deadline for a long-running operation, in place of the ordinary HTTP deadlines. */
  timeoutMs?: number | undefined
}

export type ClientRetryOptions = {
  attempts?: number
  delayMs?: number
  maxDelayMs?: number
}

/** The raw transport outcome before tier-specific error shaping. */
export type ClientHttpResult =
  | { networkError: false; ok: boolean; status: number; payload: unknown }
  | {
      networkError: true
      ok: false
      status: 0
      payload: null
      timeout?: ProjectsApiTimeoutError
    }

/** Client-safe error returned by same-origin application transports. */
export interface ClientAppError {
  /** Stable machine-readable error code. */
  code: string
  /** Human-readable error message. */
  message: string
  /** Caller-safe machine-readable metadata, when the route sends any. */
  details?: unknown
}

/** Canonical result returned by same-origin application transports. */
export type ClientApiResult<T> =
  { data: T; error: null } | { data: null; error: ClientAppError }

/** Shared error returned when a request cannot reach the server. */
export const NETWORK_OFFLINE_ERROR = {
  code: 'network/offline',
  message: 'No internet connection. Check your connection and try again.',
} as const satisfies ClientAppError

/** Shared error returned when a server response violates the API contract. */
export const CLIENT_INVALID_RESPONSE_ERROR = {
  code: 'client/invalid-response',
  message: 'The server returned an invalid response. Please try again.',
} as const satisfies ClientAppError

const jsonHeaders = { 'Content-Type': 'application/json' } as const
const transientStatusCodes = new Set([408, 425, 429, 500, 502, 503, 504])
const defaultRetryOptions = {
  attempts: 3,
  delayMs: 250,
  maxDelayMs: 1_000,
} satisfies Required<ClientRetryOptions>

/**
 * Sends a same-origin application request and validates its result envelope.
 *
 * Expected API and network failures resolve as values. Only the canonical
 * `{ data, error }` envelope is accepted, and server-only HTTP metadata is
 * never copied into the returned error.
 */
export async function requestApiResult<T>(
  input: RequestInfo | URL,
  init?: RequestInit,
  fetchImplementation: typeof fetch = globalThis.fetch
): Promise<ClientApiResult<T>> {
  const headers = new Headers(init?.headers)
  if (!headers.has('content-type'))
    headers.set('content-type', 'application/json')

  try {
    const method =
      init?.method ?? (input instanceof Request ? input.method : 'GET')
    const url = input instanceof Request ? input.url : String(input)
    const caller =
      init?.signal ?? (input instanceof Request ? input.signal : undefined)
    return await withProjectsDeadline(
      method,
      new URL(url, 'http://localhost').pathname,
      caller,
      async (signal) => {
        const response = await fetchImplementation(input, {
          ...init,
          headers,
          signal,
        })
        return readApiResult<T>(response)
      }
    )
  } catch (error) {
    return {
      data: null,
      error:
        error instanceof ProjectsApiTimeoutError
          ? { code: error.code, message: error.message }
          : NETWORK_OFFLINE_ERROR,
    }
  }
}

/** Validates a Fetch response as a canonical application result envelope. */
export async function readApiResult<T>(
  response: Response
): Promise<ClientApiResult<T>> {
  const payload: unknown = await response.json().catch(() => null)
  if (!isApiResultEnvelope(payload)) return invalidClientResponse()

  if (payload.error !== null) {
    const error = toClientAppError(payload.error)

    return error ? { data: null, error } : invalidClientResponse()
  }

  if (!response.ok) return invalidClientResponse()

  return { data: payload.data as T, error: null }
}

function isApiResultEnvelope(
  payload: unknown
): payload is { data: unknown; error: unknown } {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    Object.prototype.hasOwnProperty.call(payload, 'data') &&
    Object.prototype.hasOwnProperty.call(payload, 'error') &&
    Object.keys(payload).every((key) => key === 'data' || key === 'error')
  )
}

function toClientAppError(error: unknown): ClientAppError | null {
  if (typeof error !== 'object' || error === null) return null

  const record = error as Record<string, unknown>
  if (
    typeof record.code !== 'string' ||
    record.code.trim() === '' ||
    typeof record.message !== 'string' ||
    record.message.trim() === '' ||
    'httpStatus' in record ||
    'status' in record
  )
    return null

  return {
    code: record.code,
    message: record.message,
    ...(record.details !== undefined ? { details: record.details } : {}),
  }
}

function invalidClientResponse<T>(): ClientApiResult<T> {
  return { data: null, error: CLIENT_INVALID_RESPONSE_ERROR }
}

/**
 * Sends a JSON request and returns the raw `{ ok, status, payload }` outcome.
 *
 * Network/fetch failures resolve to `{ networkError: true }` instead of
 * throwing; an unparseable response body resolves with a `null` payload.
 * Callers map the outcome onto their tier's `{ data, error }` envelope.
 *
 * @param transport - Base URL and fetch implementation.
 * @param init - The request to send.
 * @returns A Promise resolving to the raw transport result.
 */
export async function sendClientRequest(
  transport: ClientTransport,
  init: ClientRequestInit
): Promise<ClientHttpResult> {
  const retry = resolveRetryOptions(init.retry)
  const offline = {
    networkError: true,
    ok: false,
    status: 0,
    payload: null,
  } as const
  try {
    return await withProjectsDeadline(
      init.method,
      init.path,
      init.signal,
      async (totalSignal) => {
        for (let attempt = 1; attempt <= retry.attempts; attempt += 1) {
          totalSignal.throwIfAborted()
          try {
            const result = await withProjectsDeadline(
              init.method,
              init.path,
              totalSignal,
              async (signal) => {
                const requestInit: RequestInit = {
                  method: init.method,
                  headers: { ...jsonHeaders, ...init.headers },
                  signal,
                }
                if (init.credentials) requestInit.credentials = init.credentials
                if (init.body !== undefined)
                  requestInit.body = JSON.stringify(init.body)
                const response = await (0, transport.fetch)(
                  resolveClientUrl(transport.baseUrl, init.path, init.query),
                  requestInit
                )
                const payload: unknown = await response.json().catch(() => null)
                signal.throwIfAborted()
                return {
                  networkError: false,
                  ok: response.ok,
                  status: response.status,
                  payload,
                } as const
              },
              init.timeoutMs
            )
            if (
              !shouldRetryStatus(init.method, result.status) ||
              attempt >= retry.attempts
            )
              return result
          } catch (error) {
            if (totalSignal.aborted) throw totalSignal.reason
            if (
              error instanceof ProjectsApiTimeoutError &&
              (init.method !== 'GET' || attempt >= retry.attempts)
            )
              throw error
            if (isAbortError(error) || attempt >= retry.attempts) return offline
          }
          await waitForRetryDelay(attempt, retry, totalSignal)
        }
        return offline
      },
      init.timeoutMs ?? projectsApiLongTimeoutMs(PROJECTS_API_TOTAL_TIMEOUT_MS)
    )
  } catch (error) {
    return error instanceof ProjectsApiTimeoutError
      ? { ...offline, timeout: error }
      : offline
  }
}

function resolveRetryOptions(
  retry: ClientRetryOptions | false | undefined
): Required<ClientRetryOptions> {
  if (retry === false) return { attempts: 1, delayMs: 0, maxDelayMs: 0 }

  return {
    attempts: Math.max(1, retry?.attempts ?? defaultRetryOptions.attempts),
    delayMs: Math.max(0, retry?.delayMs ?? defaultRetryOptions.delayMs),
    maxDelayMs: Math.max(
      0,
      retry?.maxDelayMs ?? defaultRetryOptions.maxDelayMs
    ),
  }
}

function shouldRetryStatus(method: ClientHttpMethod, status: number): boolean {
  return method === 'GET' && transientStatusCodes.has(status)
}

function isAbortError(error: unknown): boolean {
  return (
    typeof DOMException !== 'undefined' &&
    error instanceof DOMException &&
    error.name === 'AbortError'
  )
}

function waitForRetryDelay(
  attempt: number,
  retry: Required<ClientRetryOptions>,
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted || retry.delayMs === 0) return Promise.resolve()

  const delay = Math.min(retry.delayMs * 2 ** (attempt - 1), retry.maxDelayMs)
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, delay)
    signal?.addEventListener('abort', finish, { once: true })
  })
}

/**
 * Shared cursor pagination inputs for TypeScript-facing client methods.
 *
 * Public SDK params use camelCase; resources map to the HTTP wire contract
 * (`starting_after` / `ending_before`) via {@link toCursorQuery}.
 */
export type CursorPageParams = {
  limit?: number | undefined
  startingAfter?: string | undefined
  endingBefore?: string | undefined
}

/**
 * Maps public {@link CursorPageParams} onto the FastAPI list cursor query keys.
 *
 * Undefined fields are preserved and dropped later by `buildClientQuery`.
 */
export function toCursorQuery(params: CursorPageParams = {}): {
  limit?: number | undefined
  starting_after?: string | undefined
  ending_before?: string | undefined
} {
  return {
    limit: params.limit,
    starting_after: params.startingAfter,
    ending_before: params.endingBefore,
  }
}

/** Serializes defined params into a `?key=value` query string (or `''`). */
export function buildClientQuery(params: ClientQuery): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue
    if (typeof value === 'object')
      for (const item of value) search.append(`${key}[]`, item)
    else search.set(key, String(value))
  }

  const query = search.toString()
  return query ? `?${query}` : ''
}

/**
 * Resolves a path against an absolute or same-origin base URL, appending
 * query parameters when present.
 */
export function resolveClientUrl(
  baseUrl: string,
  path: string,
  query?: ClientQuery
): string {
  const queryString = query ? buildClientQuery(query) : ''
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`

  // Absolute URL: use the URL constructor for proper resolution.
  if (base.startsWith('http://') || base.startsWith('https://'))
    return `${new URL(path, base).toString()}${queryString}`

  const cleanPath = path.startsWith('/') ? path.slice(1) : path
  return `${base}${cleanPath}${queryString}`
}
