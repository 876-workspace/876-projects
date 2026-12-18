import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { requireInternalKey } from '../internal-auth.js'
import { requestModules, requireModules } from '../module-access.js'
import { errorHandler } from '../error-handler.js'
import { resolveModuleEntitlements } from '../../platform/module-entitlements.js'
import * as states from '../../modules/module-state/module-state.repository.js'

vi.mock('../../modules/tenants/tenants.service.js', () => ({
  resolveTenant: async () => ({ id: 'tenant_1' }),
}))
const commercial = vi.mocked(resolveModuleEntitlements)
const overrides = vi.mocked(states.list)

const app = express()
app.get(
  '/v1/organizations/:organizationId/protected',
  requireInternalKey,
  requireModules('cycles'),
  async (req, res) => {
    await requestModules(req)
    res.json({ allowed: true })
  }
)
app.use(errorHandler)
const path = '/v1/organizations/org_1/protected'
const token = 'scoped-test-token'

beforeEach(() => {
  commercial.mockResolvedValue(['cycles'])
  overrides.mockResolvedValue([])
})

describe('module-aware service HTTP access', () => {
  it('resolves commercial and organization capability once per authenticated request', async () => {
    expect(
      (await request(app).get(path).set('x-876-service-token', token)).status
    ).toBe(200)
    expect(commercial).toHaveBeenCalledOnce()
    expect(commercial).toHaveBeenCalledWith('org_1')
    expect(overrides).toHaveBeenCalledOnce()
    expect(overrides).toHaveBeenCalledWith('tenant_1')
  })
  it('cannot manufacture entitlement from caller-attested headers or enabled defaults', async () => {
    commercial.mockResolvedValue([])
    const result = await request(app)
      .get(path)
      .set('x-876-service-token', token)
      .set('x-actor-modules', 'cycles')
    expect(result.status).toBe(403)
    expect(result.body.error.code).toBe('projects/forbidden')
    expect(overrides).not.toHaveBeenCalled()
  })
  it('subtracts an organization disable from an otherwise entitled service caller', async () => {
    overrides.mockResolvedValue([
      {
        id: 'omod_1',
        tenantId: 'tenant_1',
        module: 'cycles',
        isEnabled: false,
        updatedBy: null,
        createdAt: 1n,
        updatedAt: 1n,
      },
    ])
    const result = await request(app)
      .get(path)
      .set('x-876-service-token', token)
    expect(result.status).toBe(403)
  })
  it('reports an entitlement outage as unavailable rather than allowing or denying access', async () => {
    commercial.mockResolvedValue(null)
    const result = await request(app)
      .get(path)
      .set('x-876-service-token', token)
    expect(result.status).toBe(503)
    expect(result.body.error.code).toBe('projects/identity-unavailable')
  })
  it('authenticates before external grant resolution and preserves unknown-path 404', async () => {
    expect(
      (await request(app).get(path).set('x-876-service-token', 'wrong')).status
    ).toBe(401)
    expect((await request(app).get(`${path}/unknown`)).status).toBe(404)
    expect(commercial).not.toHaveBeenCalled()
  })
})
