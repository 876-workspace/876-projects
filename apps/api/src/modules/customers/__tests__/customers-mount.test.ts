import express from 'express'
import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { buildRoutes } from '../../../http/routes.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import { resolveModuleEntitlements } from '../../../platform/module-entitlements.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'

// Contract for the canonical mounts in http/routes.ts: every Customers and
// contact-portal path refuses a caller without credentials before it reaches
// a service, module gate or database.
describe('Customers mounts', () => {
  const app = express()
  app.use(buildRoutes())

  const api = '/v1/organizations/org_1/x/customers'
  const portal = '/portal/organizations/org_1/x/customers'

  it.each([
    ['get', `${api}/customers`],
    ['post', `${api}/bootstrap`],
    ['get', `${api}/engagements`],
    ['get', `${api}/requests`],
    ['get', `${api}/engagements/eng_1/baselines`],
    ['get', `${api}/change-orders`],
    ['get', `${api}/approvals`],
    ['get', `${api}/agreements`],
    ['get', `${api}/engagements/eng_1/deliverables`],
    ['get', `${api}/document-register?subjectType=engagement&subjectId=eng_1`],
    ['get', `${api}/engagements/eng_1/handover`],
    ['get', `${api}/renewals`],
    ['get', `${api}/engagements/eng_1/changelog`],
    ['get', `${api}/contact-access`],
    ['get', `${api}/requests/req_1/triage-context`],
  ] as const)(
    '%s %s returns 401 without a service credential',
    async (method, path) => {
      const response = await request(app)[method](path)
      expect(response.status).toBe(401)
    }
  )

  it.each([
    ['get', `${api}/customers`],
    ['post', `${api}/engagements`],
    ['get', `${portal}/me`],
    ['post', `${portal}/session/verify`],
  ] as const)(
    '%s %s denies credentials with the wrong scope or organization boundary',
    async (method, path) => {
      setServiceAuthenticatorForTests(
        createFakeServiceAuthenticator({
          'wrong-scope': fakePrincipal({ scopes: ['projects.platform.read'] }),
          'wrong-organization': fakePrincipal({
            organizationId: 'org_2',
            scopes: ['projects.platform.manage'],
          }),
        })
      )
      for (const token of ['wrong-scope', 'wrong-organization']) {
        const response = await request(app)
          [method](path)
          .set('x-876-service-token', token)
        expect(response.status).toBe(403)
        expect(response.body).toMatchObject({
          data: null,
          error: { code: 'projects/forbidden' },
        })
      }
    }
  )

  it.each([
    ['get', `${api}/customers`],
    ['get', `${portal}/me`],
  ] as const)(
    '%s %s denies callers when the organization lacks Customers',
    async (method, path) => {
      vi.mocked(resolveModuleEntitlements).mockResolvedValueOnce([])
      const response = await request(app)
        [method](path)
        .set('x-876-service-token', 'scoped-test-token')
      expect(response.status).toBe(403)
      expect(response.body).toMatchObject({
        data: null,
        error: { code: 'projects/forbidden' },
      })
    }
  )

  it.each([
    ['post', `${portal}/session/verify`],
    ['get', `${portal}/me`],
    ['get', `${portal}/engagements/eng_1`],
    ['post', `${portal}/engagements/eng_1/requests`],
    ['post', `${portal}/approvals/apr_1/decide`],
  ] as const)(
    '%s %s returns 401 without a service credential',
    async (method, path) => {
      const response = await request(app)[method](path)
      expect(response.status).toBe(401)
    }
  )
})
