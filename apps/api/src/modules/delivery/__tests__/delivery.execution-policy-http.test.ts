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

const policy = vi.hoisted(() => ({
  checkEligibility: vi.fn(),
  checkAcceptance: vi.fn(),
  checkDelegation: vi.fn(),
}))

vi.mock('../delivery.execution-policy-service.js', () => policy)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'prjten_test_1',
    organizationId: 'org_1',
  })),
}))

import { createDeliveryRouter } from '../delivery.routes.js'

const path = '/v1/organizations/org_1/delivery/executions/exec_1'

function app() {
  const instance = express()
  instance.use(express.json())
  instance.use('/v1/organizations/:organizationId', createDeliveryRouter())
  instance.use(notFoundHandler)
  instance.use(errorHandler)
  return instance
}

const post = (suffix: string, body: object) =>
  request(app())
    .post(`${path}${suffix}`)
    .set('x-876-service-token', 'platform')
    .send(body)

describe('execution policy HTTP routes', () => {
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

  it('POST policy-eligibility answers for each candidate', async () => {
    policy.checkEligibility.mockResolvedValueOnce({
      data: {
        object: 'projects.execution-policy-eligibility',
        executionId: 'exec_1',
        results: [
          { key: 'opus', eligible: true, violations: [], reviewers: [] },
        ],
      },
      error: null,
    })
    const res = await post('/policy-eligibility', {
      candidates: [{ key: 'opus', harness: 'claude', model: 'claude-opus-5' }],
    })
    expect(res.status).toBe(200)
    expect(res.body.data.results[0]).toMatchObject({
      key: 'opus',
      eligible: true,
    })
    expect(policy.checkEligibility).toHaveBeenCalledWith('org_1', 'exec_1', {
      candidates: [{ key: 'opus', harness: 'claude', model: 'claude-opus-5' }],
    })
  })

  it('rejects an empty candidate list before the rules are read', async () => {
    const res = await post('/policy-eligibility', { candidates: [] })
    expect(res.status).toBe(400)
    expect(policy.checkEligibility).not.toHaveBeenCalled()
  })

  it('maps a refusal to 403 with the violations', async () => {
    policy.checkEligibility.mockResolvedValueOnce({
      data: null,
      error: getError('projects/execution-policy-refused', {
        params: { summary: 'Execution rule 1: nope.' },
        details: { violations: [{ ruleIndex: 0 }] },
      }),
    })
    const res = await post('/policy-eligibility', {
      candidates: [{ key: 'a', harness: 'claude' }],
    })
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('projects/execution-policy-refused')
  })
})
