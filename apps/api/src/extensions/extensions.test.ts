import express, { Router } from 'express'
import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { apiExtensions } from './manifest.js'
import { mountApiExtensions } from './mount.js'
import type { ApiExtensions, ExtensionRouterHelpers } from './types.js'

const helpers: ExtensionRouterHelpers = {
  requireInternalKey: (req, res, next) => {
    if (req.header('x-test-key') === 'ok') next()
    else
      res.status(401).json({ data: null, error: { code: 'unauthenticated' } })
  },
  authorizeProjectsScope: vi.fn(),
  requireModules: vi.fn(),
  createRouter: () => Router({ mergeParams: true }),
  portalHost: {} as ExtensionRouterHelpers['portalHost'],
}

const hello = (module: string) => ({
  module,
  create: ({ createRouter }: ExtensionRouterHelpers) => {
    const router = createRouter()
    router.get('/hello', (req, res) =>
      res.json({
        module,
        organizationId: (req.params as { organizationId?: string })
          .organizationId,
      })
    )
    return router
  },
})

const build = (extensions: ApiExtensions) => {
  const app = express()
  const router = Router()
  mountApiExtensions(router, extensions, helpers)
  app.use(router)
  return { app, router }
}
const none: ApiExtensions = {
  apiRouters: [],
  publicRouters: [],
  guidanceSources: [],
  jobs: [],
  preferenceDefinitions: [],
}

describe('Community API extension manifest', () => {
  it('is empty in every slot', () => {
    expect(apiExtensions).toEqual(none)
  })
  it('mounts nothing, so no extra route is reachable', async () => {
    const { app, router } = build(apiExtensions)
    expect(router.stack).toHaveLength(0)
    const res = await request(app)
      .get('/v1/organizations/org_1/x/anything/hello')
      .set('x-test-key', 'ok')
    expect(res.status).toBe(404)
  })
})

describe('mountApiExtensions', () => {
  it('mounts routers under the organization prefix behind authentication', async () => {
    const { app } = build({ ...none, apiRouters: [hello('fixture')] })
    const path = '/v1/organizations/org_1/x/fixture/hello'
    expect((await request(app).get(path)).status).toBe(401)
    const ok = await request(app).get(path).set('x-test-key', 'ok')
    expect(ok.status).toBe(200)
    expect(ok.body).toEqual({ module: 'fixture', organizationId: 'org_1' })
  })
  it('does not expose a router outside its own module prefix', async () => {
    const { app } = build({ ...none, apiRouters: [hello('fixture')] })
    for (const path of [
      '/v1/organizations/org_1/hello',
      '/v1/organizations/org_1/x/other/hello',
      '/portal/organizations/org_1/x/fixture/hello',
    ])
      expect(
        (await request(app).get(path).set('x-test-key', 'ok')).status
      ).toBe(404)
  })
  it('mounts public routers on the portal prefix without the internal key', async () => {
    const { app } = build({ ...none, publicRouters: [hello('portal-fixture')] })
    const res = await request(app).get(
      '/portal/organizations/org_1/x/portal-fixture/hello'
    )
    expect(res.status).toBe(200)
    expect(
      (await request(app).get('/v1/organizations/org_1/x/portal-fixture/hello'))
        .status
    ).toBe(404)
  })
  it('rejects malformed and duplicate module keys', () => {
    for (const key of ['Bad', '../x', 'a', 'has/slash'])
      expect(() => build({ ...none, apiRouters: [hello(key)] })).toThrow(
        /must match/
      )
    expect(() =>
      build({ ...none, apiRouters: [hello('dup'), hello('dup')] })
    ).toThrow(/duplicated/)
  })
  it('runs a job through the authenticated internal route', async () => {
    const run = vi.fn().mockResolvedValue(undefined)
    const { app } = build({ ...none, jobs: [{ id: 'nightly-sync', run }] })
    expect(
      (await request(app).post('/internal/extension-jobs/nightly-sync')).status
    ).toBe(401)
    const ok = await request(app)
      .post('/internal/extension-jobs/nightly-sync')
      .set('x-test-key', 'ok')
    expect(ok.status).toBe(200)
    expect(ok.body.data).toEqual({ id: 'nightly-sync', status: 'completed' })
    expect(run).toHaveBeenCalledOnce()
    const missing = await request(app)
      .post('/internal/extension-jobs/unknown-job')
      .set('x-test-key', 'ok')
    expect(missing.status).toBe(404)
  })
  it('registers no job route when there are no jobs', async () => {
    const { app } = build(none)
    expect(
      (
        await request(app)
          .post('/internal/extension-jobs/nightly-sync')
          .set('x-test-key', 'ok')
      ).status
    ).toBe(404)
  })
})

describe('portal host port', () => {
  it('passes helpers.portalHost to the default-mounted routers', async () => {
    const { createPortalHost } = await import('./portal-host.js')
    const host = createPortalHost()
    expect(Object.keys(host).sort()).toEqual([
      'attachments',
      'automation',
      'collaboration',
      'comments',
      'discussions',
      'goalDetails',
      'issues',
      'workStructure',
    ])
    const seen = vi.fn()
    const { app } = build({
      apiRouters: [],
      publicRouters: [
        {
          module: 'portal-probe',
          create: (h) => {
            seen(h.portalHost)
            return h.createRouter()
          },
        },
      ],
      guidanceSources: [],
      jobs: [],
      preferenceDefinitions: [],
    })
    expect(app).toBeDefined()
    expect(seen).toHaveBeenCalledWith(helpers.portalHost)
  })
})
