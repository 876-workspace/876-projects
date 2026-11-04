import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../providers/core/service-auth/fake.js'
import { errorHandler, notFoundHandler } from '../../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import { getError } from '../../../http/errors.js'

const reports = vi.hoisted(() => ({
  listExecutionReports: vi.fn(),
  listReportsByRun: vi.fn(),
  listReportsByExecution: vi.fn(),
  createExecutionReport: vi.fn(),
  retrieveExecutionReport: vi.fn(),
  finalizeExecutionReport: vi.fn(),
}))
const active = vi.hoisted(() => ({ listActiveWork: vi.fn() }))
const workflow = vi.hoisted(() => ({ applyWorkflow: vi.fn() }))
const promotion = vi.hoisted(() => ({ promoteExecutionReport: vi.fn() }))
vi.mock('../delivery.workflow-service.js', () => workflow)
vi.mock('../delivery.report-promotion-service.js', () => promotion)
vi.mock('../delivery.active-service.js', () => active)
const acceptance = vi.hoisted(() => vi.fn())
const activity = vi.hoisted(() => ({
  listRunActivity: vi.fn(),
}))
vi.mock('../delivery.report-service.js', () => reports)
vi.mock('../delivery.event-service.js', () => activity)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'prjten_test_1',
    organizationId: 'org_1',
  })),
}))
vi.mock('../delivery.execution-service.js', () => ({
  acceptExecution: acceptance,
}))
import { createDeliveryRouter } from '../delivery.routes.js'

const base = '/v1/organizations/org/delivery'
function app() {
  const instance = express()
  instance.use(express.json())
  instance.use('/v1/organizations/:organizationId', createDeliveryRouter())
  instance.use(notFoundHandler)
  instance.use(errorHandler)
  return instance
}
function get(path: string) {
  return request(app())
    .get(base + path)
    .set('x-876-service-token', 'platform')
}
function post(path: string, body: object) {
  return request(app())
    .post(base + path)
    .set('x-876-service-token', 'platform')
    .send(body)
}
beforeEach(() => {
  vi.clearAllMocks()
  active.listActiveWork.mockResolvedValue({
    data: { items: [], hasMore: false, totalCount: null },
    error: null,
  })
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      other: fakePrincipal({ scopes: ['projects.unrelated'] }),
    })
  )
  for (const operation of Object.values(reports))
    operation.mockResolvedValue({ data: { id: 'report' }, error: null })
  for (const operation of [
    reports.listExecutionReports,
    reports.listReportsByRun,
    reports.listReportsByExecution,
  ]) {
    operation.mockResolvedValue({
      data: { items: [{ id: 'report' }], hasMore: true, totalCount: null },
      error: null,
    })
  }
  activity.listRunActivity.mockResolvedValue({
    data: { items: [{ id: 'delevt_1' }], hasMore: false, totalCount: null },
    error: null,
  })
  acceptance.mockResolvedValue({
    data: { id: 'worker', accepted: true },
    error: null,
  })
})
afterEach(() => setServiceAuthenticatorForTests(null))

