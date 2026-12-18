import { httpServerHandler } from 'cloudflare:node'

type Handler = ReturnType<typeof httpServerHandler>

let handler: Handler | undefined

/**
 * Cloudflare Workers entrypoint. The Express application is built on the
 * first request rather than at import, so its setup does not count against
 * the Worker startup CPU limit. It listens on a virtual port that Workers
 * routes incoming requests to.
 */
async function load(): Promise<Handler> {
  if (handler) return handler
  const { default: app } = await import('./index.js')
  app.listen(8080)
  handler = httpServerHandler({ port: 8080 })
  return handler
}

export default {
  async fetch(request, env, context) {
    const loaded = await load()
    // Cloudflare compresses responses at the edge. Letting Express compress
    // too would encode the body twice.
    const headers = new Headers(request.headers)
    headers.delete('accept-encoding')
    return loaded.fetch!(new Request(request, { headers }), env, context)
  },
} satisfies ExportedHandler
