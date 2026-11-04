import { sendClientRequest } from '@876/projects/shared/core/client/index'
import { serviceTokenSchema } from '@876/projects/shared/core/service-auth/claims'

/** Core validates the presented key; never substitute the API's own credential. */
export async function exchangeProjectsServiceToken(
  secretKey: string,
  input: { audience: 'projects'; organizationId?: string }
) {
  const result = await sendClientRequest(
    {
      baseUrl: process.env.API_URL?.trim() || 'http://localhost:4000',
      fetch: globalThis.fetch,
    },
    {
      method: 'POST',
      path: '/service-tokens',
      headers: { 'x-876-api-key': secretKey },
      body: input,
      signal: AbortSignal.timeout(10_000),
    }
  )
  if (result.status === 401 || result.status === 403)
    return {
      status: result.status,
      payload: {
        data: null,
        error: {
          code: 'service-auth/credential-rejected',
          message: 'Service credential rejected.',
        },
      },
    }
  const payload = result.payload
  const data =
    payload && typeof payload === 'object' && 'data' in payload
      ? payload.data
      : payload
  const parsed = serviceTokenSchema.safeParse(data)
  if (
    result.networkError ||
    !result.ok ||
    !parsed.success ||
    parsed.data.audience !== 'projects'
  )
    return {
      status: 503,
      payload: {
        data: null,
        error: {
          code: 'service-auth/unavailable',
          message: 'Service authentication is unavailable.',
        },
      },
    }
  return { status: 200, payload: { data: parsed.data, error: null } }
}
