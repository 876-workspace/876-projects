import express from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'

const service = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  retrieve: vi.fn(),
  update: vi.fn(),
  linksUpdate: vi.fn(),
  createWork: vi.fn(),
  exportPlan: vi.fn(),
}))
vi.mock('../wiki.plans.service.js', () => service)
const lineage = vi.hoisted(() => ({ supersede: vi.fn(), lineage: vi.fn() }))
vi.mock('../wiki.lineage.service.js', () => lineage)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'prjten_test_1',
    organizationId: 'org_1',
  })),
}))
const { createPlansRouter } = await import('../wiki.plans.routes.js')
const base = '/v1/organizations/org_1/projects/prj_1/plans'
async function request(
  method: string,
  suffix = '',
  body?: unknown,
  token = 'scoped-test-token'
) {
  const app = express()
  app.use(express.json())
  app.use(
    '/v1/organizations/:organizationId/projects/:projectId/plans',
    createPlansRouter()
  )
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port')
  try {
    const response = await fetch(
      `http://127.0.0.1:${address.port}${base}${suffix}`,
      {
        method,
        headers: {
          'content-type': 'application/json',
          'x-876-service-token': token,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }
    )
    return {
      status: response.status,
      body: response.headers.get('content-type')?.includes('application/json')
        ? await response.json()
        : await response.text(),
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}
beforeEach(() => {
  vi.clearAllMocks()
  service.list.mockResolvedValue({
    data: {
      items: [
        {
          object: 'projects.plan',
          id: 'wpg_1',
          title: 'Intent',
          webUrl: 'https://876-projects.vercel.app/projects/prj_1/plans/wpg_1',
        },
      ],
      hasMore: false,
      totalCount: null,
    },
    error: null,
  })
})
describe('Plan API', () => {
  it('requires authorization on supersession before calling the service', async () => {
    const response = await request(
      'POST',
      '/wpg_2/supersede',
      { predecessorIds: ['wpg_1'], targetType: 'issue', targetId: 'iss_1' },
      ''
    )
    expect(response.status).toBe(401)
    expect(lineage.supersede).not.toHaveBeenCalled()
  })
  it('routes supersession to the scoped service without execution side effects', async () => {
    const input = {
      predecessorIds: ['wpg_1'],
      targetType: 'issue',
      targetId: 'iss_1',
      authorUserId: 'human',
    }
    lineage.supersede.mockResolvedValue({
      data: { object: 'projects.plan-lineage', id: 'lineage' },
      error: null,
    })
    const response = await request('POST', '/wpg_2/supersede', input)
    expect(response.status).toBe(201)
    expect(lineage.supersede).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'wpg_2',
      input
    )
    expect(service.createWork).not.toHaveBeenCalled()
  })
  it('guards reads and writes with service credentials', async () => {
    expect((await request('GET', '', undefined, 'wrong')).status).toBe(401)
    expect(
      (await request('POST', '', { title: 'Intent', body: 'Design' }, 'wrong'))
        .status
    ).toBe(401)
    expect(service.list).not.toHaveBeenCalled()
    expect(service.create).not.toHaveBeenCalled()
  })
  it('parses bounded filters and forwards tenant scope', async () => {
    const response = await request(
      'GET',
      '?limit=2&status=draft&starting_after=wpg_0'
    )
    expect(response.status).toBe(200)
    expect(service.list).toHaveBeenCalledWith('org_1', 'prj_1', {
      limit: 2,
      status: 'draft',
      starting_after: 'wpg_0',
    })
    expect(response.body.data).toMatchObject({
      object: 'list',
      has_more: false,
      data: [{ webUrl: expect.stringContaining('/plans/wpg_1') }],
    })
    expect(response.body.data.data[0]).not.toHaveProperty('body')
  })
  it('rejects oversized list requests before querying', async () => {
    expect((await request('GET', '?limit=101')).status).toBe(400)
    expect(service.list).not.toHaveBeenCalled()
  })
  it('rejects duplicate links before persistence', async () => {
    const link = {
      targetType: 'milestone',
      targetId: 'ms_1',
      relation: 'plans',
    }
    expect(
      (await request('PUT', '/wpg_1/links', { associations: [link, link] }))
        .status
    ).toBe(400)
    expect(service.linksUpdate).not.toHaveBeenCalled()
  })
  it('keeps unmatched paths as 404', async () => {
    const response = await request('GET', '/wpg_1/unknown', undefined, 'wrong')
    expect(response.status).toBe(404)
  })
  it('exports plans through the export service', async () => {
    service.exportPlan.mockResolvedValue({
      data: {
        object: 'projects.plan-export',
        format: 'markdown',
        contentType: 'text/markdown; charset=utf-8',
        sourceFormat: 'markdown',
        converterVersion: 'markdown/1',
        title: 'Intent',
        body: '# Intent',
        webUrl: 'https://example.test/plans/wpg_1',
        revisionId: 'wrv_1',
        exportedAt: 1700000000,
      },
      error: null,
    })
    const response = await request('GET', '/wpg_1/export')
    expect(response.status).toBe(200)
    expect(service.exportPlan).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'wpg_1',
      {}
    )
    expect(response.body.data).toMatchObject({
      object: 'projects.plan-export',
      format: 'markdown',
    })
  })
  it('passes export format and exact revision through', async () => {
    service.exportPlan.mockResolvedValue({ data: { id: 'x' }, error: null })
    const response = await request(
      'GET',
      '/wpg_1/export?format=self-contained-html&revisionId=wrv_3'
    )
    expect(response.status).toBe(200)
    expect(service.exportPlan).toHaveBeenCalledWith('org_1', 'prj_1', 'wpg_1', {
      format: 'self-contained-html',
      revisionId: 'wrv_3',
    })
  })
  it('rejects unknown export formats before the service', async () => {
    const response = await request('GET', '/wpg_1/export?format=pdf')
    expect(response.status).toBe(400)
    expect(service.exportPlan).not.toHaveBeenCalled()
  })
})
