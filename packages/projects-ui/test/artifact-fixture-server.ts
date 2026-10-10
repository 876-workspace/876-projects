import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Plugin, ViteDevServer } from 'vite'

async function productionPolicy(
  server: ViteDevServer,
  frameAncestors: string
): Promise<string> {
  const contracts = (await server.ssrLoadModule('@876/projects/contracts')) as {
    buildArtifactContentSecurityPolicy: (options: {
      frameAncestors?: string
    }) => string
  }
  return contracts.buildArtifactContentSecurityPolicy({ frameAncestors })
}

type LoggedAttempt = {
  method: string
  url: string
  cookieHasCanary: boolean
  urlHasCanary: boolean
}

const FIXTURES = new Set(['cooperative.html', 'hostile.html'])

/**
 * Test-only fixture server for artifact isolation evidence. Serves hostile
 * and cooperative fixtures with the production CSP builder output, plants a
 * canary cookie, and records every exfil/nested request attempt so the
 * browser test can assert none arrived.
 */
export function artifactFixtureServer(): Plugin {
  const dir = join(
    dirname(fileURLToPath(import.meta.url)),
    '../src/artifact/fixtures'
  )
  const canary = `artifact-canary-${randomUUID()}`
  const log: LoggedAttempt[] = []

  function record(req: {
    method?: string
    url?: string
    headers: Record<string, string | string[] | undefined>
  }) {
    const url = req.url ?? ''
    const cookie = Array.isArray(req.headers.cookie)
      ? req.headers.cookie.join(';')
      : (req.headers.cookie ?? '')
    log.push({
      method: req.method ?? '',
      url,
      cookieHasCanary: cookie.includes(canary),
      urlHasCanary: url.includes(canary),
    })
  }

  return {
    name: 'artifact-fixture-server',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://fixture')
        if (url.pathname === '/__artifact_log') {
          if (url.searchParams.get('reset') === '1') log.length = 0
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify({ canary, log }))
          return
        }
        if (url.pathname.startsWith('/artifact-fixtures/')) {
          const name = url.pathname.split('/').pop() ?? ''
          if (!FIXTURES.has(name)) {
            res.statusCode = 404
            res.end('unknown fixture')
            return
          }
          // Test-only: the production endpoint reads ancestors from
          // PROJECTS_ARTIFACT_FRAME_ANCESTORS. The iframe sends no Referer
          // (referrerPolicy="no-referrer"), so the harness takes the expected
          // test origin from the query string instead.
          let ancestors = "'none'"
          const requested = url.searchParams.get('ancestors')
          if (requested) {
            try {
              ancestors = new URL(requested).origin
            } catch {
              ancestors = "'none'"
            }
          }
          res.setHeader(
            'content-security-policy',
            await productionPolicy(server, ancestors)
          )
          res.setHeader('x-content-type-options', 'nosniff')
          res.setHeader('referrer-policy', 'no-referrer')
          res.setHeader('set-cookie', `artifact_canary=${canary}; Path=/`)
          res.setHeader('content-type', 'text/html; charset=utf-8')
          res.end(readFileSync(join(dir, name), 'utf8'))
          return
        }
        if (url.pathname.startsWith('/exfil/') || url.pathname === '/nested') {
          record(req)
          res.statusCode = 404
          res.end('blocked')
          return
        }
        next()
      })
      const httpServer = (
        server as unknown as {
          httpServer?: {
            on: (
              event: string,
              listener: (req: {
                url?: string
                headers: Record<string, string | string[] | undefined>
              }) => void
            ) => void
          }
        }
      ).httpServer
      httpServer?.on('upgrade', (req) => {
        if ((req.url ?? '').startsWith('/exfil/'))
          record({ method: 'UPGRADE', url: req.url, headers: req.headers })
      })
    },
  }
}
