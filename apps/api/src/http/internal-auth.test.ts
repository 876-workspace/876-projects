import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../providers/core/service-auth/fake.js'

import { errorHandler } from './error-handler.js'
import {
  requireInternalKey,
  requireOperatorReadOrInternal,
  requireInternalKeyOrCron,
  workerRoutePattern,
} from './internal-auth.js'
import { setServiceAuthenticatorForTests } from './scoped-auth.js'

const PLATFORM_TOKEN = 'scoped-platform-token'
const PLATFORM_KEY = 'scoped-platform-key'
const OTHER_TOKEN = 'scoped-other-token'
const ORG_TOKEN = 'scoped-org-token'
const READ_TOKEN = 'scoped-operator-read-token'
const ORG_READ_TOKEN = 'scoped-org-read-token'

function buildApp() {
  const app = express()
  app.get('/protected', requireInternalKey, (_req, res) => {
    res.status(200).json({ data: { object: 'probe' }, error: null })
  })
  app.get('/cron', requireInternalKeyOrCron, (_req, res) => {
    res.status(200).json({ data: { object: 'probe' }, error: null })
  })
  app.get('/inspection', requireOperatorReadOrInternal, (_req, res) =>
    res.json({ role: res.locals.projectsAuth.role })
  )
  app.post('/inspection', requireOperatorReadOrInternal, (_req, res) =>
    res.sendStatus(204)
  )
  app.use(errorHandler)
  return app
}

beforeEach(() => {
  vi.clearAllMocks()
  delete process.env.CRON_SECRET
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      [PLATFORM_TOKEN]: fakePrincipal({
        scopes: ['projects.platform.manage'],
      }),
      [PLATFORM_KEY]: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      [OTHER_TOKEN]: fakePrincipal({ scopes: ['projects.unrelated'] }),
      [READ_TOKEN]: fakePrincipal({ scopes: ['projects.platform.read'] }),
      [ORG_READ_TOKEN]: fakePrincipal({
        scopes: ['projects.platform.read'],
        boundary: 'organization',
        organizationId: 'org_a',
      }),
      [ORG_TOKEN]: fakePrincipal({
        scopes: ['projects.platform.manage'],
        boundary: 'organization',
        organizationId: 'org_a',
      }),
    })
  )
})

afterEach(() => {
  setServiceAuthenticatorForTests(null)
  delete process.env.CRON_SECRET
})

describe('requireInternalKey', () => {
  it('accepts platform inspection only on opt-in reads, with no management or cron authority', async () => {
    const app = buildApp()
    const response = await request(app)
      .get('/inspection')
      .set('x-876-service-token', READ_TOKEN)
    expect(response.status).toBe(200)
    expect(response.body).toEqual({ role: 'operator-read' })
    expect(
      (
        await request(app)
          .post('/inspection')
          .set('x-876-service-token', READ_TOKEN)
      ).status
    ).toBe(403)
    expect(
      (
        await request(app)
          .get('/protected')
          .set('x-876-service-token', READ_TOKEN)
      ).status
    ).toBe(403)
    expect(
      (await request(app).get('/cron').set('x-876-service-token', READ_TOKEN))
        .status
    ).toBe(403)
    expect(
      (
        await request(app)
          .get('/inspection')
          .set('x-876-service-token', ORG_READ_TOKEN)
      ).status
    ).toBe(403)
  })
  it('passes a scoped token holding projects.platform.manage', async () => {
    const response = await request(buildApp())
      .get('/protected')
      .set('x-876-service-token', PLATFORM_TOKEN)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ data: { object: 'probe' }, error: null })
  })

  it('passes a raw scoped key holding projects.platform.manage', async () => {
    const response = await request(buildApp())
      .get('/protected')
      .set('x-876-api-key', PLATFORM_KEY)

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ data: { object: 'probe' }, error: null })
  })

  it('rejects a token without the platform scope as forbidden', async () => {
    const response = await request(buildApp())
      .get('/protected')
      .set('x-876-service-token', OTHER_TOKEN)

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('projects/forbidden')
  })

  it('rejects an organization-bound token on the platform tier as forbidden', async () => {
    const response = await request(buildApp())
      .get('/protected')
      .set('x-876-service-token', ORG_TOKEN)

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('projects/forbidden')
  })

  it('rejects an unknown service token as unauthorized', async () => {
    const response = await request(buildApp())
      .get('/protected')
      .set('x-876-service-token', 'not-a-real-token')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('projects/unauthorized')
  })

  it('refuses the legacy shared internal key as unauthorized', async () => {
    const response = await request(buildApp())
      .get('/protected')
      .set('x-internal-key', 'test-internal-key')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('projects/unauthorized')
  })

  it('rejects a request carrying no credential', async () => {
    const response = await request(buildApp()).get('/protected')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('projects/unauthorized')
  })
})

describe('requireInternalKeyOrCron', () => {
  it('still accepts the Vercel cron bearer secret', async () => {
    process.env.CRON_SECRET = 'cron-secret'

    const response = await request(buildApp())
      .get('/cron')
      .set('authorization', 'Bearer cron-secret')

    expect(response.status).toBe(200)
  })

  it('accepts a scoped platform token alongside the cron secret', async () => {
    process.env.CRON_SECRET = 'cron-secret'

    const response = await request(buildApp())
      .get('/cron')
      .set('x-876-service-token', PLATFORM_TOKEN)

    expect(response.status).toBe(200)
  })

  it('rejects a wrong cron secret and no scoped credential', async () => {
    process.env.CRON_SECRET = 'cron-secret'

    const response = await request(buildApp())
      .get('/cron')
      .set('authorization', 'Bearer wrong-secret')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('projects/unauthorized')
  })
})

describe('workerRoutePattern', () => {
  it('authorizes the Runs namespace against the same worker route policy', async () => {
    const app = express()
    const alias = express.Router({ mergeParams: true })
    alias.use((req, _res, next) => {
      req.url = `/delivery${req.url}`
      next()
    })
    alias.get('/delivery/runs/:runId', (req, res) => {
      res.json({ pattern: workerRoutePattern(req) })
    })
    app.use('/v1/organizations/:organizationId/runs', alias)
    const res = await request(app).get(
      '/v1/organizations/org_1/runs/runs/run_1'
    )
    expect(res.body.pattern).toBe('/delivery/runs/:runId')
  })
  async function patternFor(path: string) {
    const app = express()
    const inner = express.Router({ mergeParams: true })
    inner.get('/', (req, res) => {
      res.json({ inner: workerRoutePattern(req) })
    })
    const issues = express.Router({ mergeParams: true })
    issues.use(
      '/:issueRef/comments',
      (req, res, next) => {
        res.locals.mount = workerRoutePattern(req)
        next()
      },
      (req, res, next) => {
        res.setHeader('x-mount', String(res.locals.mount))
        next()
      },
      inner
    )
    issues.get('/:issueRef', (req, res) => {
      res.json({ inner: workerRoutePattern(req) })
    })
    app.use('/v1/organizations/:organizationId/issues', issues)
    return request(app).get(path)
  }

  it('rebuilds the pattern at a router-level mount without req.route', async () => {
    const res = await patternFor(
      '/v1/organizations/org_1/issues/PROJ-27/comments'
    )
    expect(res.headers['x-mount']).toBe('/issues/:issueRef/comments')
    expect(res.body.inner).toBe('/issues/:issueRef/comments')
  })

  it('keeps the declared pattern on a matched route', async () => {
    const res = await patternFor('/v1/organizations/org_1/issues/PROJ-27')
    expect(res.body.inner).toBe('/issues/:issueRef')
  })
})
