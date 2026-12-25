import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  list: vi.fn(),
  map: vi.fn(),
  report: vi.fn(),
}))
vi.mock('../../../http/internal-auth.js', () => ({
  requireInternalKey: (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
vi.mock('../../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
vi.mock('../linear-people.js', () => ({
  listLinearPeople: h.list,
  setLinearPersonMapping: h.map,
}))
vi.mock('../linear-report.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../linear-report.js')>()),
  retrieveLinearReport: h.report,
}))
vi.mock('../imports.service.js', () => ({}))
vi.mock('../github-import-provider.js', () => ({}))
vi.mock('../linear-import-provider.js', () => ({}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    tenant: {
      findUnique: vi.fn(async () => ({
        id: 'ten_1',
        organizationId: 'org_1',
        exportPolicy: 'existing-access',
      })),
    },
  },
}))

const { errorHandler } = await import('../../../http/error-handler.js')
const { createImportsRouter } = await import('../imports.routes.js')
const { ReportBuilder } = await import('../linear-report.js')

const app = express()
app.use(express.json())
app.use('/v1/organizations/:organizationId/import-jobs', createImportsRouter())
app.use(errorHandler)
const base = '/v1/organizations/org_1/import-jobs/impj_1/linear'

beforeEach(() => vi.clearAllMocks())

describe('Linear import routes', () => {
  it('lists people', async () => {
    h.list.mockResolvedValue({ data: [{ linearId: 'u1' }], error: null })
    const response = await request(app).get(`${base}/people`)
    expect(response.status).toBe(200)
    expect(response.body.data).toEqual([{ linearId: 'u1' }])
    expect(h.list).toHaveBeenCalledWith('org_1', 'impj_1')
  })

  it('maps a person, accepts null, and rejects a malformed body', async () => {
    h.map.mockResolvedValue({ data: [], error: null })
    expect(
      (await request(app).put(`${base}/people/u1`).send({ userId: 'user_1' }))
        .status
    ).toBe(200)
    expect(h.map).toHaveBeenCalledWith('org_1', 'impj_1', 'u1', 'user_1')
    expect(
      (await request(app).put(`${base}/people/u1`).send({ userId: null }))
        .status
    ).toBe(200)
    expect(h.map).toHaveBeenLastCalledWith('org_1', 'impj_1', 'u1', null)
    const bad = await request(app)
      .put(`${base}/people/u1`)
      .send({ userId: 3, extra: true })
    expect(bad.status).toBeGreaterThanOrEqual(400)
    expect(h.map).toHaveBeenCalledTimes(2)
  })

  it('maps a service error to its status', async () => {
    h.map.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/import-job-not-ready',
        message: 'No.',
        httpStatus: 409,
      },
    })
    expect(
      (await request(app).put(`${base}/people/u1`).send({ userId: 'x' })).status
    ).toBe(409)
  })

  it('serves the report as JSON and as a CSV download', async () => {
    const builder = new ReportBuilder()
    builder.record('issues', 'ENG-1', 'failed', 'No Team.')
    h.report.mockResolvedValue({ data: builder.build(5), error: null })
    const json = await request(app).get(`${base}/report`)
    expect(json.body.data.entities.issues.failed).toBe(1)
    const csv = await request(app).get(`${base}/report?format=csv`)
    expect(csv.headers['content-type']).toContain('text/csv')
    expect(csv.headers['content-disposition']).toContain(
      'linear-import-impj_1.csv'
    )
    expect(csv.text).toContain('issues,item,ENG-1,failed,No Team.')
  })

  it('returns the error instead of a CSV before any commit', async () => {
    h.report.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/import-job-not-ready',
        message: 'No.',
        httpStatus: 409,
      },
    })
    const response = await request(app).get(`${base}/report?format=csv`)
    expect(response.status).toBe(409)
    expect(response.headers['content-type']).toContain('json')
  })
})
