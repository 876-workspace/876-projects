import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '../../http/error-handler.js'

// Mock dependencies before imports
const mockRepo = vi.hoisted(() => ({
  findPlanRevision: vi.fn(),
  saveFeedback: vi.fn(),
  listFeedback: vi.fn(),
  findFeedbackById: vi.fn(),
  resolveFeedback: vi.fn(),
}))

const mockTenants = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
}))

const mockProjects = vi.hoisted(() => ({
  resolveProject: vi.fn(),
}))

const mockReads = vi.hoisted(() => ({
  findPlanSnapshot: vi.fn(),
  resolvePlanId: vi.fn(),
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
vi.mock('../tenants/index.js', () => mockTenants)
vi.mock('../projects/index.js', () => mockProjects)
vi.mock('./plans.repository.js', () => mockRepo)
vi.mock('./plans.reads.js', () => mockReads)

vi.mock('../../http/session-auth.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../http/session-auth.js')>()
  return {
    ...actual,
    requireInternalKeyOrSession:
      () => (_req: Request, _res: Response, next: NextFunction) =>
        next(),
  }
})

vi.mock('../../http/internal-auth.js', () => ({
  requireInternalKey: (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))

vi.mock('../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))

import { createPlansRouter, getFeedbackAuthorId } from './plans.routes.js'
import * as service from './plans.service.js'

function buildApp(
  middleware?: (req: Request, res: Response, next: NextFunction) => void
) {
  const instance = express()
  instance.use(express.json())
  if (middleware) instance.use(middleware)
  instance.use(
    '/v1/organizations/:organizationId/projects/:projectId/plans',
    createPlansRouter()
  )
  instance.use(errorHandler)
  return instance
}

const basePath = '/v1/organizations/org_1/projects/prj_1/plans'

describe('Plan feedback HTTP boundary & principal identification', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockTenants.resolveTenant.mockResolvedValue({ id: 'tnt_1' })
    mockProjects.resolveProject.mockResolvedValue({ id: 'prj_1' })
  })

  it('identifies human principal from session context and ignores body authorUserId', async () => {
    const createSpy = vi.spyOn(service, 'createFeedback').mockResolvedValue({
      data: {
        object: 'projects.plan-feedback',
        id: 'pfb_1',
        planId: 'plan_1',
        revisionId: 'wrv_1',
        blockId: 'blk_1',
        kind: 'decision',
        payload: { optionId: 'opt_a' },
        authorUserId: 'usr_authenticated',
        createdAt: 1700000000,
      },
      error: null,
    })

    const app = buildApp((_req, res, next) => {
      res.locals.session = {
        userId: 'usr_authenticated',
        organizationId: 'org_1',
        permissions: ['projects.edit'],
        modules: ['delivery'],
      }
      next()
    })

    const res = await request(app)
      .post(`${basePath}/plan_1/feedback`)
      .send({
        revisionId: 'wrv_1',
        blockId: 'blk_1',
        kind: 'decision',
        payload: { optionId: 'opt_a' },
        authorUserId: 'usr_spoofed_hacker',
      })

    expect(res.status).toBe(201)
    expect(createSpy).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      'plan_1',
      expect.objectContaining({
        revisionId: 'wrv_1',
        blockId: 'blk_1',
        kind: 'decision',
      }),
      'usr_authenticated' // Author taken strictly from authenticated context!
    )
    createSpy.mockRestore()
  })

  it('rejects worker/agent principal with forbidden error', async () => {
    const app = buildApp((_req, res, next) => {
      res.locals.projectsDelegation = {
        executionId: 'agex_123',
        tokenId: 'pjdt_test',
        claims: {},
      }
      res.locals.projectsAuth = { userId: null, role: 'worker' }
      next()
    })

    const res = await request(app)
      .post(`${basePath}/plan_1/feedback`)
      .send({
        revisionId: 'wrv_1',
        blockId: 'blk_1',
        kind: 'decision',
        payload: { optionId: 'opt_a' },
      })

    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('projects/forbidden')
  })

  it('rejects agent header actor principal with forbidden error', async () => {
    const app = buildApp((_req, _res, next) => next())

    const res = await request(app)
      .post(`${basePath}/plan_1/feedback`)
      .set('x-issue-actor-type', 'agent')
      .send({
        revisionId: 'wrv_1',
        blockId: 'blk_1',
        kind: 'decision',
        payload: { optionId: 'opt_a' },
      })

    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('projects/forbidden')
  })

  it('rejects padded/cased agent header and agent-session header even with a service credential and authorUserId', async () => {
    const app = buildApp((_req, res, next) => {
      res.locals.projectsAuth = { userId: null, role: 'service' }
      next()
    })

    for (const headers of [
      { 'x-issue-actor-type': ' Agent ' },
      { 'x-876-agent-session': 'agex_1' },
      { 'x-876-agent-session': '  agex_2  ' },
    ]) {
      const res = await request(app)
        .post(`${basePath}/plan_1/feedback`)
        .set(headers)
        .send({
          revisionId: 'wrv_1',
          blockId: 'blk_1',
          kind: 'decision',
          payload: { optionId: 'opt_a' },
          authorUserId: 'usr_attested',
        })
      expect(res.status, JSON.stringify(headers)).toBe(403)
      expect(res.body.error.code).toBe('projects/forbidden')
    }

    const res = {
      locals: { projectsAuth: { userId: null, role: 'service' } },
    } as unknown as Parameters<typeof getFeedbackAuthorId>[1]
    const paddedAgent = {
      header: (name: string) =>
        name === 'x-issue-actor-type' ? ' Agent ' : undefined,
    } as unknown as Parameters<typeof getFeedbackAuthorId>[0]
    const sessionAgent = {
      header: (name: string) =>
        name === 'x-876-agent-session' ? 'agex_1' : undefined,
    } as unknown as Parameters<typeof getFeedbackAuthorId>[0]
    expect(getFeedbackAuthorId(paddedAgent, res, 'usr_attested')).toBeNull()
    expect(getFeedbackAuthorId(sessionAgent, res, 'usr_attested')).toBeNull()
  })

  it('accepts a user attested by the first-party service credential only', async () => {
    const service = (
      _req: unknown,
      res: { locals: Record<string, unknown> },
      next: () => void
    ) => {
      res.locals.projectsAuth = { userId: null, role: 'service' }
      next()
    }
    const req = {
      header: () => undefined,
    } as unknown as Parameters<typeof getFeedbackAuthorId>[0]
    const res = { locals: {} } as Parameters<typeof getFeedbackAuthorId>[1]
    service(req, res, () => undefined)
    expect(getFeedbackAuthorId(req, res, 'usr_attested')).toBe('usr_attested')
    expect(getFeedbackAuthorId(req, res, undefined)).toBeNull()
    const agent = {
      header: (name: string) =>
        name === 'x-issue-actor-type' ? 'agent' : undefined,
    } as unknown as Parameters<typeof getFeedbackAuthorId>[0]
    expect(getFeedbackAuthorId(agent, res, 'usr_attested')).toBeNull()
  })

  it('rejects an unattested service credential with forbidden error', async () => {
    const app = buildApp((_req, res, next) => {
      res.locals.projectsAuth = { userId: null, role: 'service' }
      next()
    })

    const res = await request(app)
      .post(`${basePath}/plan_1/feedback`)
      .send({
        revisionId: 'wrv_1',
        blockId: 'blk_1',
        kind: 'decision',
        payload: { optionId: 'opt_a' },
      })

    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('projects/forbidden')
  })
})

