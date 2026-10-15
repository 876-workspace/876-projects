import express from 'express'
import { beforeEach, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../http/error-handler.js'
const mocks = vi.hoisted(() => ({
  overview: vi.fn(),
  usage: vi.fn(),
  orchestration: vi.fn(),
  retries: vi.fn(),
  milestones: vi.fn(),
}))
vi.mock('../reports.service.js', () => ({
  getAiOverview: mocks.overview,
  getAiUsage: mocks.usage,
  getAiOrchestration: mocks.orchestration,
  getAiRetries: mocks.retries,
  getAiResults: mocks.milestones,
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'prjten_test_1',
    organizationId: 'org_1',
  })),
}))
const { createReportsRouter } = await import('../reports.routes.js')
async function request(path: string, token = 'scoped-test-token') {
  const app = express()
  app.use('/v1/organizations/:organizationId', createReportsRouter())
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No test port')
  try {
    const response = await fetch(
      `http://127.0.0.1:${address.port}/v1/organizations/org/reports/ai-delivery/${path}`,
      { headers: { 'x-876-service-token': token } }
    )
    return {
      status: response.status,
      type: response.headers.get('content-type'),
      text: await response.text(),
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}
beforeEach(() => {
  vi.resetAllMocks()
  mocks.milestones.mockResolvedValue({
    data: { executions: [], reports: [] },
    error: null,
  })
  mocks.overview.mockResolvedValue({
    data: {
      object: 'projects.ai-delivery-overview',
      totals: { executions: 3 },
    },
    error: null,
  })
  mocks.usage.mockResolvedValue({
    data: {
      rows: [
        {
          key: '=formula',
          label: '=HYPERLINK("bad")',
          executions: 3,
          orchestrator: 1,
          implementer: 1,
          reviewer: 1,
          researcher: 0,
          verifier: 0,
          completed: 2,
          failed: 1,
          finalReports: 1,
          averageDurationMs: 1000,
          distinctRuns: 1,
          distinctIssues: 1,
        },
      ],
    },
    error: null,
  })
  mocks.orchestration.mockResolvedValue({
    data: { totals: { executions: 1 }, models: [], harnesses: [] },
    error: null,
  })
  mocks.retries.mockResolvedValue({ data: { rows: [] }, error: null })
})
it('forwards typed tenant/period/project/dimension to service', async () => {
  expect(
    (await request('usage/model?from=100&to=200&projectId=project')).status
  ).toBe(200)
  expect(mocks.usage).toHaveBeenCalledWith(
    'org',
    { from: 100, to: 200, projectId: 'project', format: 'json' },
    'model'
  )
})
it('rejects invalid periods and dimensions before service calls', async () => {
  expect((await request('overview?from=200&to=100')).status).toBe(400)
  expect((await request('usage/arbitrary?from=100&to=200')).status).toBe(400)
  expect(mocks.overview).not.toHaveBeenCalled()
  expect(mocks.usage).not.toHaveBeenCalled()
})
it('protects known routes without turning unknown paths into authorization errors', async () => {
  expect((await request('overview?from=100&to=200', 'wrong')).status).toBe(401)
  expect((await request('unknown', 'wrong')).status).toBe(404)
  expect(mocks.overview).not.toHaveBeenCalled()
})
it('exports same usage aggregates with formula-injection escaping', async () => {
  const result = await request('usage/model?from=100&to=200&format=csv')
  expect(result.status).toBe(200)
  expect(result.type).toContain('text/csv')
  expect(result.text).toContain("'=formula")
  expect(result.text).toContain("'=HYPERLINK")
  expect(result.text).toContain('averageDurationMs')
})
it('exports all other aggregates through their CSV routes', async () => {
  for (const name of ['overview', 'orchestration', 'retries', 'results']) {
    const result = await request(`${name}?from=100&to=200&format=csv`)
    expect(result.status).toBe(200)
    expect(result.type).toContain('text/csv')
  }
})
