import express from 'express'
import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { createAgentConfigurationRouter } from './agent-configuration.routes.js'

vi.mock('../../http/internal-auth.js', () => ({
  requireInternalKey: (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (req.header('authorization') !== 'Bearer allowed')
      return res.sendStatus(403)
    res.locals.projectsAuth = { userId: null, role: 'worker' }
    next()
  },
}))

const app = express()
app.use('/v1/organizations/:organizationId', createAgentConfigurationRouter())

describe('agent configuration HTTP boundary', () => {
  it('requires authentication', async () => {
    expect(
      (
        await request(app).get(
          '/v1/organizations/org/agent-configuration?role=worker'
        )
      ).status
    ).toBe(403)
  })

  it('ignores a request for another user and role', async () => {
    const response = await request(app)
      .get('/v1/organizations/org/agent-configuration?role=admin&userId=other')
      .set('authorization', 'Bearer allowed')
    expect(response.status).toBe(200)
    expect(response.body.data).toMatchObject({
      organizationId: 'org',
      userId: null,
      role: 'worker',
      features: { transcriptCapture: false, goals: true },
    })
  })
})
