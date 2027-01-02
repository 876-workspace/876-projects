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
  buildLaunchRecipe: vi.fn(),
  listDelegations: vi.fn(),
}))

const executionServiceMock = vi.hoisted(() => ({
  joinBriefAttempt: vi.fn(),
  createExecution: vi.fn(),
}))

vi.mock('../delivery.managed-delegation-service.js', () => managed)
vi.mock('../delivery.execution-service.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../delivery.execution-service.js')
  >()),
  joinBriefAttempt: executionServiceMock.joinBriefAttempt,
  createExecution: executionServiceMock.createExecution,
}))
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
      null,
      null,
      null,
      expect.any(Function),
      {
        verifiedUserId: null,
        privateMachineOwnerUserId: null,
        statedUserId: null,
      }
    )
  })

  it('records a pending recipe execution and dependencies through delegation creation', async () => {
    managed.createDelegation.mockResolvedValueOnce({
      data: {
        taskId: 'exec_recipe',
        executionId: 'exec_recipe',
        briefId: 'brief_recipe',
        runId: 'run_1',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
        after: ['exec_dependency'],
      },
      error: null,
    })

    const res = await post('/delegations', {
      parentExecutionId: 'exec_parent',
      briefId: 'brief_recipe',
      after: ['exec_dependency'],
      target: { harness: 'codex', model: 'gpt-6.2-sol' },
    })

    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({
      executionId: 'exec_recipe',
      after: ['exec_dependency'],
      workState: 'none',
    })
    expect(managed.createDelegation).toHaveBeenCalledTimes(1)
    expect(managed.createDelegation).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        after: ['exec_dependency'],
        briefId: 'brief_recipe',
      }),
      null,
      null,
      null,
      expect.any(Function),
      {
        verifiedUserId: null,
        privateMachineOwnerUserId: null,
        statedUserId: null,
      }
    )
  })

  it('POST /delivery/executions/:executionId/launch-recipes returns the assembled recipe', async () => {
    const input = {
      executionId: 'exec_recipe',
      machine: 'fixture',
      runtime: 'rex',
      cwd: '/checkout',
      command: ['codex', 'exec'],
      envFile: '/private/env.json',
      route: {
        harness: 'codex',
        model: 'gpt-6.2-sol',
        effort: null,
        account: 'codex',
      },
      checks: [{ name: 'quota', ok: false, message: 'Exhausted' }],
      advice: {
        usage: [],
        machine: {
          availableMemoryMb: 4000,
          readAt: '2026-12-19T00:00:00Z',
          runningWorkers: 0,
        },
        suggestion: null,
      },
    }
    const recipe = {
      ...input,
      label: input.executionId,
      after: ['exec_dependency'],
    }
    managed.buildLaunchRecipe.mockResolvedValueOnce({
      data: recipe,
      error: null,
    })

    const res = await post('/executions/exec_parent/launch-recipes', input)

    expect(res.status).toBe(200)
    expect(res.body.data).toEqual(recipe)
    expect(managed.buildLaunchRecipe).toHaveBeenCalledWith(
      'org_1',
      'exec_parent',
      { ...input, warnings: [] },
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

  it('POST /delivery/delegations returns 409 without allowOpenDecisions and passes allowOpenDecisions: true through to allow launch', async () => {
    managed.createDelegation.mockImplementation(
      async (_orgId: string, body: { allowOpenDecisions?: boolean }) => {
        if (body.allowOpenDecisions !== true) {
          return {
            data: null,
            error: getError('projects/brief-blocked-by-decision', {
              params: {
                briefKey: '02-auth',
                decisions: 'D03 (impdec_open_2): OPEN: Token TTL',
              },
            }),
          }
        }
        return {
          data: {
            taskId: 'exec_child_override',
            executionId: 'exec_child_override',
            briefId: 'impbrf_blocked',
            runId: 'run_1',
            status: 'queued',
            workState: 'none',
            hasPendingQuestion: false,
          },
          error: null,
        }
      }
    )

    const blocked = await post('/delegations', {
      parentExecutionId: 'exec_parent',
      briefId: 'impbrf_blocked',
      role: 'implementer',
    })
    expect(blocked.status).toBe(409)
    expect(blocked.body.data).toBeNull()
    expect(blocked.body.error.code).toBe('projects/brief-blocked-by-decision')

    const allowed = await post('/delegations', {
      parentExecutionId: 'exec_parent',
      briefId: 'impbrf_blocked',
      role: 'implementer',
      allowOpenDecisions: true,
    })
    expect(allowed.status).toBe(201)
    expect(allowed.body.error).toBeNull()
    expect(allowed.body.data.executionId).toBe('exec_child_override')
    expect(managed.createDelegation).toHaveBeenLastCalledWith(
      'org_1',
      expect.objectContaining({
        parentExecutionId: 'exec_parent',
        briefId: 'impbrf_blocked',
        allowOpenDecisions: true,
      }),
      null,
      null,
      null,
      expect.any(Function),
      {
        verifiedUserId: null,
        privateMachineOwnerUserId: null,
        statedUserId: null,
      }
    )
  })

  it('POST /delivery/briefs/:briefId/attempts returns 409 without allowOpenDecisions and passes allowOpenDecisions: true through', async () => {
    executionServiceMock.joinBriefAttempt.mockImplementation(
      async (
        _orgId: string,
        _briefId: string,
        body: { allowOpenDecisions?: boolean }
      ) => {
        if (body.allowOpenDecisions !== true) {
          return {
            data: null,
            error: getError('projects/brief-blocked-by-decision', {
              params: {
                briefKey: '02-auth',
                decisions: 'D03 (impdec_open_2): OPEN: Token TTL',
              },
            }),
          }
        }
        return {
          data: {
            execution: { id: 'agex_joined_override' },
            brief: { id: 'impbrf_blocked' },
            attempt: 1,
            created: true,
          },
          error: null,
        }
      }
    )

    const blocked = await post('/briefs/impbrf_blocked/attempts', {})
    expect(blocked.status).toBe(409)
    expect(blocked.body.error.code).toBe('projects/brief-blocked-by-decision')

    const allowed = await post('/briefs/impbrf_blocked/attempts', {
      allowOpenDecisions: true,
    })
    expect(allowed.status).toBe(201)
    expect(allowed.body.error).toBeNull()
    expect(allowed.body.data.execution.id).toBe('agex_joined_override')
    expect(executionServiceMock.joinBriefAttempt).toHaveBeenLastCalledWith(
      'org_1',
      'impbrf_blocked',
      expect.objectContaining({ allowOpenDecisions: true })
    )
  })

  it('POST /delivery/runs/:runId/executions returns 409 without allowOpenDecisions and passes allowOpenDecisions: true through', async () => {
    executionServiceMock.createExecution.mockImplementation(
      async (
        _orgId: string,
        _runId: string,
        body: { allowOpenDecisions?: boolean }
      ) => {
        if (body.allowOpenDecisions !== true) {
          return {
            data: null,
            error: getError('projects/brief-blocked-by-decision', {
              params: {
                briefKey: '02-auth',
                decisions: 'D03 (impdec_open_2): OPEN: Token TTL',
              },
            }),
          }
        }
        return {
          data: { id: 'agex_created_override', briefId: 'impbrf_blocked' },
          error: null,
        }
      }
    )

    const blocked = await post('/runs/imprun_1/executions', {
      role: 'implementer',
      briefId: 'impbrf_blocked',
    })
    expect(blocked.status).toBe(409)
    expect(blocked.body.error.code).toBe('projects/brief-blocked-by-decision')

    const allowed = await post('/runs/imprun_1/executions', {
      role: 'implementer',
      briefId: 'impbrf_blocked',
      allowOpenDecisions: true,
    })
    expect(allowed.status).toBe(201)
    expect(allowed.body.error).toBeNull()
    expect(allowed.body.data.id).toBe('agex_created_override')
    expect(executionServiceMock.createExecution).toHaveBeenLastCalledWith(
      'org_1',
      'imprun_1',
      expect.objectContaining({
        role: 'implementer',
        briefId: 'impbrf_blocked',
        allowOpenDecisions: true,
      }),
      // The route always asks about a parent that the body names.
      {
        askParent: expect.any(Function),
        proof: {
          verifiedUserId: null,
          privateMachineOwnerUserId: null,
          statedUserId: null,
        },
      }
    )
  })
})
