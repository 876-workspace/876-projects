import { sendRequest } from '../transport.js'
import type { TransportRequest } from '../transport.js'
import type { Result } from '@876/projects/shared/billing/types/index'
import type { AdminRuntime } from './runtime.js'
import type { z } from 'zod'

const BILLING_AUDIENCE = 'billing' as const

/** Sends one authenticated request to Billing's service tier. */
export async function AdminRequest<T>(
  runtime: AdminRuntime,
  request: TransportRequest,
  responseSchema: z.ZodType<T>
): Promise<Result<T>> {
  const credential = await runtime.credential.headersFor(BILLING_AUDIENCE)
  if (credential.error)
    return Promise.resolve({
      data: null,
      error: {
        code: 'billing/admin-not-configured',
        message: 'Billing synchronization is not configured.',
      },
    })

  return sendRequest<T>(
    {
      baseUrl: runtime.baseUrl,
      fetch: runtime.fetch,
      headers: {
        ...credential.data,
        ...(runtime.requestId ? { 'x-request-id': runtime.requestId } : {}),
      },
    },
    request,
    responseSchema
  )
}
