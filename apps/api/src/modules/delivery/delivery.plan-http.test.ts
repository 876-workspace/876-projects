import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../http/error-handler.js'
import { getError } from '../../http/errors.js'
import { resolvePlanWriteContent } from '../plans/plans.content.js'

const planService = vi.hoisted(() => ({ upsertIssuePlan: vi.fn() }))
vi.mock('./delivery.plan-doc-service.js', () => planService)
vi.mock('../../http/internal-auth.js', () => ({
  requireInternalKey: (_req: unknown, _res: unknown, next: () => void) =>
    next(),
  requireOperatorReadOrInternal: (
    _req: unknown,
    _res: unknown,
    next: () => void
  ) => next(),
}))
vi.mock('../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
import { createDeliveryRouter } from './delivery.routes.js'

function app() {
  const instance = express()
  instance.use(express.json())
  instance.use('/v1/organizations/:organizationId', createDeliveryRouter())
  instance.use(errorHandler)
  return instance
}
const path = '/v1/organizations/org/delivery/issues/issue/plan'
beforeEach(() => vi.clearAllMocks())

describe('issue plan authoring HTTP boundary', () => {
  it('returns content mutual exclusion errors through the issue route', async () => {
    planService.upsertIssuePlan.mockImplementation(
      async (_org, _issue, input) =>
        resolvePlanWriteContent(
          {
            body: input.bodyMarkdown,
            content: input.content,
            source: input.source,
            contentPatch: input.contentPatch,
            expectedRevisionId: input.expectedRevisionId,
          },
          {
            contentFormat: 'richdoc',
            content: { schema: '876.richdoc', version: 1, blocks: [] },
          }
        )
    )
    const response = await request(app()).post(path).send({
      bodyMarkdown: 'Plan',
      contentPatch: [],
      expectedRevisionId: 'revision',
    })
    expect(response.status).toBe(400)
    expect(response.body.error.param).toBe('contentPatch')
  })
  it('forwards source and patch dry runs', async () => {
    planService.upsertIssuePlan.mockResolvedValue({
      data: { valid: true, issues: [] },
      error: null,
    })
    const source = { source: '# Plan', dryRun: true }
    expect((await request(app()).post(path).send(source)).status).toBe(201)
    expect(planService.upsertIssuePlan).toHaveBeenCalledWith(
      'org',
      'issue',
      source
    )
    const patch = {
      contentPatch: [{ op: 'remove', blockId: 'a' }],
      expectedRevisionId: 'revision',
      dryRun: true,
    }
    expect((await request(app()).post(path).send(patch)).status).toBe(201)
    expect(planService.upsertIssuePlan).toHaveBeenCalledWith(
      'org',
      'issue',
      patch
    )
  })
  it('returns every issue in error details', async () => {
    const issues = [
      { code: 'invalid', message: 'one', path: ['blocks', 0], blockId: 'a' },
      { code: 'invalid', message: 'two', path: ['blocks', 1], blockId: 'b' },
    ]
    planService.upsertIssuePlan.mockResolvedValue({
      data: null,
      error: getError('projects/invalid-request', {
        description: 'one',
        details: { issues },
      }),
    })
    const response = await request(app())
      .post(path)
      .send({ contentFormat: 'richdoc', content: {} })
    expect(response.body.error.details.issues).toEqual(issues)
  })
})
