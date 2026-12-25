import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LayoutTile } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  rows: [] as {
    scopeType: string
    scopeId: string
    value: { tiles: unknown[] }
  }[],
  modules: vi.fn(),
  listModules: vi.fn(),
}))

vi.mock('../../../http/session-auth.js', () => ({
  requireInternalKeyOrSession:
    () => (_req: unknown, _res: unknown, next: () => void) =>
      next(),
  getSessionPrincipal: () => null,
  getSessionUserId: () => null,
}))
vi.mock('../../../http/module-access.js', () => ({
  requestModules: mocks.modules,
}))
vi.mock('../../coordination/coordination.controller.js', () => ({
  viewerFrom: (req: express.Request) => ({
    userId: req.header('x-actor-user-id') ?? null,
    permissions: req.header('x-actor-permissions')?.split(',') ?? null,
  }),
}))
vi.mock('../../custom-modules/index.js', () => ({
  listModules: mocks.listModules,
  hasModuleAccess: (restricted: string[], keys: string[]) =>
    restricted.length === 0 || restricted.some((key) => keys.includes(key)),
}))
vi.mock('../../preferences/index.js', () => ({
  listStored: async () => mocks.rows,
  writeStored: async (input: (typeof mocks.rows)[number]) => {
    const at = mocks.rows.findIndex(
      (row) =>
        row.scopeType === input.scopeType && row.scopeId === input.scopeId
    )
    mocks.rows.splice(at < 0 ? mocks.rows.length : at, at < 0 ? 0 : 1, input)
  },
  removeStored: async (input: { scopeType: string; scopeId: string }) => {
    mocks.rows = mocks.rows.filter(
      (row) =>
        row.scopeType !== input.scopeType || row.scopeId !== input.scopeId
    )
  },
}))

import { createDashboardLayoutsRouter } from '../dashboard-layouts.routes.js'

const app = express()
app.use(express.json())
app.use('/v1/organizations/:organizationId', createDashboardLayoutsRouter())

const PATH = '/v1/organizations/org_1/dashboard-layouts/home'
const tile = (
  insightKey: string,
  extra: Partial<LayoutTile> = {}
): LayoutTile => ({
  id: insightKey,
  insightKey,
  scope: { type: 'user' },
  size: 'compact',
  ...extra,
})
const headline = tile('home-headline', { size: 'wide' })
const myWork = tile('home-my-work')
const agents = tile('home-agents')

const call = (method: 'get' | 'put', permissions: string) =>
  request(app)
    [method](PATH)
    .set('x-actor-user-id', 'user_1')
    .set('x-actor-permissions', permissions)

beforeEach(() => {
  mocks.rows = []
  mocks.modules.mockResolvedValue(['issues', 'delivery', 'custom-data'])
  mocks.listModules.mockResolvedValue({
    data: [{ id: 'mod_1', restrictedToRoleKeys: ['risk.owner'] }],
    error: null,
  })
})

describe('dashboard layout tiles', () => {
  it('refuses to save a tile the person lacks the permission for', async () => {
    const response = await call('put', 'dashboard.view,issues.view').send({
      target: 'personal',
      tiles: [myWork, agents],
    })

    expect(response.status).toBe(403)
    expect(mocks.rows).toEqual([])
  })

  it('refuses a widget of a module closed to the person', async () => {
    const response = await call('put', 'dashboard.view,projects.view').send({
      target: 'personal',
      tiles: [
        tile('module-widget', {
          widget: { moduleId: 'mod_1', kind: 'record-count' },
        }),
      ],
    })

    expect(response.status).toBe(403)
    expect(mocks.rows).toEqual([])
  })

  it('leaves out a saved tile that is no longer allowed and keeps it saved', async () => {
    mocks.rows = [
      {
        scopeType: 'user',
        scopeId: 'user_1',
        value: { tiles: [headline, agents, myWork] },
      },
    ]
    const withoutDelivery = 'dashboard.view,issues.view'

    const read = await call('get', withoutDelivery)
    expect(read.body.data.tiles.map((entry: LayoutTile) => entry.id)).toEqual([
      'home-headline',
      'home-my-work',
    ])

    await call('put', withoutDelivery).send({
      target: 'personal',
      tiles: [myWork, headline],
    })
    expect(
      (mocks.rows[0]!.value.tiles as LayoutTile[]).map((entry) => entry.id)
    ).toEqual(['home-my-work', 'home-agents', 'home-headline'])
  })

  it('lets only settings.edit set the default, which others then follow', async () => {
    const body = { target: 'organization', tiles: [myWork] }
    const refused = await call('put', 'dashboard.view,issues.view').send(body)
    expect(refused.status).toBe(403)

    await call('put', 'dashboard.view,issues.view,settings.edit').send(body)
    const other = await request(app)
      .get(PATH)
      .set('x-actor-user-id', 'user_2')
      .set('x-actor-permissions', 'dashboard.view,issues.view')

    expect(other.body.data.source).toBe('organization')
    expect(other.body.data.tiles).toEqual([myWork])
  })
})
