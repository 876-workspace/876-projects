import express from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { errorHandler } from '../../../http/error-handler.js'

const { workflowsService, automationService, worker } = vi.hoisted(() => ({
  workflowsService: { getBlueprint: vi.fn(), putBlueprint: vi.fn() },
  automationService: {
    listRules: vi.fn(),
    createRule: vi.fn(),
    retrieveRule: vi.fn(),
    updateRule: vi.fn(),
    removeRule: vi.fn(),
    listRuns: vi.fn(),
    testRule: vi.fn(),
    listNotifications: vi.fn(),
    readNotification: vi.fn(),
  },
  worker: { drainAutomation: vi.fn() },
}))

vi.mock('../../workflows/workflows.service.js', () => workflowsService)
vi.mock('../automation.service.js', () => automationService)
vi.mock('../../../workers/automation.js', () => worker)
vi.mock('../../templates/issue-template-schedule.service.js', () => ({
  drainIssueTemplateSchedules: vi.fn(async () => ({
    created: 1,
    suspended: 0,
    skipped: 0,
    retried: 0,
  })),
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'prjten_test_1',
    organizationId: 'org_1',
  })),
}))

const { createWorkflowsRouter } =
  await import('../../workflows/workflows.routes.js')
const { createAutomationRouter } = await import('../automation.routes.js')
const { createAutomationInternalRouter } =
  await import('../automation.internal-routes.js')

const ORG = '/v1/organizations/org_1'

async function requestJson(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {}
) {
  const app = express()
  app.use(express.json())
  app.use('/v1/organizations/:organizationId', createWorkflowsRouter())
  app.use('/v1/organizations/:organizationId', createAutomationRouter())
  app.use('/internal', createAutomationInternalRouter())
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port')

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-876-service-token': 'scoped-test-token',
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: response.status, body: await response.json() }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  workflowsService.getBlueprint.mockResolvedValue({
    data: {
      object: 'projects.workflow-blueprint',
      workItemTypeId: 'wit_1',
      updatedAt: null,
      transitions: [],
    },
    error: null,
  })
  workflowsService.putBlueprint.mockResolvedValue({
    data: {
      object: 'projects.workflow-blueprint',
      workItemTypeId: 'wit_1',
      updatedAt: 1000,
      transitions: [],
    },
    error: null,
  })
  automationService.listRules.mockResolvedValue({
    data: { items: [], hasMore: false, totalCount: 0 },
    error: null,
  })
  automationService.createRule.mockResolvedValue({
    data: { object: 'projects.automation-rule', id: 'arl_1' },
    error: null,
  })
  automationService.listRuns.mockResolvedValue({
    data: { items: [], hasMore: false, totalCount: 0 },
    error: null,
  })
  automationService.testRule.mockResolvedValue({
    data: { object: 'projects.automation-test', matched: true },
    error: null,
  })
  automationService.listNotifications.mockResolvedValue({
    data: { items: [], hasMore: false, totalCount: 0 },
    error: null,
  })
  automationService.readNotification.mockResolvedValue({
    data: { object: 'projects.notification', id: 'ntf_1' },
    error: null,
  })
  worker.drainAutomation.mockResolvedValue({
    claimed: 1,
    processedEvents: 1,
    succeeded: 1,
    failed: 0,
    skipped: 0,
    swept: { tenants: 1, dueApproaching: 0, budgetThreshold: 0 },
  })
})

describe('blueprint routes', () => {
  it('rejects blueprint calls without the internal key', async () => {
    const { status } = await requestJson(
      'GET',
      `${ORG}/workflows/wit_1/blueprint`,
      undefined,
      { 'x-876-service-token': 'wrong' }
    )

    expect(status).toBe(401)
  })
})

describe('notification routes', () => {
  it('requires the user scope', async () => {
    const { status } = await requestJson('GET', `${ORG}/notifications`)

    expect(status).toBe(400)
  })
})

describe('drain route', () => {
  it('drains a bounded batch and returns counts', async () => {
    const { status, body } = await requestJson(
      'POST',
      '/internal/automation/drain',
      { limit: 10 }
    )

    expect(status).toBe(200)
    expect(worker.drainAutomation).toHaveBeenCalledWith(10)
    expect(body.data).toMatchObject({
      claimed: 1,
      succeeded: 1,
      issueTemplateSchedules: { created: 1 },
    })
  })

  it('rejects drain calls without the internal key', async () => {
    const { status } = await requestJson(
      'POST',
      '/internal/automation/drain',
      {},
      { 'x-876-service-token': 'wrong' }
    )

    expect(status).toBe(401)
  })

  it('drains on a Vercel cron GET carrying the cron secret', async () => {
    process.env.CRON_SECRET = 'test-cron-secret'
    const { status } = await requestJson(
      'GET',
      '/internal/automation/drain',
      undefined,
      {
        'x-876-service-token': '',
        authorization: 'Bearer test-cron-secret',
      }
    )

    expect(status).toBe(200)
    expect(worker.drainAutomation).toHaveBeenCalledTimes(1)
    delete process.env.CRON_SECRET
  })

  it('rejects a cron GET with the wrong bearer secret', async () => {
    process.env.CRON_SECRET = 'test-cron-secret'
    const { status } = await requestJson(
      'GET',
      '/internal/automation/drain',
      undefined,
      {
        'x-876-service-token': '',
        authorization: 'Bearer wrong',
      }
    )

    expect(status).toBe(401)
    expect(worker.drainAutomation).not.toHaveBeenCalled()
    delete process.env.CRON_SECRET
  })

  it('never accepts a bearer token when no cron secret is configured', async () => {
    delete process.env.CRON_SECRET
    const { status } = await requestJson(
      'GET',
      '/internal/automation/drain',
      undefined,
      {
        'x-876-service-token': '',
        authorization: 'Bearer ',
      }
    )

    expect(status).toBe(401)
    expect(worker.drainAutomation).not.toHaveBeenCalled()
  })
})
