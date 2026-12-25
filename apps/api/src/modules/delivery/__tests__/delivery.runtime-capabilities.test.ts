import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import { errorHandler, notFoundHandler } from '../../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import { setProvidersForTest } from '../../../providers/index.js'

vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'prjten_test_1',
    organizationId: 'org_1',
  })),
}))

import { createDeliveryRouter } from '../delivery.routes.js'

const base = '/v1/organizations/org_1/delivery'

function app() {
  const instance = express()
  instance.use(express.json())
  instance.use('/v1/organizations/:organizationId', createDeliveryRouter())
  instance.use(notFoundHandler)
  instance.use(errorHandler)
  return instance
}

beforeEach(() => {
  vi.clearAllMocks()
  setProvidersForTest()
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      other: fakePrincipal({ scopes: ['projects.unrelated'] }),
    })
  )
})

afterEach(() => {
  setProvidersForTest()
  setServiceAuthenticatorForTests(null)
})

describe('delivery runtime capabilities HTTP contract', () => {
  const path = '/runtime-capabilities'

  it('requires a scoped credential', async () => {
    expect((await request(app()).get(base + path)).status).toBe(401)
    expect(
      (
        await request(app())
          .get(base + path)
          .set('x-876-service-token', 'other')
      ).status
    ).toBe(403)
  })
})
