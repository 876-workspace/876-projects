import { fetchApiBridge } from '@876/projects/shared/core/fetch/bridge'

export function proxyIdentityAuth(
  path: string,
  init: {
    method: string
    headers: Headers
    body?: Uint8Array
    search: string
  }
): Promise<Response> {
  if (!process.env.API_URL) {
    return Promise.resolve(
      Response.json(
        {
          data: null,
          error: {
            code: 'auth/unavailable',
            message: 'Identity provider is not configured.',
          },
        },
        { status: 503 }
      )
    )
  }
  return fetchApiBridge(path, {
    ...init,
    body: init.body ? Buffer.from(init.body) : undefined,
    baseUrl: process.env.API_URL,
  })
}
