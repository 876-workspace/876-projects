import { getError, toAppError } from '@876/projects/shared/core/index'
import {
  NETWORK_OFFLINE_ERROR,
  sendClientRequest,
  type ClientRequestInit,
} from '@876/projects/shared/core/client/index'
import { z } from 'zod'
import type { TimeRuntime } from './runtime.js'
import type { TimeResult } from '@876/projects/shared/time/types'

const envelopeSchema = z.object({
  data: z.unknown().nullable(),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
})
function clientError(code: 'time/not-configured' | 'time/invalid-response') {
  return toAppError(getError(code))
}

async function serviceCredentialHeaders(
  runtime: TimeRuntime
): Promise<Record<string, string> | null> {
  if (runtime.credential) {
    const credential = await runtime.credential.headersFor(TIME_AUDIENCE)
    if (credential.error) return null
    return { ...credential.data }
  }
  if (runtime.apiKey) return { 'x-876-api-key': runtime.apiKey }
  return null
}

const TIME_AUDIENCE = 'time' as const

export async function timeRequest<T>(
  runtime: TimeRuntime,
  init: ClientRequestInit,
  schema: z.ZodType<T>
): Promise<TimeResult<T>> {
  if (
    !runtime.baseUrl ||
    (runtime.requiresAccessToken && !runtime.accessToken)
  )
    return { data: null, error: clientError('time/not-configured') }
  const serviceHeaders = await serviceCredentialHeaders(runtime)
  if (!serviceHeaders)
    return { data: null, error: clientError('time/not-configured') }
  const response = await sendClientRequest(
    { baseUrl: runtime.baseUrl, fetch: runtime.fetch },
    {
      ...init,
      headers: {
        ...init.headers,
        ...serviceHeaders,
        ...(runtime.accessToken
          ? { authorization: `Bearer ${runtime.accessToken}` }
          : {}),
        ...(runtime.actorUserId
          ? { 'x-actor-user-id': runtime.actorUserId }
          : {}),
        ...(runtime.requestId ? { 'x-request-id': runtime.requestId } : {}),
      },
    }
  )
  if (response.networkError) return { data: null, error: NETWORK_OFFLINE_ERROR }
  const envelope = envelopeSchema.safeParse(response.payload)
  if (!envelope.success)
    return { data: null, error: clientError('time/invalid-response') }
  if (envelope.data.error) return { data: null, error: envelope.data.error }
  const parsed = schema.safeParse(envelope.data.data)
  if (!response.ok || !parsed.success)
    return { data: null, error: clientError('time/invalid-response') }
  return { data: parsed.data, error: null }
}
