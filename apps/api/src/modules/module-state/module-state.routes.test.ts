import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { providers, setProvidersForTest } from '../../providers/index.js'
import { createModuleStateRouter } from './module-state.routes.js'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  update: vi.fn(),
  access: vi.fn(),
}))
vi.mock('./module-state.service.js', () => ({
  listModuleStates: mocks.list,
  updateModuleState: mocks.update,
  effectiveModules: async (_organizationId: string, modules: string[]) => ({
    data: modules,
    error: null,
  }),
}))

const app = express()
app.use(express.json())
app.use('/v1/organizations/:organizationId', createModuleStateRouter())
const path = '/v1/organizations/org_1/modules'

beforeEach(() => {
  setProvidersForTest({
    identity: {
      ...providers.identity,
      verifySessionToken: async () => ({
        userId: 'usr_member',
        organizationId: 'org_1',
        realm: 'enterprise',
      }),
      resolveSessionAccess: mocks.access,
    },
    entitlements: {
      resolveModules: async (_organizationId, verified) => [
        ...(verified ?? []),
      ],
      resolveTeamEntitlements: async () => null,
    },
  })
  mocks.list.mockResolvedValue({ data: [], error: null })
  mocks.update.mockResolvedValue({
    data: {
      object: 'project-module-state',
      module: 'delivery',
      isEnabled: true,
      optional: true,
      updatedBy: null,
      updatedAt: null,
    },
    error: null,
  })
  mocks.access.mockResolvedValue({
    status: 'ok',
    access: {
      userId: 'usr_member',
      organizationId: 'org_1',
      modules: [],
      permissions: ['settings.view', 'settings.edit'],
    },
  })
})

describe('module state HTTP boundary', () => {
  it('allows an authorized settings caller to re-enable a disabled target module', async () => {
    const response = await request(app)
      .patch(`${path}/delivery`)
      .set('Authorization', 'Bearer session')
      .set('x-actor-user-id', 'usr_spoofed')
      .send({ isEnabled: true })
    expect(response.status).toBe(200)
    expect(mocks.update).toHaveBeenCalledWith(
      'org_1',
      'delivery',
      true,
      'usr_member'
    )
  })
  it('denies settings mutations before touching persistence when permission is missing', async () => {
    mocks.access.mockResolvedValueOnce({
      status: 'ok',
      access: {
        userId: 'usr_member',
        organizationId: 'org_1',
        modules: ['delivery'],
        permissions: ['settings.view'],
      },
    })
    const response = await request(app)
      .patch(`${path}/delivery`)
      .set('Authorization', 'Bearer session')
      .send({ isEnabled: false })
    expect(response.status).toBe(403)
    expect(mocks.update).not.toHaveBeenCalled()
  })
  it('rejects malformed state after authenticating the settings caller', async () => {
    const response = await request(app)
      .patch(`${path}/delivery`)
      .set('x-876-service-token', 'scoped-test-token')
      .send({ isEnabled: 'false', extra: true })
    expect(response.status).toBe(400)
    expect(mocks.update).not.toHaveBeenCalled()
  })
  it('returns the canonical list envelope and leaves unknown paths as 404', async () => {
    const response = await request(app)
      .get(path)
      .set('Authorization', 'Bearer session')
    expect(response.status).toBe(200)
    expect(response.body).toEqual({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        url: path,
        total_count: 0,
      },
      error: null,
    })
    expect((await request(app).get(`${path}/unknown`)).status).toBe(404)
  })
})
