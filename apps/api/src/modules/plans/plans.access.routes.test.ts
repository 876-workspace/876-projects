import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { errorHandler } from '../../http/error-handler.js'

const mocks = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  projectFindFirst: vi.fn(),
  memberFindMany: vi.fn(),
  exportPlan: vi.fn(),
  mayExport: vi.fn(async (_req: Request, _res: Response) => true),
  history: vi.fn(),
  listPlanDocuments: vi.fn(),
  describeExhibits: vi.fn(),
  resolveFeedback: vi.fn(),
  resolvePlanById: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({
  prisma: {
    project: { findFirst: mocks.projectFindFirst },
    projectMember: { findMany: mocks.memberFindMany },
    projectTeam: { findMany: vi.fn(async () => []) },
  },
}))
vi.mock('../tenants/export-policy.js', () => ({ requireWorkspaceExport: mocks.mayExport }))
vi.mock('../tenants/index.js', () => ({ resolveTenant: mocks.resolveTenant }))
vi.mock('../projects/index.js', () => ({
  resolveProject: mocks.resolveProject,
}))
vi.mock('../delivery/delivery.decision-approval.js', () => ({
  isAgentCaller: () => false,
}))
vi.mock('../../http/internal-auth.js', () => ({
  requireInternalKey: (req: Request, res: Response, next: NextFunction) => {
    res.locals.projectsAuth = { userId: null, role: 'service' }
    const user = req.header('x-test-person')
    if (user)
      res.locals.session = {
        userId: user,
        organizationId: 'org_1',
        membershipId: `mem_${user}`,
        organizationRole: 'staff',
        memberType: 'member',
        permissions: [],
        modules: [],
      }
    next()
  },
}))
vi.mock('../../http/session-auth.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../http/session-auth.js')>()),
  requireInternalKeyOrSession:
    () => (req: Request, res: Response, next: NextFunction) => {
      res.locals.projectsAuth = { userId: null, role: 'service' }
      const user = req.header('x-test-person')
      if (user)
        res.locals.session = {
          userId: user,
          organizationId: 'org_1',
          membershipId: `mem_${user}`,
          organizationRole: 'staff',
          memberType: 'member',
          permissions: [],
          modules: [],
        }
      next()
    },
}))
vi.mock('../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))
vi.mock('./plans.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./plans.service.js')>()),
  history: mocks.history,
  exportPlan: mocks.exportPlan,
  listPlanDocuments: mocks.listPlanDocuments,
  describeExhibits: mocks.describeExhibits,
  resolveFeedback: mocks.resolveFeedback,
}))
vi.mock('./plans.reads.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./plans.reads.js')>()),
  resolvePlanById: mocks.resolvePlanById,
}))

import { createPlanDocumentsRouter, createPlansRouter } from './plans.routes.js'

const url = '/v1/organizations/org_1/projects/prj_private/plans/plan_1/history'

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

beforeEach(() => {
  vi.clearAllMocks()
  mocks.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.resolveProject.mockResolvedValue({ id: 'prj_private', key: 'PRV', visibility: 'private' })
  mocks.projectFindFirst.mockResolvedValue({
    id: 'prj_private',
    tenantId: 'ten_1',
    visibility: 'private',
  })
  mocks.memberFindMany.mockResolvedValue([])
  mocks.history.mockResolvedValue({ data: [], error: null })
})

describe('Plan routes respect private projects', () => {
  it('shows a private project Plan to a member and hides it from others', async () => {
    const hidden = await request(app()).get(url).set('x-test-person', 'usr_out')
    expect(hidden.status).toBe(404)
    expect(mocks.history).not.toHaveBeenCalled()

    mocks.memberFindMany.mockResolvedValue([{ role: 'viewer' }])
    const shown = await request(app()).get(url).set('x-test-person', 'usr_in')
    expect(shown.status).toBe(200)
  })
})

describe('every Plan route is guarded', () => {
  const feedbackUrl =
    '/v1/organizations/org_1/projects/prj_private/plans/feedback/fb_1/resolve'
  const exhibitsUrl =
    '/v1/organizations/org_1/projects/prj_private/plans/-/exhibits/describe'
  const docsUrl = '/v1/organizations/org_1/plans/plan_1/documents'

  beforeEach(() => {
    mocks.resolvePlanById.mockResolvedValue({
      id: 'plan_1',
      projectId: 'prj_private',
    })
    mocks.listPlanDocuments.mockResolvedValue({ data: [], error: null })
    mocks.describeExhibits.mockResolvedValue({ data: [], error: null })
    mocks.resolveFeedback.mockResolvedValue({ data: {}, error: null })
  })

  it('hides feedback resolution on a private project from a non-member', async () => {
    const res = await request(app())
      .post(feedbackUrl)
      .set('x-test-person', 'usr_out')
      .send({})
    expect(res.status).toBe(404)
    expect(mocks.resolveFeedback).not.toHaveBeenCalled()
  })

  it('refuses a viewer on feedback resolution but lets a viewer describe exhibits (a read)', async () => {
    mocks.memberFindMany.mockResolvedValue([{ role: 'viewer' }])
    const resolve = await request(app())
      .post(feedbackUrl)
      .set('x-test-person', 'usr_view')
      .send({})
    expect(resolve.status).toBe(403)
    const exhibits = await request(app())
      .post(exhibitsUrl)
      .set('x-test-person', 'usr_view')
      .send({ ids: ['x'] })
    expect(exhibits.status).toBe(200)
  })

  it('retains private Project access and blocks Plan export when the workspace forbids it', async () => {
    const exportUrl = '/v1/organizations/org_1/projects/prj_private/plans/plan_1/export'
    expect((await request(app()).get(exportUrl).set('x-test-person', 'usr_out')).status).toBe(404)
    expect(mocks.mayExport).not.toHaveBeenCalled()
    mocks.memberFindMany.mockResolvedValue([{ role: 'viewer' }])
    mocks.mayExport.mockImplementationOnce(async (_req, res) => {
      res.sendStatus(403)
      return false
    })
    expect((await request(app()).get(exportUrl).set('x-test-person', 'usr_view')).status).toBe(403)
    expect(mocks.exportPlan).not.toHaveBeenCalled()
  })

  it('guards plan documents (no :projectId) through the plan, and fails closed when the plan is unknown', async () => {
    const hidden = await request(app())
      .get(docsUrl)
      .set('x-test-person', 'usr_out')
    expect(hidden.status).toBe(404)
    expect(mocks.listPlanDocuments).not.toHaveBeenCalled()

    mocks.memberFindMany.mockResolvedValue([{ role: 'viewer' }])
    const member = await request(app())
      .get(docsUrl)
      .set('x-test-person', 'usr_in')
    expect(member.status).toBe(200)

    mocks.resolvePlanById.mockResolvedValue(null)
    const unknown = await request(app())
      .get(docsUrl)
      .set('x-test-person', 'usr_in')
    expect(unknown.status).toBe(404)
  })
})
