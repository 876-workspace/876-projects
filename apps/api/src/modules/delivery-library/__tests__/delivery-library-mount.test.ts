import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { buildRoutes } from '../../../http/routes.js'

// Contract for the canonical mount in http/routes.ts: every Delivery Library
// path refuses a caller without credentials before it reaches the module gate,
// a service, the library checkout or the database.
describe('Delivery Library mount denies unauthenticated callers', () => {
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
})
