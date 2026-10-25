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
  requireInternalKeyOrCron,
} from './internal-auth.js'
import { setServiceAuthenticatorForTests } from './scoped-auth.js'

const PLATFORM_TOKEN = 'scoped-platform-token'
const PLATFORM_KEY = 'scoped-platform-key'
const OTHER_TOKEN = 'scoped-other-token'
const ORG_TOKEN = 'scoped-org-token'

function buildApp() {
  const app = express()
  app.get('/protected', requireInternalKey, (_req, res) => {
    res.status(200).json({ data: { object: 'probe' }, error: null })
  })
  app.get('/cron', requireInternalKeyOrCron, (_req, res) => {
    res.status(200).json({ data: { object: 'probe' }, error: null })
  })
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
