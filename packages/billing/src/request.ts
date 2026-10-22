import type { Runtime } from './runtime'
import { sendFileRequest, sendRequest } from './transport'
import type { DownloadedFile, Transport, TransportRequest } from './transport'
import type { Result } from './types'
import type { z } from 'zod'

function tenantTransport(runtime: Runtime): Transport {
  return {
    baseUrl: runtime.baseUrl,
    fetch: runtime.fetch,
    credentials: runtime.credentials,
    headers: {
      ...(runtime.accessToken
        ? { Authorization: `Bearer ${runtime.accessToken}` }
        : {}),
      ...(runtime.organizationId
        ? { 'x-billing-organization-id': runtime.organizationId }
        : {}),
      ...(runtime.requestId ? { 'x-request-id': runtime.requestId } : {}),
    },
  }
}

/** Sends one tenant-scoped request to the versioned Billing API. */
export function Request<T>(
  runtime: Runtime,
  request: TransportRequest,
  responseSchema: z.ZodType<T>
): Promise<Result<T>> {
  return sendRequest<T>(tenantTransport(runtime), request, responseSchema)
}

/** Sends one tenant-scoped request whose success body is a file. */
export function FileRequest(
  runtime: Runtime,
  request: TransportRequest
): Promise<Result<DownloadedFile>> {
  return sendFileRequest(tenantTransport(runtime), request)
}
