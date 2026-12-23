import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'

const service = vi.hoisted(() => ({
  createWorkHandoff: vi.fn(),
  listWorkHandoffs: vi.fn(),
  retrieveWorkHandoff: vi.fn(),
  replaceWorkHandoffKey: vi.fn(),
  revokeWorkHandoffKey: vi.fn(),
  closeWorkHandoff: vi.fn(),
}))
vi.mock('../work-handoffs.service.js', () => service)
const modules = vi.hoisted(() => ({ required: [] as string[] }))
vi.mock('../../../http/module-access.js', () => ({
  requireModules:
    (...required: string[]) =>
    (_req: unknown, _res: unknown, next: () => void) => {
      modules.required = required
      next()
    },
}))

import { SERVICE_HEADERS } from './fixture.js'
import { createWorkHandoffsRouter } from '../work-handoffs.routes.js'

const base = '/v1/organizations/org/delivery/work-handoffs'
const handoff = { object: 'projects.work-handoff', id: 'who_1' }

function app(locals: Record<string, unknown> = {}) {
  const server = express()
  server.use(
    express.json(),
    (_req: Request, res: Response, next: NextFunction) => {
      Object.assign(res.locals, locals)
      next()
    }
  )
  server.use('/v1/organizations/:organizationId', createWorkHandoffsRouter())
  server.use(errorHandler)
  return server
}

describe('work handoff routes', () => {
  beforeEach(() => vi.clearAllMocks())

  it('creates with the defaults filled in and answers 201 with the key', async () => {
    service.createWorkHandoff.mockResolvedValueOnce({
      data: { handoff, key: 'pjho_fake' },
      error: null,
    })
    const response = await request(app())
      .post(base)
      .set(SERVICE_HEADERS)
      .send({ briefIds: [' b1 '], harness: 'codex-cloud', model: 'm' })

    expect(response.status).toBe(201)
    expect(modules.required).toEqual(['delivery'])
    expect(response.body).toEqual({
      data: { handoff, key: 'pjho_fake' },
      error: null,
    })
    expect(service.createWorkHandoff).toHaveBeenCalledWith(
      'org',
      {
        briefIds: ['b1'],
        harness: 'codex-cloud',
        model: 'm',
        withKey: true,
        expiresInDays: 7,
      },
      { createdByUserId: null, projectWriteError: expect.any(Function) }
    )
  })

  it('lists open handoffs by default and passes the filters on', async () => {
    service.listWorkHandoffs.mockResolvedValue({
      data: { items: [handoff], hasMore: false },
      error: null,
    })
    const server = app()
    const response = await request(server).get(base).set(SERVICE_HEADERS)
    await request(server)
      .get(`${base}?state=all&projectId=prj_1&limit=5`)
      .set(SERVICE_HEADERS)

    expect(response.body.data).toEqual({
      object: 'list',
      data: [handoff],
      has_more: false,
      total_count: null,
      url: base,
    })
    expect(service.listWorkHandoffs.mock.calls).toEqual([
      ['org', { state: 'open', limit: 50 }, undefined],
      ['org', { state: 'all', projectId: 'prj_1', limit: 5 }, undefined],
    ])
  })

  it('replaces a key for 7 days when the body is empty', async () => {
    service.replaceWorkHandoffKey.mockResolvedValueOnce({
      data: { handoff, key: 'pjho_fake' },
      error: null,
    })
    const response = await request(app())
      .post(`${base}/who_1/key`)
      .set(SERVICE_HEADERS)

    expect(response.status).toBe(200)
    expect(service.replaceWorkHandoffKey).toHaveBeenCalledWith('org', 'who_1', {
      expiresInDays: 7,
    })
  })

  it.each(['?state=paused', '?limit=0', '?limit=101'])(
    'refuses the query %s',
    async (query) => {
      const response = await request(app())
        .get(base + query)
        .set(SERVICE_HEADERS)

      expect(response.status).toBe(400)
      expect(service.listWorkHandoffs).not.toHaveBeenCalled()
    }
  )

  it('refuses every change from a delegated worker', async () => {
    const server = app({ projectsDelegation: { executionId: 'agex_1' } })
    for (const path of [
      '',
      '/who_1/key',
      '/who_1/key/revoke',
      '/who_1/close',
    ]) {
      const response = await request(server)
        .post(base + path)
        .set(SERVICE_HEADERS)
        .send({ briefIds: ['b1'], harness: 'codex-cloud', model: 'm' })
      expect(response.status).toBe(403)
      expect(response.body.error.code).toBe('projects/forbidden')
    }
    for (const operation of Object.values(service))
      expect(operation).not.toHaveBeenCalled()
  })
})
