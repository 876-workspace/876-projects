import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_KEEP_ALIVE_SETTINGS } from '@876/projects/contracts'
import { errorHandler } from '../../http/error-handler.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import {
  retrieveAccount,
  updateAccountKeepAlive,
} from './delivery.accounts-controller.js'

const store = vi.hoisted(() => ({
  account: null as null | Record<string, unknown>,
  machines: [] as Array<{ id: string; inventories: unknown }>,
}))

vi.mock('./delivery.service.js', () => ({
  resolveEnabledTenant: async () => ({ data: { id: 't1' }, error: null }),
}))
vi.mock('../../db/index.js', () => ({
  prisma: {
    account: {
      findUnique: async () => store.account,
      update: async ({ data }: { data: Record<string, unknown> }) => {
        store.account = { ...store.account, ...data }
        return store.account
      },
    },
    machine: { findMany: async () => store.machines },
  },
}))

const accountPath = '/v1/organizations/org/delivery/accounts/ref'
function app() {
  return express()
    .use(express.json())
    .use((_req, res, next) => {
      res.locals.projectsAuth = { role: 'service' }
      next()
    })
    .get(
      '/v1/organizations/:organizationId/delivery/accounts/:accountRef',
      retrieveAccount
    )
    .put(
      '/v1/organizations/:organizationId/delivery/accounts/:accountRef/keep-alive',
      updateAccountKeepAlive
    )
    .use(errorHandler)
}

const setting = {
  enabled: true,
  policy: 'schedule' as const,
  model: 'example-model',
  effort: null,
  schedule: ['06:00'],
}

describe('account keep-alive setting', () => {
  beforeEach(() => {
    store.machines = []
    store.account = {
      id: 'a1',
      tenantId: 't1',
      accountRef: 'ref',
      ownerUserId: 'u1',
      visibility: 'organization',
      providerKey: 'anthropic',
      label: 'Claude',
      kind: 'subscription',
      status: 'active',
      keepAlive: null,
      renewsAt: null,
      createdAt: 1n,
      updatedAt: 1n,
      instances: [{ machineId: 'machine-1', harnessKey: 'codex' }],
    }
  })

  it('reads as off with no model, then returns what was saved', async () => {
    const api = request(app())
    const before = await api.get(accountPath).expect(200)
    expect(before.body.data.keepAlive).toEqual(DEFAULT_KEEP_ALIVE_SETTINGS)
    const saved = await api
      .put(`${accountPath}/keep-alive`)
      .set('x-actor-user-id', 'u1')
      .send(setting)
      .expect(200)
    expect(saved.body.data).toEqual({
      keepAlive: setting,
      offeredModelsRecorded: false,
    })
    const after = await api.get(accountPath).expect(200)
    expect(after.body.data.keepAlive).toEqual(setting)
  })

  it('refuses an unoffered model and accepts a model the daemon reported', async () => {
    store.machines = [
      {
        id: 'machine-1',
        inventories: {
          refreshedAt: nowUnixSeconds(),
          tools: [],
          credentials: [],
          checkouts: [],
          accountModels: [
            {
              accountRef: 'ref',
              harnessKey: 'codex',
              models: ['offered-model'],
            },
            {
              accountRef: 'another-ref',
              harnessKey: 'codex',
              models: [setting.model],
            },
          ],
        },
      },
    ]
    const api = request(app())
    const refused = await api
      .put(`${accountPath}/keep-alive`)
      .set('x-actor-user-id', 'u1')
      .send(setting)
      .expect(400)
    expect(refused.body.error).toMatchObject({
      param: 'model',
      message: expect.stringContaining('offered-model'),
      details: { offeredModels: ['offered-model'] },
    })
    expect(store.account?.keepAlive).toBeNull()
    const offeredSetting = { ...setting, model: 'offered-model' }
    const saved = await api
      .put(`${accountPath}/keep-alive`)
      .set('x-actor-user-id', 'u1')
      .send(offeredSetting)
      .expect(200)
    expect(saved.body.data).toEqual({
      keepAlive: offeredSetting,
      offeredModelsRecorded: true,
    })
  })

  it('refuses another user, and hides a private account from them', async () => {
    const service = await import('./delivery.accounts-service.js')
    const other = await service.updateAccountKeepAlive(
      'org',
      'ref',
      setting,
      'u2'
    )
    expect(other.error?.code).toBe('projects/forbidden')
    store.account = { ...store.account, visibility: 'private' }
    const hidden = await service.updateAccountKeepAlive(
      'org',
      'ref',
      setting,
      'u2'
    )
    expect(hidden.error?.code).toBe('projects/account-not-found')
    expect(store.account.keepAlive).toBeNull()
  })
})
