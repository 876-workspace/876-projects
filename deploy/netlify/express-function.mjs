import serverless from 'serverless-http'

const EMPTY_BODY_STATUS = new Set([101, 204, 205, 304])

/**
 * Serves an Express app from a modern Netlify function. Lambda compatibility
 * mode caps environment variables at 4 KB, which Core's keys exceed, so the
 * function takes a web Request and bridges it through serverless-http.
 */
export function expressFunction(app) {
  const handler = serverless(app, { binary: true })
  return async (request) => {
    const url = new URL(request.url)
    const body = Buffer.from(await request.arrayBuffer())
    const query = {}
    for (const [key, value] of url.searchParams) (query[key] ??= []).push(value)
    const result = await handler(
      {
        httpMethod: request.method,
        path: url.pathname,
        headers: Object.fromEntries(request.headers),
        queryStringParameters: Object.fromEntries(url.searchParams),
        multiValueQueryStringParameters: query,
        body: body.length ? body.toString('base64') : null,
        isBase64Encoded: body.length > 0,
        requestContext: {
          identity: {
            sourceIp: request.headers.get('x-nf-client-connection-ip'),
          },
        },
      },
      {}
    )
    const headers = new Headers()
    for (const [key, value] of Object.entries(result.headers ?? {}))
      headers.set(key, String(value))
    for (const [key, values] of Object.entries(
      result.multiValueHeaders ?? {}
    )) {
      headers.delete(key)
      for (const value of values) headers.append(key, String(value))
    }
    const empty =
      request.method === 'HEAD' || EMPTY_BODY_STATUS.has(result.statusCode)
    return new Response(
      empty
        ? null
        : Buffer.from(
            result.body ?? '',
            result.isBase64Encoded ? 'base64' : 'utf8'
          ),
      { status: result.statusCode, headers }
    )
  }
}
