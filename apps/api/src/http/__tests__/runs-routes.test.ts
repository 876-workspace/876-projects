import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { buildRoutes } from '../routes.js'

describe('Runs API namespace', () => {
  it('applies the same authorization to the new and legacy paths', async () => {
    const app = express()
    app.use(buildRoutes())
    const legacy = await request(app).get(
      '/v1/organizations/org/delivery/runs/run'
    )
    const renamed = await request(app).get(
      '/v1/organizations/org/runs/runs/run'
    )
    expect(legacy.status).toBe(401)
    expect(renamed.status).toBe(legacy.status)
    expect(renamed.body).toEqual(legacy.body)
  })
})
