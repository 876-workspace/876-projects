import compression from 'compression'
import cors from 'cors'
import express, { type Express } from 'express'
import helmet from 'helmet'
import { createAuthRouter } from './modules/host-services/auth.routes.js'
import { createIdentitySessionRouter } from './modules/auth/session.routes.js'

import { errorHandler, notFoundHandler } from './http/error-handler.js'
import { clientCompatibility } from './http/middleware/client-compatibility.js'
import { requestContext } from './http/middleware/request-context.js'
import { buildRoutes } from './http/routes.js'
import {
  MIN_CLIENT_VERSION,
  parseClientVersion,
} from '@876/projects/client-compat'
import type { TeamEntitlementResolver } from '@876/projects/providers'
import { createLocalStorageRouter } from './modules/local-access/index.js'
import { trustedProxyHops } from './configuration/http.js'
import { createReadinessRouter } from './modules/health/index.js'

export function createApp(
  options: { teamEntitlements?: TeamEntitlementResolver } = {}
): Express {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', trustedProxyHops())
  app.use(helmet())
  app.use(cors({ origin: false }))
  app.use('/auth', createAuthRouter())
  app.use('/identity', createIdentitySessionRouter())
  app.use(createLocalStorageRouter())
  const defaultJson = express.json({ limit: '1mb' })
  const importJson = express.json({ limit: '6mb' })
  const docsJson = express.json({ limit: '4mb' })
  const githubRaw = express.raw({ type: 'application/json', limit: '4mb' })
  const otlpRaw = express.raw({
    type: ['application/x-protobuf', 'application/json'],
    limit: '4mb',
  })
  // Takes any type here, so that the route can answer a wrong one in a sentence.
  const reportText = express.text({ type: () => true, limit: '256kb' })
  app.use((req, res, next) => {
    if (
      req.method === 'POST' &&
      /^\/handoff\/items\/[^/]+\/finish\/?$/i.test(req.path)
    )
      return reportText(req, res, next)
    if (req.method === 'POST' && req.path === '/webhooks/github')
      return githubRaw(req, res, next)
    if (req.method === 'POST' && /\/runtime\/otlp$/.test(req.path ?? ''))
      return otlpRaw(req, res, next)
    if (req.method === 'POST' && /\/import-jobs$/.test(req.path ?? ''))
      return importJson(req, res, next)
    if (
      req.method === 'POST' &&
      /\/(?:docs\/references\/collect|software-entities\/reconcile|delivery\/runs\/[^/]+\/complete|delivery\/projects\/[^/]+\/plan-imports|delivery\/machines\/[^/]+\/session-states)$/.test(
        req.path
      )
    )
      return docsJson(req, res, next)
    return defaultJson(req, res, next)
  })
  app.use(express.urlencoded({ extended: true, limit: '1mb' }))
  app.use(compression({ threshold: 1024 }))
  app.use(requestContext)
  app.use(clientCompatibility())
  app.get('/health', (_req, res) =>
    res.json({
      data: {
        status: 'ok',
        service: 'projects-api',
        commit:
          process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.GITHUB_SHA ?? null,
        minClientVersion:
          parseClientVersion(process.env.PROJECTS_MIN_CLIENT_VERSION) ??
          MIN_CLIENT_VERSION,
      },
    })
  )
  app.use(createReadinessRouter())
  app.use(buildRoutes(options))
  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