describe('Plan feedback service: revision, block, option & comment profile checks', () => {
  const planSnapshot = {
    plan: {
      id: 'plan_1',
      tenantId: 'tnt_1',
      projectId: 'prj_1',
      title: 'Plan title',
      kind: 'exploration',
      status: 'active',
      summary: null,
      updatedAt: 1700000000n,
    },
    ownership: { issueId: null, runId: null },
    latest: {
      id: 'wrv_1',
      tenantId: 'tnt_1',
      projectId: 'prj_1',
      planId: 'plan_1',
      number: 1,
      title: 'Plan title',
      bodyMarkdown: '# Plan',
      contentFormat: 'richdoc',
      contentJson: null,
      contentSchemaVersion: 1,
      status: 'active',
      summary: null,
      sourceRef: null,
      draftedByKind: 'user',
      draftedById: 'usr_1',
      createdAt: 1700000000n,
    },
    revisionCount: 1,
    associations: [],
    pinnedRuns: [],
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockTenants.resolveTenant.mockResolvedValue({ id: 'tnt_1' })
    mockProjects.resolveProject.mockResolvedValue({ id: 'prj_1' })
    mockReads.findPlanSnapshot.mockResolvedValue(planSnapshot)
    mockReads.resolvePlanId.mockResolvedValue({
      plan: { id: 'plan_1', kind: 'exploration' },
    })
  })

  it('rejects when block does not exist in the exact revision', async () => {
    mockRepo.findPlanRevision.mockResolvedValue({
      id: 'wrv_1',
      contentFormat: 'richdoc',
      contentJson: {
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_other',
            type: 'paragraph',
            data: { text: 'hello' },
          },
        ],
      },
    })

    const result = await service.createFeedback(
      'org_1',
      'prj_1',
      'plan_1',
      {
        revisionId: 'wrv_1',
        blockId: 'blk_missing',
        kind: 'decision',
        payload: { optionId: 'opt_1' },
      },
      'usr_human'
    )

    expect(result.error?.code).toBe('projects/invalid-request')
    expect(result.error?.param).toBe('blockId')
  })

  it('rejects decision feedback if the block is not a decision block', async () => {
    mockRepo.findPlanRevision.mockResolvedValue({
      id: 'wrv_1',
      contentFormat: 'richdoc',
      contentJson: {
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_paragraph',
            type: 'paragraph',
            data: { text: 'Not a decision' },
          },
        ],
      },
    })

    const result = await service.createFeedback(
      'org_1',
      'prj_1',
      'plan_1',
      {
        revisionId: 'wrv_1',
        blockId: 'blk_paragraph',
        kind: 'decision',
        payload: { optionId: 'opt_1' },
      },
      'usr_human'
    )

    expect(result.error?.code).toBe('projects/invalid-request')
    expect(result.error?.param).toBe('blockId')
  })

  it('rejects decision feedback if the option does not exist on the decision block', async () => {
    mockRepo.findPlanRevision.mockResolvedValue({
      id: 'wrv_1',
      contentFormat: 'richdoc',
      contentJson: {
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_decision',
            type: 'decision',
            data: {
              title: 'Choice',
              content: 'Decide this',
              options: [
                { id: 'opt_a', label: 'Option A' },
                { id: 'opt_b', label: 'Option B' },
              ],
            },
          },
        ],
      },
    })

    const result = await service.createFeedback(
      'org_1',
      'prj_1',
      'plan_1',
      {
        revisionId: 'wrv_1',
        blockId: 'blk_decision',
        kind: 'decision',
        payload: { optionId: 'opt_nonexistent' },
      },
      'usr_human'
    )

    expect(result.error?.code).toBe('projects/invalid-request')
    expect(result.error?.param).toBe('payload')
  })

  it('accepts decision feedback when block and option match exactly', async () => {
    mockRepo.findPlanRevision.mockResolvedValue({
      id: 'wrv_1',
      contentFormat: 'richdoc',
      contentJson: {
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_decision',
            type: 'decision',
            data: {
              title: 'Choice',
              content: 'Decide this',
              options: [
                { id: 'opt_a', label: 'Option A' },
                { id: 'opt_b', label: 'Option B' },
              ],
            },
          },
        ],
      },
    })

    mockRepo.saveFeedback.mockImplementation(
      async (_tenantId, _planId, data) => ({
        id: 'pfb_new',
        tenantId: 'tnt_1',
        planId: 'plan_1',
        revisionId: data.revisionId,
        blockId: data.blockId,
        kind: data.kind,
        payload: data.payload,
        authorUserId: data.authorUserId,
        resolvedByRevisionId: null,
        createdAt: data.timestamp,
      })
    )

    const result = await service.createFeedback(
      'org_1',
      'prj_1',
      'plan_1',
      {
        revisionId: 'wrv_1',
        blockId: 'blk_decision',
        kind: 'decision',
        payload: { optionId: 'opt_a' },
      },
      'usr_human'
    )

    expect(result.error).toBeNull()
    expect(result.data?.kind).toBe('decision')
    expect(result.data?.payload).toEqual({ optionId: 'opt_a' })
    expect(result.data?.authorUserId).toBe('usr_human')
  })

  it('rejects a comment that violates the comment profile (e.g. heading)', async () => {
    mockRepo.findPlanRevision.mockResolvedValue({
      id: 'wrv_1',
      contentFormat: 'richdoc',
      contentJson: {
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_target',
            type: 'paragraph',
            data: { content: [{ type: 'text', text: 'Comment target' }] },
          },
        ],
      },
    })

    const invalidCommentPayload = {
      contentFormat: 'richdoc',
      content: {
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_heading',
            type: 'heading',
            data: {
              level: 1,
              content: [{ type: 'text', text: 'Heading not allowed' }],
            },
          },
        ],
      },
    }

    const result = await service.createFeedback(
      'org_1',
      'prj_1',
      'plan_1',
      {
        revisionId: 'wrv_1',
        blockId: 'blk_target',
        kind: 'comment',
        payload: invalidCommentPayload,
      },
      'usr_human'
    )

    expect(result.error?.code).toBe('projects/invalid-request')
    expect(result.error?.description).toContain('not allowed in comments')
  })

  it('accepts a valid rich comment adhering to comment profile', async () => {
    mockRepo.findPlanRevision.mockResolvedValue({
      id: 'wrv_1',
      contentFormat: 'richdoc',
      contentJson: {
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_target',
            type: 'paragraph',
            data: { content: [{ type: 'text', text: 'Target block' }] },
          },
        ],
      },
    })

    mockRepo.saveFeedback.mockImplementation(
      async (_tenantId, _planId, data) => ({
        id: 'pfb_comment_1',
        tenantId: 'tnt_1',
        planId: 'plan_1',
        revisionId: data.revisionId,
        blockId: data.blockId,
        kind: data.kind,
        payload: data.payload,
        authorUserId: data.authorUserId,
        resolvedByRevisionId: null,
        createdAt: data.timestamp,
      })
    )

    const validCommentPayload = {
      contentFormat: 'richdoc',
      content: {
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_para',
            type: 'paragraph',
            data: { content: [{ type: 'text', text: 'This looks good.' }] },
          },
        ],
      },
    }

    const result = await service.createFeedback(
      'org_1',
      'prj_1',
      'plan_1',
      {
        revisionId: 'wrv_1',
        blockId: 'blk_target',
        kind: 'comment',
        payload: validCommentPayload,
      },
      'usr_human'
    )

    expect(result.error).toBeNull()
    expect(result.data?.kind).toBe('comment')
    expect(result.data?.authorUserId).toBe('usr_human')
  })

  it('rejects feedback resolve when revision does not belong to the plan', async () => {
    mockRepo.findFeedbackById.mockResolvedValue({
      id: 'pfb_1',
      tenantId: 'tnt_1',
      planId: 'plan_1',
      revisionId: 'wrv_1',
      blockId: 'blk_1',
      kind: 'comment',
      payload: {},
      authorUserId: 'usr_1',
      resolvedByRevisionId: null,
      createdAt: 1700000000n,
    })

    // Revision lookup returns null because revision belongs to another plan or doesn't exist
    mockRepo.findPlanRevision.mockResolvedValue(null)

    const result = await service.resolveFeedback('org_1', 'prj_1', 'pfb_1', {
      revisionId: 'wrv_alien',
    })

    expect(result.error?.code).toBe('projects/invalid-request')
    expect(result.error?.param).toBe('revisionId')
    expect(result.error?.description).toContain('does not belong to the plan')
  })
})
