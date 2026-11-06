import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../providers/core/service-auth/fake.js'

import { errorHandler } from '../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../http/scoped-auth.js'
import { requireCaptureWrite } from './agent-capture.auth.js'

const CAPTURE_TOKEN = 'scoped-capture-token'
const OTHER_TOKEN = 'scoped-other-token'

function buildApp() {
  const app = express()
  app.post('/captures', requireCaptureWrite, (_req, res) => {
    res.status(201).json({ data: { object: 'probe' }, error: null })
  })
  app.use(errorHandler)
  return app
}

beforeEach(() => {
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      [CAPTURE_TOKEN]: fakePrincipal({
        scopes: ['projects.capture.write'],
      }),
      [OTHER_TOKEN]: fakePrincipal({ scopes: ['projects.unrelated'] }),
    })
  )
})

afterEach(() => {
  setServiceAuthenticatorForTests(null)
})

describe('requireCaptureWrite', () => {
  it('passes a token holding projects.capture.write', async () => {
    const response = await request(buildApp())
      .post('/captures')
      .set('x-876-service-token', CAPTURE_TOKEN)

    expect(response.status).toBe(201)
  })

  it('forbids a token without the capture scope', async () => {
    const response = await request(buildApp())
      .post('/captures')
      .set('x-876-service-token', OTHER_TOKEN)

    expect(response.status).toBe(403)
  })

  it('rejects a missing credential as unauthorized', async () => {
    const response = await request(buildApp()).post('/captures')

    expect(response.status).toBe(401)
  })
})
