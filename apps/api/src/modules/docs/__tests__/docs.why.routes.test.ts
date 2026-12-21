import express from 'express'
import supertest from 'supertest'
import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ why: vi.fn() }))
vi.mock('../docs.why.js', () => ({ why: mocks.why }))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 'tenant' })),
}))
vi.mock('../docs-team-authorization.js', () => ({
  docsTeamAuthorization:
    () => (_req: unknown, _res: unknown, next: () => void) =>
      next(),
}))
import { errorHandler } from '../../../http/error-handler.js'
import { resolveModuleEntitlements } from '../../../platform/module-entitlements.js'
import { createDocsRouter } from '../docs.routes.js'

const root = '/v1/organizations/org/projects/project/docs/why'
function app() {
  const instance = express()
  instance.use(
    '/v1/organizations/:organizationId/projects/:projectId/docs',
    createDocsRouter()
  )
  instance.use(errorHandler)
  return instance
}

async function read(
  query = '?entity=entity',
  authenticated = true
): Promise<{ status: number; body: unknown }> {
  const response = await supertest(app())
    .get(`${root}${query}`)
    .set(authenticated ? { 'x-876-service-token': 'scoped-test-token' } : {})
  return { status: response.status, body: response.body as unknown }
}

beforeEach(() => {
  mocks.why.mockReset()
  mocks.why.mockResolvedValue({
    data: {
      object: 'projects.docs-why',
      decisions: [],
      statements: [],
      changedBy: [],
    },
    error: null,
  })
  vi.mocked(resolveModuleEntitlements).mockResolvedValue([
    'documentation',
    'delivery',
  ])
})

it('returns the read and passes Plan module access from the authenticated request', async () => {
  const result = await read()
  expect(result.status).toBe(200)
  expect(result.body).toMatchObject({ data: { object: 'projects.docs-why' } })
  expect(mocks.why).toHaveBeenCalledWith('org', 'project', 'entity', {
    canReadPlans: true,
    actor: expect.objectContaining({ kind: 'service' }),
  })
})

it('keeps Docs readable while withholding Plan metadata without Delivery access', async () => {
  vi.mocked(resolveModuleEntitlements).mockResolvedValue(['documentation'])
  const result = await read()
  expect(result.status).toBe(200)
  expect(mocks.why).toHaveBeenCalledWith('org', 'project', 'entity', {
    canReadPlans: false,
    actor: expect.objectContaining({ kind: 'service' }),
  })
})

it('requires credentials and validates the entity query', async () => {
  expect((await read('?entity=entity', false)).status).toBe(401)
  expect((await read('')).status).toBe(400)
  expect(mocks.why).not.toHaveBeenCalled()
})
