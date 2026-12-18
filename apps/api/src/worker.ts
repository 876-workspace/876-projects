import { httpServerHandler } from 'cloudflare:node'

type Handler = ReturnType<typeof httpServerHandler>
type Env = { PROJECTS_DB?: { connectionString: string } }

let handler: Handler | undefined

/**
 * Cloudflare Workers entrypoint. The Express application is built on the
 * first request rather than at import, so its setup does not count against
 * the Worker startup CPU limit. It listens on a virtual port that Workers
 * routes incoming requests to.
 */
async function load(env: Env): Promise<Handler> {
  if (handler) return handler
  useHyperdrive(env)
  const { default: app } = await import('./index.js')
  app.listen(8080)
  handler = httpServerHandler({ port: 8080 })
  return handler
}

/**
 * Routes database connections through the Hyperdrive binding when it is
 * present. Hyperdrive drops the URL's query, so the schema parameter from the
 * configured URL is carried over.
 */
function useHyperdrive(env: Env) {
  const hyperdrive = env.PROJECTS_DB?.connectionString
  if (!hyperdrive) return
  const url = new URL(hyperdrive)
  const configured = process.env.PROJECTS_DATABASE_URL
  const schema = configured && new URL(configured).searchParams.get('schema')
  if (schema) url.searchParams.set('schema', schema)
  process.env.PROJECTS_DATABASE_URL = url.toString()
}

export default {
  async fetch(request, env, context) {
    const loaded = await load(env as Env)
    // Cloudflare compresses responses at the edge. Letting Express compress
    // too would encode the body twice.
    const headers = new Headers(request.headers)
    headers.delete('accept-encoding')
    return loaded.fetch!(new Request(request, { headers }), env, context)
  },
} satisfies ExportedHandler
