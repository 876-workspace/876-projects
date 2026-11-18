import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import { errorHandler, notFoundHandler } from '../../../http/error-handler.js'
import { getError } from '../../../http/errors.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'

const runtimeService = vi.hoisted(() => ({
  bindDelegationRuntime: vi.fn(),
  updateDelegationRuntime: vi.fn(),
}))

vi.mock('../delivery.runtime-service.js', () => runtimeService)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'prjten_test_1',
    organizationId: 'org_1',
  })),
}))

import { createDeliveryRouter } from '../delivery.routes.js'

const base = '/v1/organizations/org_1/delivery'

function buildApp() {
  const instance = express()
  instance.use(express.json())
  instance.use('/v1/organizations/:organizationId', createDeliveryRouter())
  instance.use(notFoundHandler)
  instance.use(errorHandler)
  return instance
}

function post(path: string, body: unknown) {
  const req = request(buildApp())
    .post(base + path)
    .set('x-876-service-token', 'platform')
  if (typeof body === 'string') {
    return req.set('content-type', 'application/json').send(body)
  }
  return req.send(body as object)
}

describe('delivery runtime-binding & runtime-update HTTP routes', () => {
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

  it('names failing field on every 4xx validation error for runtime-binding', async () => {
    const missingProvider = await post('/executions/exec_1/runtime-binding', {
      authority: 'external',
    })
    expect(missingProvider.status).toBe(400)
    expect(missingProvider.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'provider',
    })
    expect(missingProvider.body.error.message).toContain('provider')
    expect(missingProvider.body.error.message).not.toBe(
      'The request could not be processed.'
    )

    const missingAuthority = await post('/executions/exec_1/runtime-binding', {
      provider: 'remote',
    })
    expect(missingAuthority.status).toBe(400)
    expect(missingAuthority.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'authority',
    })

    const badPid = await post('/executions/exec_1/runtime-binding', {
      provider: 'remote',
      authority: 'external',
      pid: 0,
    })
    expect(badPid.status).toBe(400)
    expect(badPid.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'pid',
    })

    const blankMachine = await post('/executions/exec_1/runtime-binding', {
      provider: 'remote',
      authority: 'external',
      machineId: '   ',
    })
    expect(blankMachine.status).toBe(400)
    expect(blankMachine.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'machineId',
    })

    const unknownField = await post('/executions/exec_1/runtime-binding', {
      provider: 'remote',
      authority: 'external',
      organizationId: 'org_forged',
    })
    expect(unknownField.status).toBe(400)
    expect(unknownField.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'organizationId',
    })

    const malformedJson = await post(
      '/executions/exec_1/runtime-binding',
      '{"provider":'
    )
    expect(malformedJson.status).toBe(400)
    expect(malformedJson.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'body',
    })
    expect(runtimeService.bindDelegationRuntime).not.toHaveBeenCalled()
  })

  it('preserves service field attribution on runtime-binding 4xx responses', async () => {
    runtimeService.bindDelegationRuntime.mockResolvedValueOnce({
      data: null,
      error: getError('projects/execution-not-found', {
        param: 'parentExecutionId',
        message: 'parentExecutionId "other" does not match execution "exec_1".',
        description:
          'Execution exec_1 does not belong to parentExecutionId other.',
      }),
    })

    const res = await post('/executions/exec_1/runtime-binding', {
      parentExecutionId: 'other',
      provider: 'remote',
      authority: 'external',
    })

    expect(res.status).toBe(404)
    expect(res.body.error).toMatchObject({
      code: 'projects/execution-not-found',
      param: 'parentExecutionId',
      message: 'parentExecutionId "other" does not match execution "exec_1".',
    })
  })

  it('names failing field on 4xx validation and service errors for runtime-update', async () => {
    const invalidStatus = await post('/executions/exec_1/runtime-update', {
      runtimeStatus: 'bogus',
    })
    expect(invalidStatus.status).toBe(400)
    expect(invalidStatus.body.error).toMatchObject({
      code: 'projects/invalid-request',
      param: 'runtimeStatus',
    })
    expect(invalidStatus.body.error.message).toContain('runtimeStatus')

    runtimeService.updateDelegationRuntime.mockResolvedValueOnce({
      data: null,
      error: getError('projects/runtime-status-terminal', {
        param: 'runtimeStatus',
        message:
          'Execution exec_1 already ended as exited; its process status cannot change.',
      }),
    })
    const terminal = await post('/executions/exec_1/runtime-update', {
      runtimeStatus: 'running',
    })
    expect(terminal.status).toBe(409)
    expect(terminal.body.error).toMatchObject({
      code: 'projects/runtime-status-terminal',
      param: 'runtimeStatus',
      message:
        'Execution exec_1 already ended as exited; its process status cannot change.',
    })
  })
})
