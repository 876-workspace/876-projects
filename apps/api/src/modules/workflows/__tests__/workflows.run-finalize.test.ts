import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  finalizeRun: vi.fn(),
}))

vi.mock('../../../http/internal-auth.js', () => ({
  requireInternalKey: (_req: unknown, _res: unknown, next: () => void) => next(),
}))

vi.mock('../../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))

vi.mock('../../delivery/delivery.run-finalize.js', () => ({
  finalizeRun: mocks.finalizeRun,
}))

import { errorHandler } from '../../../http/error-handler.js'
import { createWorkflowsRouter } from '../workflows.routes.js'

function createApp() {
  const app = express()
  app.use(express.json())
  app.use('/v1/organizations/:organizationId', createWorkflowsRouter())
  app.use(errorHandler)
  return app
}

describe('POST /v1/organizations/:organizationId/workflows/run.finalize', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.finalizeRun.mockResolvedValue({
      data: {
        runId: 'imprun_1',
        dryRun: true,
        prState: 'open',
        steps: [{ name: 'plan-import', status: 'skipped', detail: 'None.' }],
        clientWork: [],
        remaining: [],
        recovery: null,
        receipt: null,
      },
      error: null,
    })
  })

  it('invokes finalizeRun with organizationId, runId, and validated options including dryRun', async () => {
    const app = createApp()
    const res = await request(app)
      .post('/v1/organizations/org_1/workflows/run.finalize')
      .send({
        runId: 'imprun_1',
        prUrl: 'https://github.com/876/repo/pull/42',
        dryRun: true,
      })

    expect(res.status).toBe(200)
    expect(res.body.data).toMatchObject({
      runId: 'imprun_1',
      dryRun: true,
      prState: 'open',
    })
    expect(mocks.finalizeRun).toHaveBeenCalledWith('org_1', 'imprun_1', {
      prUrl: 'https://github.com/876/repo/pull/42',
      dryRun: true,
    })
  })

  it('rejects requests missing runId', async () => {
    const app = createApp()
    const res = await request(app)
      .post('/v1/organizations/org_1/workflows/run.finalize')
      .send({ dryRun: true })

    expect(res.status).toBe(400)
    expect(mocks.finalizeRun).not.toHaveBeenCalled()
  })
})
