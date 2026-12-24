import {
  withProjectsDeadline,
  ProjectsApiTimeoutError,
} from './request-timeout.js'
import {
  NETWORK_OFFLINE_ERROR,
  sendClientRequest,
  type ClientRequestInit,
} from './http.js'
import { z } from 'zod'

import {
  isProjectsApiUnavailable,
  isProjectsOutageStatus,
  projectsApiUnavailable,
} from './api-availability.js'
import { clientIdentityHeaders } from './client-compat.js'
import { credentialHeaders } from './credential-headers.js'
import type { Runtime } from './runtime.js'
import type { ClientError, Result } from './types.js'
import { completionBlockerSchema } from './delivery-provenance-types.js'

const errorSchema = z.object({
  code: z.string(),
  message: z.string(),
  param: z.string().optional(),
  description: z.string().optional(),
  nextAction: z.string().optional(),
  retryable: z.boolean().optional(),
  blocking: z.boolean().optional(),
  blockers: z.array(completionBlockerSchema).optional(),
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

function projectsClientError(
  code: 'projects/not-configured' | 'projects/invalid-response'
): ClientError {
  if (code === 'projects/not-configured') {
    return {
      code: 'projects/not-configured',
      message: 'The Projects client is not configured.',
    }
  }
  return {
    code: 'projects/invalid-response',
    message: 'The Projects service returned an invalid response.',
  }
}

/**
 * Keeps the `projects/not-configured` code but names the sanitized cause.
 * Only the registered credential code and the credential's own cause string
 * are surfaced; no key, token, header or response body is ever included.
 */
function credentialFailure(
  error: { code: string; details?: unknown } | null
): ClientError {
  const base = projectsClientError('projects/not-configured')
  if (!error) return base
  const cause =
    typeof error.details === 'object' &&
    error.details !== null &&
    'cause' in error.details &&
    typeof error.details.cause === 'string'
      ? error.details.cause
      : undefined
  const reason = cause ? `${error.code}: ${cause}` : error.code
  return {
    ...base,
    message: `${base.message} Credential failure: ${reason}.`,
    details: { credentialError: error.code, ...(cause ? { cause } : {}) },
  }
}

function agentSessionHeader(runtime: Runtime): Record<string, string> {
  const id =
    typeof runtime.agentSessionId === 'function'
      ? runtime.agentSessionId()
      : runtime.agentSessionId
  return id ? { 'x-876-agent-session': id } : {}
}

export async function request<T>(
  runtime: Runtime,
  init: ClientRequestInit,
  dataSchema: z.ZodType<T>,
  /** What the caller already holds: the answer when nothing changed (304). */
  unchanged?: T
): Promise<Result<T>> {
  let credential: Awaited<ReturnType<typeof credentialHeaders>>
  try {
    credential = await withProjectsDeadline(
      init.method,
      init.path,
      init.signal,
      () => credentialHeaders(runtime)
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
  if (!credential || credential.error !== null)
    return {
      data: null,
      error:
        credential?.error && isProjectsApiUnavailable(credential.error)
          ? credential.error
          : credentialFailure(credential ? credential.error : null),
    }

  const response = await sendClientRequest(
    { baseUrl: runtime.baseUrl, fetch: runtime.fetch },
    {
      ...init,
      headers: {
        ...clientIdentityHeaders(runtime.client),
        ...agentSessionHeader(runtime),
        ...init.headers,
        ...credential.data,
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
  if (response.status === 304 && unchanged !== undefined)
    return { data: unchanged, error: null }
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
      error: projectsClientError('projects/invalid-response'),
    }
  }

  if (envelope.data.error)
    return {
      data: null,
      error:
        envelope.data.error.code === 'projects/not-found'
          ? {
              ...envelope.data.error,
              details: {
                operation: `${init.method} ${init.path.split('?')[0]}`,
                recovery:
                  'The deployed Projects API does not expose this route. Deploy a compatible API build before retrying.',
              },
            }
          : envelope.data.error,
    }

  const parsed = dataSchema.safeParse(envelope.data.data)
  if (!response.ok || !parsed.success) {
    reportInvalidResponse(
      `${response.status} response body`,
      parsed.success ? response.payload : parsed.error.issues
    )
    return {
      data: null,
      error: projectsClientError('projects/invalid-response'),
    }
  }

  return { data: parsed.data, error: null }
}
