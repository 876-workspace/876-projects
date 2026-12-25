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
    notificationCounts: vi.fn(),
    setNotificationDone: vi.fn(),
    snoozeNotification: vi.fn(),
    markNotificationsDone: vi.fn(),
  },
  worker: { drainAutomation: vi.fn() },
}))

vi.mock('../../workflows/workflows.service.js', () => workflowsService)
vi.mock('../automation.service.js', () => automationService)
vi.mock('../../../workers/automation.js', () => worker)
vi.mock('../../templates/issue-template-schedule.service.js', () => ({
  drainIssueTemplateSchedules: vi.fn(async () => ({ created: 1, suspended: 0, skipped: 0, retried: 0 })),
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

  it('passes the state, reason, cursor and limit through', async () => {
    const { status } = await requestJson(
      'GET',
      `${ORG}/notifications?userId=user_1&state=snoozed&reason=agent-failed&cursor=ntf_4&limit=10`
    )

    expect(status).toBe(200)
    expect(automationService.listNotifications).toHaveBeenCalledWith(
      'org_1',
      'user_1',
      { state: 'snoozed', reason: 'agent-failed', cursor: 'ntf_4', limit: 10 },
      undefined
    )
  })

  it('rejects an unknown state or reason', async () => {
    expect(
      (await requestJson('GET', `${ORG}/notifications?userId=user_1&state=later`))
        .status
    ).toBe(400)
    expect(
      (await requestJson('GET', `${ORG}/notifications?userId=user_1&reason=because`))
        .status
    ).toBe(400)
  })

  it('reads the counts, marks done and undone, snoozes and marks all done', async () => {
    automationService.notificationCounts.mockResolvedValue({
      data: { object: 'projects.notification-counts', needsAction: 1, unread: 2 },
      error: null,
    })
    automationService.setNotificationDone.mockResolvedValue({
      data: { object: 'projects.notification', id: 'ntf_1' },
      error: null,
    })
    automationService.snoozeNotification.mockResolvedValue({
      data: { object: 'projects.notification', id: 'ntf_1' },
      error: null,
    })
    automationService.markNotificationsDone.mockResolvedValue({
      data: { object: 'projects.notification-bulk-result', updated: 3 },
      error: null,
    })

    expect(
      (await requestJson('GET', `${ORG}/notifications/counts?userId=user_1`)).body
        .data
    ).toMatchObject({ needsAction: 1, unread: 2 })
    await requestJson('POST', `${ORG}/notifications/ntf_1/done?userId=user_1`)
    await requestJson('POST', `${ORG}/notifications/ntf_1/undone?userId=user_1`)
    await requestJson(
      'POST',
      `${ORG}/notifications/ntf_1/snooze?userId=user_1`,
      { until: 1900000000 }
    )
    const all = await requestJson(
      'POST',
      `${ORG}/notifications/done?userId=user_1`,
      { reason: 'mention' }
    )

    expect(automationService.setNotificationDone).toHaveBeenNthCalledWith(
      1, 'org_1', 'user_1', 'ntf_1', true)
    expect(automationService.setNotificationDone).toHaveBeenNthCalledWith(
      2, 'org_1', 'user_1', 'ntf_1', false)
    expect(automationService.snoozeNotification).toHaveBeenCalledWith(
      'org_1', 'user_1', 'ntf_1', 1900000000)
    expect(automationService.markNotificationsDone).toHaveBeenCalledWith(
      'org_1', 'user_1', { reason: 'mention' })
    expect(all.body.data.updated).toBe(3)
  })

  it('requires the user scope and a future-shaped snooze body', async () => {
    expect(
      (await requestJson('POST', `${ORG}/notifications/ntf_1/done`)).status
    ).toBe(400)
    expect(
      (
        await requestJson(
          'POST',
          `${ORG}/notifications/ntf_1/snooze?userId=user_1`,
          { until: 'tomorrow' }
        )
      ).status
    ).toBe(400)
  })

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
    expect(body.data).toMatchObject({ claimed: 1, succeeded: 1, issueTemplateSchedules: { created: 1 } })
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
