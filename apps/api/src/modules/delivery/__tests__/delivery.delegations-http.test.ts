import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import { errorHandler, notFoundHandler } from '../../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import { getError } from '../../../http/errors.js'

const managed = vi.hoisted(() => ({
  createDelegation: vi.fn(),
  listDelegations: vi.fn(),
}))

vi.mock('../delivery.managed-delegation-service.js', () => managed)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'prjten_test_1',
    organizationId: 'org_1',
  })),
}))

import { createDeliveryRouter } from '../delivery.routes.js'

const base = '/v1/organizations/org_1/delivery'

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

describe('delegations HTTP routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setServiceAuthenticatorForTests(
      createFakeServiceAuthenticator({
        platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      })
    )
  })

  afterEach(() => {
    setServiceAuthenticatorForTests(null)
  })

  it('POST /delivery/delegations calls createDelegation and returns 201', async () => {
    managed.createDelegation.mockResolvedValueOnce({
      data: {
        taskId: 'exec_child_1',
        executionId: 'exec_child_1',
        briefId: 'brief_1',
        runId: 'run_1',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })

    const res = await post('/delegations', {
      parentExecutionId: 'exec_parent',
      task: 'Implement chunk 05a.',
      role: 'implementer',
    })

    expect(res.status).toBe(201)
    expect(res.body.error).toBeNull()
    expect(res.body.data.taskId).toBe('exec_child_1')
    expect(managed.createDelegation).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        parentExecutionId: 'exec_parent',
        task: 'Implement chunk 05a.',
        role: 'implementer',
      }),
      null
    )
  })

  it('POST /delivery/delegations returns validation error when neither task nor briefId is provided', async () => {
    const res = await post('/delegations', {
      parentExecutionId: 'exec_parent',
    })

    expect(res.status).toBe(400)
    expect(res.body.data).toBeNull()
    expect(managed.createDelegation).not.toHaveBeenCalled()
  })

  it('POST /delivery/delegations handles service error', async () => {
    managed.createDelegation.mockResolvedValueOnce({
      data: null,
      error: getError('projects/execution-parent-not-found'),
    })

    const res = await post('/delegations', {
      parentExecutionId: 'exec_parent_unknown',
      task: 'Something',
    })

    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('projects/execution-parent-not-found')
  })

  it('GET /delivery/executions/:id/delegations lists delegations wrapped in list envelope', async () => {
    managed.listDelegations.mockResolvedValueOnce({
      data: [
        {
          taskId: 'exec_child_1',
          executionId: 'exec_child_1',
          briefId: 'brief_1',
          runId: 'run_1',
          status: 'queued',
          workState: 'none',
          hasPendingQuestion: false,
        },
      ],
      error: null,
    })

    const res = await get(
      '/executions/exec_parent/delegations?taskId=exec_child_1'
    )

    expect(res.status).toBe(200)
    expect(res.body.data.object).toBe('list')
    expect(res.body.data.data).toHaveLength(1)
    expect(res.body.data.data[0].taskId).toBe('exec_child_1')
    expect(managed.listDelegations).toHaveBeenCalledWith(
      'org_1',
      'exec_parent',
      { taskId: 'exec_child_1' },
      null
    )
  })
})
