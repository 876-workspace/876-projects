import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  deriveExecutionAdmission: vi.fn(),
}))
vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
}))
vi.mock('../delivery.admission.service.js', () => ({
  deriveExecutionAdmission: mocks.deriveExecutionAdmission,
}))
vi.mock('../../../http/internal-auth.js', () => ({
  requireInternalKey: (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
vi.mock('../../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
const { createDeliveryRouter } = await import('../delivery.routes.js')

function app() {
  const app = express()
  app.use(express.json())
  app.use('/v1/organizations/:organizationId', createDeliveryRouter())
  return app
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'ten_1' },
    error: null,
  })
  mocks.deriveExecutionAdmission.mockResolvedValue({
    data: {
      state: 'admitted',
      reasonCode: 'harness-version-uncertified',
      level: 'L1',
      executionId: 'agex_1',
      observedAt: 1_792_123_456,
    },
    error: null,
  })
})

describe('GET /delivery/executions/:executionId/admission', () => {
  it('projects read-time admission for the execution', async () => {
    const response = await request(app()).get(
      '/v1/organizations/org_1/delivery/executions/agex_1/admission'
    )
    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      data: {
        state: 'admitted',
        reasonCode: 'harness-version-uncertified',
        level: 'L1',
        executionId: 'agex_1',
        observedAt: 1_792_123_456,
      },
      error: null,
    })
    expect(mocks.deriveExecutionAdmission).toHaveBeenCalledWith(
      'ten_1',
      'agex_1'
    )
  })

  it('passes derivation failures through as values', async () => {
    mocks.deriveExecutionAdmission.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/execution-not-found',
        message: 'missing',
        httpStatus: 404,
      },
    })
    const response = await request(app()).get(
      '/v1/organizations/org_1/delivery/executions/agex_missing/admission'
    )
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('projects/execution-not-found')
  })
})