describe('execution report HTTP contract', () => {
  it('validates and scopes workflow application and report promotion behind server authorization', async () => {
    workflow.applyWorkflow.mockResolvedValue({ data: [], error: null })
    promotion.promoteExecutionReport.mockResolvedValue({ data: { pageId: 'page', revisionState: 'draft' }, error: null })
    expect((await request(app()).post(base + '/runs/run/workflow').send({ template: 'research-only' })).status).toBe(401)
    expect((await request(app()).post(base + '/reports/report/promote')).status).toBe(401)
    expect(workflow.applyWorkflow).not.toHaveBeenCalled()
    expect(promotion.promoteExecutionReport).not.toHaveBeenCalled()
    expect((await post('/runs/run/workflow', { template: 'unknown' })).status).toBe(400)
    expect((await post('/runs/run/workflow', { template: 'research-then-implement' })).status).toBe(200)
    expect(workflow.applyWorkflow).toHaveBeenCalledWith('org', 'run', 'research-then-implement')
    expect((await post('/reports/report/promote', {})).status).toBe(200)
    expect(promotion.promoteExecutionReport).toHaveBeenCalledWith('org', 'report')
  })
  it('requires a scoped platform credential without authenticating unknown paths', async () => {
    expect((await request(app()).get(base + '/reports')).status).toBe(401)
    expect(
      (
        await request(app())
          .get(base + '/reports')
          .set('x-876-service-token', 'other')
      ).status
    ).toBe(403)
    expect((await request(app()).get(base + '/unknown')).status).toBe(404)
    expect(reports.listExecutionReports).not.toHaveBeenCalled()
  })
  it('parses comma filters and numeric bounds into the standard list envelope', async () => {
    const response = await get(
      '/reports?kind=implementation,review&role=implementer&submittedFrom=10&submittedTo=20&limit=2&starting_after=cursor'
    )
    expect(response.status).toBe(200)
    expect(reports.listExecutionReports).toHaveBeenCalledWith('org', {
      kind: ['implementation', 'review'],
      role: 'implementer',
      submittedFrom: 10,
      submittedTo: 20,
      limit: 2,
      starting_after: 'cursor',
    })
    expect(response.body.data).toEqual({
      object: 'list',
      data: [{ id: 'report' }],
      has_more: true,
      total_count: null,
      url: base + '/reports',
    })
  })
  it.each([
    'limit=101',
    'limit=0',
    'submittedFrom=20&submittedTo=10',
    'kind=unknown',
    'extra=true',
  ])('rejects invalid list query %s before the service', async (query) => {
    expect((await get('/reports?' + query)).status).toBe(400)
    expect(reports.listExecutionReports).not.toHaveBeenCalled()
  })
  it.each(['runs/run', 'executions/worker'])(
    'bounds %s report history',
    async (path) => {
      expect(
        (await get('/' + path + '/reports?limit=3&starting_after=cursor'))
          .status
      ).toBe(200)
      const operation = path.startsWith('runs')
        ? reports.listReportsByRun
        : reports.listReportsByExecution
      expect(operation).toHaveBeenCalledWith('org', path.split('/')[1], {
        limit: 3,
        startingAfter: 'cursor',
      })
      operation.mockClear()
      expect((await get('/' + path + '/reports?limit=101')).status).toBe(400)
      expect(operation).not.toHaveBeenCalled()
    }
  )
  it('creates a final failed report and preserves its source reference', async () => {
    const body = {
      bodyMarkdown: 'Failure evidence',
      status: 'final',
      result: 'failed',
      sourceRef: 'retry-key',
    }
    expect((await post('/executions/worker/reports', body)).status).toBe(201)
    expect(reports.createExecutionReport).toHaveBeenCalledWith(
      'org',
      'worker',
      body
    )
  })
  it.each([
    { status: 'final', bodyMarkdown: 'Missing result' },
    { bodyMarkdown: '' },
    { bodyMarkdown: 'Body', status: 'superseded' },
  ])('rejects malformed report submission', async (body) => {
    expect((await post('/executions/worker/reports', body)).status).toBe(400)
    expect(reports.createExecutionReport).not.toHaveBeenCalled()
  })
  it('retrieves stable report IDs and explicitly finalizes reports', async () => {
    expect((await get('/reports/report')).status).toBe(200)
    expect(reports.retrieveExecutionReport).toHaveBeenCalledWith(
      'org',
      'report'
    )
    expect(
      (await post('/reports/report/finalize', { result: 'failed' })).status
    ).toBe(200)
    expect(reports.finalizeExecutionReport).toHaveBeenCalledWith(
      'org',
      'report',
      { result: 'failed' }
    )
    expect(
      (
        await request(app())
          .patch(base + '/reports/report')
          .set('x-876-service-token', 'platform')
          .send({ bodyMarkdown: 'Overwrite' })
      ).status
    ).toBe(404)
  })
  it('translates immutable report domain failures without HTTP status in client errors', async () => {
    reports.finalizeExecutionReport.mockResolvedValue({
      data: null,
      error: getError('projects/execution-report-final'),
    })
    const response = await post('/reports/report/finalize', {
      result: 'completed',
    })
    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('projects/execution-report-final')
    expect(response.body.error).not.toHaveProperty('httpStatus')
  })
  it('accepts an explicit orchestrator actor and retains actorless compatibility', async () => {
    expect(
      (
        await post('/executions/worker/accept', {
          acceptedByExecutionId: 'orchestrator',
        })
      ).status
    ).toBe(200)
    expect(acceptance).toHaveBeenLastCalledWith('org', 'worker', {
      acceptedByExecutionId: 'orchestrator',
    })
    expect((await post('/executions/worker/accept', {})).status).toBe(200)
    expect(acceptance).toHaveBeenLastCalledWith('org', 'worker', {})
    acceptance.mockClear()
    expect(
      (
        await post('/executions/worker/accept', {
          acceptedByUserId: 'human',
          acceptedByExecutionId: 'orchestrator',
        })
      ).status
    ).toBe(400)
    expect(acceptance).not.toHaveBeenCalled()
  })
  it('serves the run activity timeline through the standard list envelope', async () => {
    const response = await get('/runs/imprun_1/activity?limit=10')
    expect(response.status).toBe(200)
    expect(activity.listRunActivity).toHaveBeenCalledWith('org', 'imprun_1', {
      limit: 10,
    })
    expect(response.body.data).toEqual({
      object: 'list',
      data: [{ id: 'delevt_1' }],
      has_more: false,
      total_count: null,
      url: base + '/runs/imprun_1/activity',
    })
  })
})
