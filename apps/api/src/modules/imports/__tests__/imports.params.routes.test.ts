import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ retrieve: vi.fn(), rows: vi.fn() }))
vi.mock('../../../http/internal-auth.js', () => ({
  requireInternalKey: (_req: unknown, _res: unknown, next: () => void) => next(),
}))
vi.mock('../../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}))
vi.mock('../imports.service.js', () => ({
  retrieveJob: h.retrieve,
  listJobRows: h.rows,
}))
vi.mock('../github-import-provider.js', () => ({}))
vi.mock('../linear-import-provider.js', () => ({}))

const { errorHandler } = await import('../../../http/error-handler.js')
const { createImportsRouter } = await import('../imports.routes.js')

const app = express()
app.use(express.json())
app.use('/v1/organizations/:organizationId/import-jobs', createImportsRouter())
app.use(errorHandler)

beforeEach(() => vi.clearAllMocks())

describe('import job params with merged organizationId', () => {
  it('retrieves a job using the path organization, not a 400', async () => {
    h.retrieve.mockResolvedValue({ data: { id: 'impj_1' }, error: null })
    const response = await request(app).get('/v1/organizations/org_1/import-jobs/impj_1')
    expect(response.status).toBe(200)
    expect(h.retrieve).toHaveBeenCalledWith('org_1', 'impj_1')
  })

  it('lists rows using the path organization', async () => {
    h.rows.mockResolvedValue({ data: [], error: null })
    const response = await request(app).get('/v1/organizations/org_1/import-jobs/impj_1/rows')
    expect(response.status).toBe(200)
    expect(h.rows).toHaveBeenCalledWith('org_1', 'impj_1')
  })
})
