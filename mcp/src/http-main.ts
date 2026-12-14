import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'
import { createProjectsMcpHttpHandler, type RemoteMcpProvider } from './http.js'

async function main() {
  const path = process.env.PROJECTS_MCP_HTTP_PROVIDER?.trim()
  const resource = process.env.PROJECTS_MCP_HTTP_RESOURCE?.trim()
  const issuer = process.env.PROJECTS_MCP_HTTP_ISSUER?.trim()
  if (!path || !path.startsWith('/') || !resource || !issuer)
    throw new Error(
      'Set the absolute hosted provider module path, HTTPS resource and issuer before enabling HTTP.'
    )
  const loaded = (await import(pathToFileURL(path).href)) as {
    projectsMcpHttpProvider?: RemoteMcpProvider
  }
  if (!loaded.projectsMcpHttpProvider)
    throw new Error(
      'The hosted module does not export projectsMcpHttpProvider.'
    )
  const serve = createProjectsMcpHttpHandler({
    resourceUrl: resource,
    issuerUrl: issuer,
    provider: loaded.projectsMcpHttpProvider,
  })
  const port = Number(process.env.PROJECTS_MCP_HTTP_PORT ?? 4031)
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('Choose a valid HTTP port.')
  const origin = new URL(resource).origin
  const server = createServer(
    { requestTimeout: 15_000, headersTimeout: 10_000 },
    async (req, res) => {
      const target = req.url ?? '/'
      if (
        !target.startsWith('/') ||
        target.startsWith('//') ||
        /[\\\\]/.test(target)
      ) {
        res.writeHead(400).end()
        return
      }
      const abort = new AbortController()
      req.once('aborted', () => abort.abort())
      try {
        const headers = new Headers()
        for (const [name, value] of Object.entries(req.headers)) {
          if (typeof value === 'string') headers.set(name, value)
          else if (Array.isArray(value))
            for (const item of value) headers.append(name, item)
        }
        const method = req.method ?? 'GET'
        const init: RequestInit & { duplex?: 'half' } = {
          method,
          headers,
          signal: abort.signal,
        }
        if (!['GET', 'HEAD'].includes(method)) {
          init.body = Readable.toWeb(
            req
          ) as unknown as ReadableStream<Uint8Array>
          init.duplex = 'half'
        }
        const response = await serve(new Request(`${origin}${target}`, init))
        res.writeHead(response.status, Object.fromEntries(response.headers))
        if (response.body)
          await pipeline(
            Readable.fromWeb(
              response.body as import('node:stream/web').ReadableStream<Uint8Array>
            ),
            res
          )
        else res.end()
      } catch {
        if (!res.headersSent)
          res
            .writeHead(503, {
              'content-type': 'application/json',
              'cache-control': 'no-store',
            })
            .end('{"error":"connector_unavailable"}')
        else res.destroy()
      }
    }
  )
  server.on('error', () => {
    console.error('Projects MCP HTTP could not bind the configured address.')
    process.exitCode = 1
  })
  server.listen(port, process.env.PROJECTS_MCP_HTTP_HOST ?? '127.0.0.1', () => {
    console.error(
      'Projects MCP HTTP listening behind the configured HTTPS resource.'
    )
  })
}

void main().catch(() => {
  // A provider import or verification setup can contain a credential or local path.
  console.error(
    'Projects MCP HTTP configuration is invalid; no listener started.'
  )
  process.exitCode = 1
})
