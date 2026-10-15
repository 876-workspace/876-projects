import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  begin: vi.fn(),
  renew: vi.fn(),
  failure: vi.fn(),
}))
vi.mock('../../../http/scoped-auth.js', () => ({
  authorizeProjectsScope: mocks.authorize,
}))
vi.mock('../harness-session.presence.js', () => ({
  beginPresence: mocks.begin,
  renewPresence: mocks.renew,
  recordPresenceFailure: mocks.failure,
}))
vi.mock('../harness-session.service.js', () => ({}))
vi.mock('../../agent-capture/agent-capture.auth.js', () => ({
  requireCaptureWrite: vi.fn(),
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'prjten_test_1',
    organizationId: 'org_1',
  })),
}))
const { createHarnessSessionRouter } =
  await import('../harness-session.routes.js')

function app() {
  const result = express()
  result.use(express.json())
  result.use('/v1/organizations/:organizationId', createHarnessSessionRouter())
  result.use(errorHandler)
  return result
}
const path =
  '/v1/organizations/org_1/delivery/harness-sessions/session_1/presence'
beforeEach(() => {
  vi.resetAllMocks()
  mocks.authorize.mockResolvedValue({ ok: true })
  mocks.begin.mockResolvedValue({
    data: { token: 'a'.repeat(64) },
    error: null,
  })
  mocks.renew.mockResolvedValue({ data: { observedAt: 1000 }, error: null })
  mocks.failure.mockResolvedValue({ data: { recorded: true }, error: null })
})
describe('harness presence routes', () => {
  it('requires platform authority before minting or renewing a lease', async () => {
    mocks.authorize.mockResolvedValue({ ok: false, reason: 'forbidden' })
    expect(
      (
        await request(app())
          .post(`${path}/start`)
          .send({ executionId: 'execution_1' })
      ).status
    ).toBe(403)
    expect(
      (
        await request(app())
          .post(path)
          .send({ token: 'a'.repeat(64) })
      ).status
    ).toBe(403)
    expect(mocks.begin).not.toHaveBeenCalled()
    expect(mocks.renew).not.toHaveBeenCalled()
    expect(
      (await request(app()).post(`${path}/failure`).send({ code: 'identity' }))
        .status
    ).toBe(403)
    expect(mocks.failure).not.toHaveBeenCalled()
  })
  it('binds validated requests to the organization and session in the route', async () => {
    expect(
      (
        await request(app())
          .post(`${path}/start`)
          .send({ executionId: 'execution_1' })
      ).status
    ).toBe(200)
    expect(mocks.begin).toHaveBeenCalledWith(
      'org_1',
      'session_1',
      'execution_1'
    )
    expect(
      (
        await request(app())
          .post(path)
          .send({ token: 'a'.repeat(64) })
      ).status
    ).toBe(200)
    expect(mocks.renew).toHaveBeenCalledWith(
      'org_1',
      'session_1',
      'a'.repeat(64)
    )
  })
  it('rejects malformed capabilities without renewing presence', async () => {
    expect(
      (await request(app()).post(path).send({ token: 'invalid' })).status
    ).toBe(400)
    expect(mocks.renew).not.toHaveBeenCalled()
  })
  it('records only safe failure codes through the metadata-only endpoint', async () => {
    const result = await request(app())
      .post(`${path}/failure`)
      .send({ code: 'native-observation' })
    expect(result.status).toBe(200)
    expect(result.body.data).toEqual({ recorded: true })
    expect(mocks.failure).toHaveBeenCalledWith(
      'org_1',
      'session_1',
      'native-observation'
    )
    expect(
      (
        await request(app())
          .post(`${path}/failure`)
          .send({ code: 'raw private failure' })
      ).status
    ).toBe(400)
    expect(mocks.failure).toHaveBeenCalledOnce()
    expect(mocks.begin).not.toHaveBeenCalled()
    expect(mocks.renew).not.toHaveBeenCalled()
  })
})
