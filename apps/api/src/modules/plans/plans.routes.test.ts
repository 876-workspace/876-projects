import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../http/error-handler.js'
import { resolvePlanWriteContent } from './plans.content.js'

const service = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  describeExhibits: vi.fn(),
}))
vi.mock('../software/project-access.js', () => {
  const pass = (_req: unknown, _res: unknown, next: () => void) => next()
  return {
    requireProjectAccess: () => pass,
    requireProjectAccessByMethod: pass,
    requireProjectAccessVia: () => pass,
  }
})

vi.mock('./plans.service.js', () => service)
vi.mock('../../http/internal-auth.js', () => ({
  requireInternalKey: (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
vi.mock('../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
import { createPlansRouter } from './plans.routes.js'

function app() {
  const instance = express()
  instance.use(express.json())
  instance.use(
    '/v1/organizations/:organizationId/projects/:projectId/plans',
    createPlansRouter()
  )
  instance.use(errorHandler)
  return instance
}

const path = '/v1/organizations/org/projects/project/plans'
beforeEach(() => vi.clearAllMocks())

describe('plan authoring HTTP boundary', () => {
  it('returns mutually exclusive source and patch inputs as errors', async () => {
    service.create.mockImplementation(async (_org, _project, input) =>
      resolvePlanWriteContent(input)
    )
    service.update.mockImplementation(async (_org, _project, _plan, input) =>
      resolvePlanWriteContent(input, {
        contentFormat: 'richdoc',
        content: { schema: '876.richdoc', version: 1, blocks: [] },
      })
    )
    const source = await request(app())
      .post(path)
      .send({ title: 'Plan', source: '# Plan', body: 'Conflicting body' })
    expect(source.status).toBe(400)
    expect(source.body.error.param).toBe('source')
    const patch = await request(app()).patch(`${path}/plan`).send({
      source: '# Plan',
      contentPatch: [],
      expectedRevisionId: 'revision',
    })
    expect(patch.status).toBe(400)
    expect(patch.body.error.param).toBe('contentPatch')
  })
  it('bounds describe requests and forwards IDs', async () => {
    service.describeExhibits.mockResolvedValue({
      data: { exhibits: [], missing: ['unknown'] },
      error: null,
    })
    const response = await request(app())
      .post(`${path}/-/exhibits/describe`)
      .send({ ids: ['unknown'] })
    expect(response.status).toBe(200)
    expect(response.body.data.missing).toEqual(['unknown'])
    expect(service.describeExhibits).toHaveBeenCalledWith('org', 'project', [
      'unknown',
    ])
    expect(
      (
        await request(app())
          .post(`${path}/-/exhibits/describe`)
          .send({ ids: Array(11).fill('chart.pie') })
      ).status
    ).toBe(400)
  })
})
