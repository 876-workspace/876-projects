import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { buildRoutes } from '../../../http/routes.js'

// Contract for the canonical mounts in http/routes.ts: every Customers and
// contact-portal path refuses a caller without credentials before it reaches
// a service, module gate or database.
describe('Customers mounts deny unauthenticated callers', () => {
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
