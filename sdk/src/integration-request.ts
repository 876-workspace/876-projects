import { projectsFetch, ProjectsApiTimeoutError } from './request-timeout.js'
import {
  NETWORK_OFFLINE_ERROR,
  sendClientRequest,
  type ClientRequestInit,
} from './http.js'
import type { ServiceCredential } from './shared/core/service-auth/client.js'
import { z } from 'zod'

import {
  isProjectsApiUnavailable,
  isProjectsOutageStatus,
  projectsApiUnavailable,
} from './api-availability.js'
import { clientIdentityHeaders, type ClientIdentity } from './client-compat.js'
import type { ClientError, Result } from './types.js'

const PROJECTS_AUDIENCE = 'projects' as const

export interface IntegrationRuntime {
  baseUrl: string
  /** First-party service credential for the `projects` audience. Server-only. */
  credential: ServiceCredential
  /** External integration token (`<clientId>.<secret>`) for `/v1/integration`. */
  token?: string
  fetch: typeof fetch
  requestId?: string
  client: ClientIdentity
}

export interface IntegrationClientOptions {
  baseUrl: string
  /** First-party service credential for the `projects` audience. Server-only. */
  credential: ServiceCredential
  /** External integration token (`<clientId>.<secret>`) for `/v1/integration`. */
  token?: string
  fetch?: typeof fetch
  requestId?: string
  client?: ClientIdentity
}

const errorSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
})

const envelopeSchema = z.object({
  data: z.unknown().nullable(),
  error: errorSchema.nullable(),
})

function reportInvalidResponse(stage: string, issues: unknown): void {
  if (typeof window !== 'undefined') return
  console.error(
    `[projects/invalid-response] ${stage} failed validation:`,
    issues
  )
}

function integrationClientError(
  code: 'projects/not-configured' | 'projects/invalid-response'
): ClientError {
  if (code === 'projects/not-configured') {
    return {
      code: 'projects/not-configured',
      message: 'The Projects integration client is not configured.',
    }
  }
  return {
    code: 'projects/invalid-response',
    message: 'The Projects service returned an invalid response.',
  }
}

export async function integrationRequest<T>(
  runtime: IntegrationRuntime,
  credential: 'internal' | 'bearer',
  init: ClientRequestInit,
  dataSchema: z.ZodType<T>
): Promise<Result<T>> {
  let authHeaders: Record<string, string> | null = null
  if (credential === 'bearer') {
    if (!runtime.token)
      return {
        data: null,
        error: integrationClientError('projects/not-configured'),
      }
    authHeaders = { authorization: `Bearer ${runtime.token}` }
  } else {
    const resolved = await runtime.credential.headersFor(PROJECTS_AUDIENCE)
    if (resolved.error)
      return {
        data: null,
        error: isProjectsApiUnavailable(resolved.error)
          ? resolved.error
          : integrationClientError('projects/not-configured'),
      }
    authHeaders = resolved.data
  }

  const response = await sendClientRequest(
    { baseUrl: runtime.baseUrl, fetch: runtime.fetch },
    {
      ...init,
      headers: {
        ...clientIdentityHeaders(runtime.client),
        ...init.headers,
        ...authHeaders,
        ...(runtime.requestId ? { 'x-request-id': runtime.requestId } : {}),
      },
    }
  )

  if (response.networkError)
    return {
      data: null,
      error: response.timeout
        ? { code: response.timeout.code, message: response.timeout.message }
        : NETWORK_OFFLINE_ERROR,
    }
  const envelope = envelopeSchema.safeParse(response.payload)
  if (isProjectsOutageStatus(response.status, envelope.data?.error?.code))
    return {
      data: null,
      error: projectsApiUnavailable(runtime.baseUrl, response.status),
    }
  if (!envelope.success) {
    reportInvalidResponse('response envelope', envelope.error.issues)
    return {
      data: null,
      error: integrationClientError('projects/invalid-response'),
    }
  }

  if (envelope.data.error) return { data: null, error: envelope.data.error }

  const parsed = dataSchema.safeParse(envelope.data.data)
  if (!response.ok || !parsed.success) {
    reportInvalidResponse(
      `${response.status} response body`,
      parsed.success ? response.payload : parsed.error.issues
    )
    return {
      data: null,
      error: integrationClientError('projects/invalid-response'),
    }
  }

  return { data: parsed.data, error: null }
}

export async function integrationRequestText(
  runtime: IntegrationRuntime,
  credential: 'internal' | 'bearer',
  init: ClientRequestInit
): Promise<Result<string>> {
  let authHeaders: Record<string, string> | null = null
  if (credential === 'bearer') {
    if (!runtime.token)
      return {
        data: null,
        error: integrationClientError('projects/not-configured'),
      }
    authHeaders = { authorization: `Bearer ${runtime.token}` }
  } else {
    const resolved = await runtime.credential.headersFor(PROJECTS_AUDIENCE)
    if (resolved.error)
      return {
        data: null,
        error: isProjectsApiUnavailable(resolved.error)
          ? resolved.error
          : integrationClientError('projects/not-configured'),
      }
    authHeaders = resolved.data
  }

  let response: Response
  try {
    const url = `${runtime.baseUrl.replace(/\/$/, '')}${init.path}`
    response = await projectsFetch(runtime.fetch)(url, {
      method: init.method,
      headers: {
        ...clientIdentityHeaders(runtime.client),
        accept: 'text/csv',
        ...authHeaders,
        ...(runtime.requestId ? { 'x-request-id': runtime.requestId } : {}),
      },
      signal: init.signal,
    })
  } catch (error) {
    return {
      data: null,
      error:
        error instanceof ProjectsApiTimeoutError
          ? { code: error.code, message: error.message }
          : NETWORK_OFFLINE_ERROR,
    }
  }

  if (!response.ok) {
    let payload: unknown = null
    try {
      payload = await response.json()
    } catch {
      payload = null
    }
    const envelope = envelopeSchema.safeParse(payload)
    if (isProjectsOutageStatus(response.status, envelope.data?.error?.code))
      return {
        data: null,
        error: projectsApiUnavailable(runtime.baseUrl, response.status),
      }
    if (envelope.success && envelope.data.error)
      return { data: null, error: envelope.data.error }
    reportInvalidResponse(`${response.status} csv error body`, payload)
    return {
      data: null,
      error: integrationClientError('projects/invalid-response'),
    }
  }

  return { data: await response.text(), error: null }
}
