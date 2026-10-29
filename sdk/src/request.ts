import {
  NETWORK_OFFLINE_ERROR,
  sendClientRequest,
  type ClientRequestInit,
} from './shared/core/client/index.js'
import { z } from 'zod'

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
  dataSchema: z.ZodType<T>
): Promise<Result<T>> {
  return requestInternal(runtime, init, dataSchema, true)
}

/** For bearer claims exchanged at an explicitly public endpoint. */
export async function requestPublic<T>(
  runtime: Runtime,
  init: ClientRequestInit,
  dataSchema: z.ZodType<T>
): Promise<Result<T>> {
  return requestInternal(runtime, init, dataSchema, false)
}

async function requestInternal<T>(
  runtime: Runtime,
  init: ClientRequestInit,
  dataSchema: z.ZodType<T>,
  authenticated: boolean
): Promise<Result<T>> {
  const credential = authenticated
    ? await credentialHeaders(runtime)
    : { data: {}, error: null }
  if (!credential || credential.error !== null)
    return { data: null, error: projectsClientError('projects/not-configured') }

  const response = await sendClientRequest(
    { baseUrl: runtime.baseUrl, fetch: runtime.fetch },
    {
      ...init,
      headers: {
        ...agentSessionHeader(runtime),
        ...init.headers,
        ...credential.data,
        ...(runtime.requestId ? { 'x-request-id': runtime.requestId } : {}),
      },
    }
  )

  if (response.networkError) return { data: null, error: NETWORK_OFFLINE_ERROR }

  const envelope = envelopeSchema.safeParse(response.payload)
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
