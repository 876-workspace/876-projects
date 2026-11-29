import express from 'express'
import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { buildRoutes } from '../../../http/routes.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import { resolveModuleEntitlements } from '../../../platform/module-entitlements.js'
import { createFakeServiceAuthenticator, fakePrincipal } from '../../../test/fake-service-auth.js'

// Contract for the canonical mount in http/routes.ts: every Delivery Library
// path refuses a caller without credentials before it reaches the module gate,
// a service, the library checkout or the database.
describe('Delivery Library mount', () => {
  const app = express()
  app.use(buildRoutes())

  const api = '/v1/organizations/org_1/x/delivery-library'

  it.each([
    ['get', `${api}/catalog`],
    ['post', `${api}/catalog/seed`],
    ['get', `${api}/offerings`],
    ['post', `${api}/offerings`],
    ['patch', `${api}/offerings/off_1`],
    ['delete', `${api}/offerings/off_1`],
    ['get', `${api}/capabilities`],
    ['post', `${api}/capabilities/cap_1/prices`],
    ['post', `${api}/capabilities/cap_1/starters`],
    ['get', `${api}/selections`],
    ['post', `${api}/selections`],
    ['get', `${api}/selections/sel_1/preview`],
    ['post', `${api}/selections/sel_1/generate`],
    ['get', `${api}/resources`],
    ['post', `${api}/sync`],
    ['post', `${api}/discovery`],
    ['get', `${api}/projects/prj_1/pins`],
  ] as const)(
    '%s %s returns 401 without a service credential',
    async (method, path) => {
      const response = await request(app)[method](path)
      expect(response.status).toBe(401)
    }
  )

  it('rejects insufficient scope and organization-bound credentials', async () => {
    setServiceAuthenticatorForTests(createFakeServiceAuthenticator({
      'read-only': fakePrincipal({ scopes: ['projects.platform.read'] }),
      'org-bound': fakePrincipal({ organizationId: 'org_2', scopes: ['projects.platform.manage'] }),
    }))

    for (const token of ['read-only', 'org-bound']) {
      const response = await request(app).post(`${api}/sync`).set('x-876-service-token', token)
      expect(response.status).toBe(403)
      expect(response.body.error.code).toBe('projects/forbidden')
    }
  })

  it('rejects an authorized service when Delivery Library is disabled', async () => {
    vi.mocked(resolveModuleEntitlements).mockResolvedValueOnce([])
    const response = await request(app).post(`${api}/sync`).set('x-876-service-token', 'scoped-test-token')
    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('projects/forbidden')
  })
})
