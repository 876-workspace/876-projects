import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../http/scoped-auth.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../test/fake-service-auth.js'

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  project: vi.fn(),
  plan: vi.fn(),
  planById: vi.fn(),
  list: vi.fn(),
  get: vi.fn(),
}))
vi.mock('../software/project-access.js', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return {
    requireProjectAccess: () => pass,
    requireProjectAccessByMethod: pass,
    requireProjectAccessVia: () => pass,
  }
})

vi.mock('../../db/index.js', () => ({ prisma: {} }))
vi.mock('../tenants/index.js', () => ({
  resolveTenant: mocks.tenant,
}))
vi.mock('../projects/index.js', () => ({
  resolveProject: mocks.project,
}))
vi.mock('./plans.reads.js', () => ({
  resolvePlanId: mocks.plan,
  resolvePlanById: mocks.planById,
}))
vi.mock('./plan-documents.repository.js', () => ({
  listPlanDocuments: mocks.list,
  getPlanDocument: mocks.get,
}))
import { createPlansRouter, createPlanDocumentsRouter } from './plans.routes.js'

const root = '/v1/organizations/org/plans'
const planRoot = '/v1/organizations/org/projects/project/plans'
const document = {
  id: 'pdoc_1',
  tenantId: 'ten_1',
  planId: 'plan_1',
  kind: 'research',
  path: 'research/a question.md',
  title: 'A question',
  body: '# Evidence\n',
  byteSize: 11,
  contentHash: 'hash',
  createdAt: 1n,
  updatedAt: 2n,
}

function app() {
  const instance = express()
  instance.use(express.json())
  instance.use(
    '/v1/organizations/:organizationId/projects/:projectId/plans',
    createPlansRouter()
  )
  instance.use(
    '/v1/organizations/:organizationId/plans',
    createPlanDocumentsRouter()
  )
  instance.use(errorHandler)
  return instance
}

function read(suffix: string) {
  return request(app())
    .get(`${root}/plan_1${suffix}`)
    .set('x-876-service-token', 'scoped-test-token')
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.tenant.mockResolvedValue({ id: 'ten_1' })
  mocks.project.mockResolvedValue({ id: 'prj_1' })
  mocks.plan.mockResolvedValue({ plan: { id: 'plan_1', kind: 'exploration' } })
  mocks.planById.mockResolvedValue({ id: 'plan_1', projectId: 'prj_1' })
  mocks.list.mockResolvedValue([document])
  mocks.get.mockResolvedValue(document)
})

describe('Plan documents HTTP reads', () => {
  it.each(['', '?kind=research'])(
    'lists summaries without bodies (%s)',
    async (query) => {
      const response = await read(`/documents${query}`)
      expect(response.status).toBe(200)
      expect(response.body).toEqual({
        data: {
          object: 'list',
          data: [
            {
              id: 'pdoc_1',
              planId: 'plan_1',
              kind: 'research',
              path: document.path,
              title: document.title,
              byteSize: 11,
              updatedAt: 2,
            },
          ],
        },
        error: null,
      })
      expect(mocks.list).toHaveBeenCalledWith(
        'ten_1',
        'plan_1',
        query ? 'research' : undefined
      )
      expect(mocks.tenant).toHaveBeenCalledWith('org')
      expect(mocks.project).toHaveBeenCalledWith('ten_1', 'prj_1')
      expect(mocks.planById).toHaveBeenCalledWith('ten_1', 'plan_1')
      expect(mocks.plan).toHaveBeenCalledWith('ten_1', 'prj_1', 'plan_1')
    }
  )

  it('reads a body by its exact relative path without exposing persistence fields', async () => {
    const response = await read('/documents/by-path').query({
      path: document.path,
    })
    expect(response.status).toBe(200)
    expect(response.body.data).toEqual({
      id: 'pdoc_1',
      planId: 'plan_1',
      kind: 'research',
      path: document.path,
      title: document.title,
      body: document.body,
      byteSize: 11,
      updatedAt: 2,
    })
    expect(mocks.get).toHaveBeenCalledWith('ten_1', 'plan_1', document.path)
  })

  it('returns the existing Plan not-found error for an unknown path', async () => {
    mocks.get.mockResolvedValue(null)
    const response = await read('/documents/by-path').query({
      path: 'absent.md',
    })
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('projects/plan-not-found')
  })

  it.each(['tenant', 'project', 'plan', 'kind'] as const)(
    'propagates the Plan read error when %s is unavailable',
    async (missing) => {
      if (missing === 'kind')
        mocks.plan.mockResolvedValue({ plan: { id: 'plan_1', kind: 'other' } })
      else mocks[missing].mockResolvedValue(null)
      const plan = await request(app())
        .get(`${planRoot}/plan_1`)
        .set('x-876-service-token', 'scoped-test-token')
      for (const suffix of [
        '/documents',
        '/documents/by-path?path=runbook.md',
      ]) {
        const response = await read(suffix)
        expect(response.status).toBe(plan.status)
        expect(response.body).toEqual(plan.body)
      }
      expect(plan.status).toBe(missing === 'tenant' ? 503 : 404)
      expect(mocks.list).not.toHaveBeenCalled()
      expect(mocks.get).not.toHaveBeenCalled()
    }
  )

  it('requires the same credentials as reading the Plan', async () => {
    const plan = await request(app()).get(`${planRoot}/plan_1`)
    expect(plan.status).toBe(401)
    for (const suffix of ['/documents', '/documents/by-path?path=runbook.md']) {
      const response = await request(app()).get(`${root}/plan_1${suffix}`)
      expect(response.status).toBe(plan.status)
      expect(response.body).toEqual(plan.body)
    }
    expect(mocks.plan).not.toHaveBeenCalled()
    expect(mocks.list).not.toHaveBeenCalled()
    expect(mocks.get).not.toHaveBeenCalled()
  })

  it('returns the Plan authorization error to an authenticated caller without permission', async () => {
    setServiceAuthenticatorForTests(
      createFakeServiceAuthenticator({
        'scoped-test-token': fakePrincipal({ scopes: [] }),
      })
    )
    const plan = await request(app())
      .get(`${planRoot}/plan_1`)
      .set('x-876-service-token', 'scoped-test-token')
    expect(plan.status).toBe(403)
    for (const suffix of ['/documents', '/documents/by-path?path=runbook.md']) {
      const response = await read(suffix)
      expect(response.status).toBe(plan.status)
      expect(response.body).toEqual(plan.body)
    }
    expect(mocks.planById).not.toHaveBeenCalled()
    expect(mocks.list).not.toHaveBeenCalled()
    expect(mocks.get).not.toHaveBeenCalled()
  })

  it('does not read documents when the Plan is outside the organization', async () => {
    mocks.planById.mockResolvedValue(null)
    const response = await read('/documents')
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('projects/plan-not-found')
    expect(mocks.planById).toHaveBeenCalledWith('ten_1', 'plan_1')
    expect(mocks.list).not.toHaveBeenCalled()
    expect(mocks.get).not.toHaveBeenCalled()
  })

  it.each([
    '/documents?kind=invalid',
    '/documents/by-path',
    '/documents/by-path?path=',
  ])('rejects invalid queries: %s', async (suffix) => {
    expect((await read(suffix)).status).toBe(400)
    expect(mocks.list).not.toHaveBeenCalled()
    expect(mocks.get).not.toHaveBeenCalled()
  })
})
