import express from 'express'
import request from 'supertest'
import { beforeEach, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ artifacts: vi.fn(), archive: vi.fn() }))
vi.mock('./agent-capture.retention-service.js', () => ({
  expireAgentArtifacts: m.artifacts,
}))
vi.mock('../runtime/runtime.event-retention.js', () => ({
  runRuntimePayloadRetention: m.archive,
}))
vi.mock('../../http/internal-auth.js', () => ({
  requireInternalKeyOrCron: (
    req: { header: (key: string) => string | undefined },
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (req.header('authorization') === 'Bearer fixture') next()
    else res.sendStatus(401)
  },
}))
import { createAgentCaptureInternalRouter } from './agent-capture.internal-routes.js'

function get(auth = 'none') {
  const app = express()
  app.use('/internal', createAgentCaptureInternalRouter())
  return request(app)
    .get('/internal/agent-artifact-retention')
    .set('authorization', auth)
}
beforeEach(() => {
  vi.clearAllMocks()
  m.artifacts.mockResolvedValue({ expired: 3 })
  m.archive.mockResolvedValue({ state: 'ran', archived: 12, cutoff: 100 })
})
it('uses the existing protected retention pass and exposes the archival count without event data', async () => {
  expect((await get()).status).toBe(401)
  expect(m.archive).not.toHaveBeenCalled()
  const response = await get('Bearer fixture')
  expect(response.body).toEqual({
    data: {
      expired: 3,
      runtimePayloadArchive: { state: 'ran', archived: 12, cutoff: 100 },
    },
    error: null,
  })
})
it('reports a failed archive pass without losing the artifact maintenance outcome', async () => {
  m.archive.mockRejectedValueOnce(new Error('unexpected fixture'))
  expect((await get('Bearer fixture')).body).toEqual({
    data: { expired: 3, runtimePayloadArchive: { state: 'failed' } },
    error: null,
  })
})
