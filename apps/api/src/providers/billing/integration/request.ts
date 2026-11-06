import { sendFileRequest, sendRequest } from '../transport.js'
import type {
  DownloadedFile,
  Transport,
  TransportRequest,
} from '../transport.js'
import type { Result } from '@876/projects/shared/billing/types/index'
import type { IntegrationRuntime } from './runtime.js'
import type { z } from 'zod'

const BILLING_AUDIENCE = 'billing' as const

const NOT_CONFIGURED = {
  code: 'billing/integration-not-configured',
  message: 'Billing integration is not configured.',
}

async function integrationTransport(
  runtime: IntegrationRuntime
): Promise<Transport | null> {
  if (runtime.accessToken)
    return {
      baseUrl: runtime.baseUrl,
      fetch: runtime.fetch,
      headers: {
        Authorization: `Bearer ${runtime.accessToken}`,
        ...(runtime.requestId ? { 'x-request-id': runtime.requestId } : {}),
      },
    }
  const credential = await runtime.credential.headersFor(BILLING_AUDIENCE)
  if (credential.error) return null

  return {
    baseUrl: runtime.baseUrl,
    fetch: runtime.fetch,
    headers: {
      ...credential.data,
      ...(runtime.requestId ? { 'x-request-id': runtime.requestId } : {}),
    },
  }
}

/** Sends one authenticated request through Billing's integration boundary. */
export async function IntegrationRequest<T>(
  runtime: IntegrationRuntime,
  request: TransportRequest,
  responseSchema: z.ZodType<T>
): Promise<Result<T>> {
  const transport = await integrationTransport(runtime)
  if (!transport) return Promise.resolve({ data: null, error: NOT_CONFIGURED })
  return sendRequest(transport, request, responseSchema)
}

/** Sends one integration request whose success body is a file. */
export async function IntegrationFileRequest(
  runtime: IntegrationRuntime,
  request: TransportRequest
): Promise<Result<DownloadedFile>> {
  const transport = await integrationTransport(runtime)
  if (!transport) return Promise.resolve({ data: null, error: NOT_CONFIGURED })
  return sendFileRequest(transport, request)
}
