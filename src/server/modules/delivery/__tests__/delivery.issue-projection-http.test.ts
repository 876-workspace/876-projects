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

const projection = vi.hoisted(() => ({ getIssueDeliveryProjection: vi.fn() }))
vi.mock('../delivery.issue-projection-service.js', () => projection)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({
    id: 'prjten_test_1',
    organizationId: 'org_1',
  })),
}))
import { createDeliveryRouter } from '../delivery.routes.js'

const base = '/v1/organizations/org/delivery'
const sample = {
  issueId: 'iss_1',
  identifier: 'PROJ-1',
  workflowState: 'todo',
  deliveryState: 'not-started',
  evidence: {
    activeRunIds: [],
    completedRunIds: [],
    openPullRequests: [],
    mergedPullRequests: [],
    verificationPassed: 0,
    verificationFailed: 0,
    semanticTasksPending: 0,
    semanticTasksCompleted: 0,
    reportsPresent: false,
  },
  acceptance: { declared: false, requiredVerifications: [], satisfied: false },
  scope: [],
  unattributed: [],
  drift: null,
}

function app() {
  const instance = express()
  instance.use(express.json())
  instance.use('/v1/organizations/:organizationId', createDeliveryRouter())
  instance.use(notFoundHandler)
  instance.use(errorHandler)
  return instance
}

beforeEach(() => {
  vi.clearAllMocks()
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      platform: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      other: fakePrincipal({ scopes: ['projects.unrelated'] }),
    })
  )
  projection.getIssueDeliveryProjection.mockResolvedValue({
    data: sample,
    error: null,
  })
})
afterEach(() => setServiceAuthenticatorForTests(null))

describe('issue delivery projection HTTP contract', () => {
  const path = '/issues/PROJ-1/delivery-projection'

  it('requires a scoped platform credential', async () => {
    expect((await request(app()).get(base + path)).status).toBe(401)
    expect(
      (
        await request(app())
          .get(base + path)
          .set('x-876-service-token', 'other')
      ).status
    ).toBe(403)
    expect(projection.getIssueDeliveryProjection).not.toHaveBeenCalled()
  })

  it('resolves the projection for the referenced issue', async () => {
    const response = await request(app())
      .get(base + path)
      .set('x-876-service-token', 'platform')

    expect(response.status).toBe(200)
    expect(projection.getIssueDeliveryProjection).toHaveBeenCalledWith(
      'org',
      'PROJ-1'
    )
    expect(response.body).toEqual({ data: sample, error: null })
  })

  it('passes service errors through with their status', async () => {
    projection.getIssueDeliveryProjection.mockResolvedValue({
      data: null,
      error: getError('projects/issue-not-found'),
    })

    const response = await request(app())
      .get(base + path)
      .set('x-876-service-token', 'platform')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('projects/issue-not-found')
  })
})
