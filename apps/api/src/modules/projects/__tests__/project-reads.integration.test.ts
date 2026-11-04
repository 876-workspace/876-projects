import express from 'express'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import {
  docsPageProvenanceSchema,
  issueTracesSchema,
  projectActivityUnionSchema,
  projectDocsReadinessSchema,
  projectPortfolioSchema,
} from '@876/projects/project-reads'

import { prisma } from '../../../db/index.js'
import { errorHandler } from '../../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import { generateId } from '../../../platform/ids.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../providers/core/service-auth/fake.js'
import { createNumberedRun } from '../../delivery/delivery.repository.js'
import * as tenants from '../../tenants/index.js'

vi.mock('../../module-state/index.js', () => ({
  effectiveModules: async (_org: string, entitled: readonly string[]) => ({
    data: [...entitled],
    error: null,
  }),
}))

const { createProjectReadsRouter } = await import('../project-reads.routes.js')
const { createIssueTracesRouter } =
  await import('../../issues/issue-traces.routes.js')

const ORG = 'org_project_reads'
const OTHER_ORG = 'org_project_reads_other'
const KEY = 'project-reads-key'
const NOW = Math.floor(Date.now() / 1000)
const stamp = { createdAt: BigInt(NOW), updatedAt: BigInt(NOW) }

/**
 * The route tests mock the services, so they cannot see a value that fails to
 * serialize or a response the SDK schema rejects. The web app parses these
 * responses with the same schemas, so these run real rows through both.
 */
describe.runIf(process.env.PROJECTS_PROJECT_DB_TESTS === '1')(
  'Project read routes in PostgreSQL',
  () => {
    let tenantId = ''
    let projectId = ''
    let otherTenantId = ''
    let otherProjectId = ''
    let issueId = ''
    let pageId = ''
    let baseUrl = ''
    let server: ReturnType<ReturnType<typeof express>['listen']>

    const read = async (path: string) => {
      const response = await fetch(
        `${baseUrl}/v1/organizations/${ORG}${path}`,
        {
          headers: { 'x-876-service-token': KEY },
        }
      )
      const body = (await response.json()) as {
        data: unknown
        error: unknown
      }
      expect(body.error).toBeNull()
      expect(response.status).toBe(200)
      return body.data
    }

    beforeAll(async () => {
      for (const organizationId of [ORG, OTHER_ORG])
        await prisma.tenant.deleteMany({ where: { organizationId } })
      otherTenantId = (await tenants.ensure(OTHER_ORG)).data!.id
      otherProjectId = generateId('project')
      await prisma.project.create({
        data: {
          id: otherProjectId,
          tenantId: otherTenantId,
          name: 'Other',
          key: 'OTH',
          slug: 'oth',
          ...stamp,
        },
      })
      tenantId = (await tenants.ensure(ORG)).data!.id
      const state = (await prisma.workflowState.findFirst({
        where: { tenantId, category: 'backlog' },
      }))!.id

      projectId = generateId('project')
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          name: 'Reads',
          key: 'RDS',
          slug: 'rds',
          targetDate: BigInt(NOW + 86_400),
          ...stamp,
        },
      })
      issueId = generateId('issue')
      await prisma.issue.create({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'RDS-1',
          title: 'Traced issue',
          status: 'backlog',
          workflowStateId: state,
          ...stamp,
        },
      })
      const entityId = generateId('softwareEntity')
      await prisma.softwareEntity.create({
        data: {
          id: entityId,
          tenantId,
          projectId,
          key: 'auth',
          name: 'Auth',
          kind: 'service',
          ...stamp,
        },
      })
      await prisma.softwareEntityLink.create({
        data: {
          id: generateId('softwareEntityLink'),
          tenantId,
          entityId,
          subjectType: 'issue',
          subjectId: issueId,
          relation: 'touched',
          createdAt: BigInt(NOW),
        },
      })
      pageId = generateId('docsPage')
      await prisma.docsPage.create({
        data: {
          id: pageId,
          tenantId,
          projectId,
          key: 'auth/overview',
          title: 'Auth overview',
          mode: 'reference',
          audience: 'developer',
          entityId,
          unitKind: 'service',
          unitStatus: 'verified',
          ...stamp,
        },
      })
      await prisma.docsPageLink.create({
        data: {
          id: generateId('docsPageLink'),
          tenantId,
          projectId,
          pageId,
          targetType: 'issue',
          targetId: issueId,
          relation: 'documents',
          createdAt: BigInt(NOW),
        },
      })
      await createNumberedRun({
        id: generateId('run'),
        tenantId,
        issueId,
        projectId,
        title: 'Run',
        status: 'planning',
        strategy: 'single',
        baseBranch: null,
        workingBranch: null,
        targets: [],
        sourceRef: null,
        createdByUserId: 'usr_1',
        planId: null,
        planRevisionId: null,
        harnessSessionId: null,
        executionPattern: null,
        baseRevision: null,
        result: null,
        completionSummary: null,
        ...stamp,
      } as never)
      await prisma.activityEvent.create({
        data: {
          id: generateId('activityEvent'),
          tenantId,
          actorType: 'user',
          actorId: 'usr_1',
          entityType: 'issue',
          entityId: issueId,
          eventType: 'issue.status_changed',
          metadata: { from: 'a', to: 'b' },
          createdAt: BigInt(NOW),
        },
      })

      const app = express()
      app.use(express.json())
      app.use(
        '/v1/organizations/:organizationId/projects',
        createProjectReadsRouter()
      )
      app.use(
        '/v1/organizations/:organizationId/issues',
        createIssueTracesRouter((_req, _res, next) => next())
      )
      app.use(errorHandler)
      server = app.listen(0)
      await new Promise<void>((resolve) => server.once('listening', resolve))
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('No port')
      baseUrl = `http://127.0.0.1:${address.port}`
    })

    beforeEach(() => {
      setServiceAuthenticatorForTests(
        createFakeServiceAuthenticator({
          [KEY]: fakePrincipal({ scopes: ['projects.platform.manage'] }),
        })
      )
    })

    afterEach(() => setServiceAuthenticatorForTests(null))

    afterAll(async () => {
      server?.close()
      for (const id of [tenantId, otherTenantId])
        if (id) {
          await prisma.teamAuditEvent.deleteMany({ where: { tenantId: id } })
          await prisma.tenant.delete({ where: { id } })
        }
    })

    it('serves the portfolio in the shape the SDK parses', async () => {
      const data = projectPortfolioSchema.parse(
        await read('/projects/portfolio')
      )
      const own = await prisma.project.findMany({
        where: { tenantId, archivedAt: null },
        select: { id: true },
      })
      const ids = data.items.map((item) => item.project.id)
      expect(ids).toContain(projectId)
      expect(ids).not.toContain(otherProjectId)
      expect([...ids].sort()).toEqual(own.map((row) => row.id).sort())
    })

    it('serves the activity union in the shape the SDK parses', async () => {
      const data = projectActivityUnionSchema.parse(
        await read(`/projects/${projectId}/activity-union?limit=10`)
      )
      expect(data.projectId).toBe(projectId)
    })

    it('serves docs readiness by Project key in the shape the SDK parses', async () => {
      const data = projectDocsReadinessSchema.parse(
        await read('/projects/RDS/docs-readiness')
      )
      expect(data.projectId).toBe(projectId)
      expect(data.rows.length).toBeGreaterThan(0)
    })

    it('serves docs page provenance in the shape the SDK parses', async () => {
      const data = docsPageProvenanceSchema.parse(
        await read(`/projects/${projectId}/docs-provenance/${pageId}`)
      )
      expect(data.projectId).toBe(projectId)
      expect(data.entity?.key).toBe('auth')
    })

    it('serves Issue traces in the shape the SDK parses', async () => {
      const data = issueTracesSchema.parse(await read('/issues/RDS-1/traces'))
      expect(data.entityLinks.map((link) => link.entity.key)).toEqual(['auth'])
      expect(data.docLinks.map((link) => link.page.key)).toEqual([
        'auth/overview',
      ])
      expect(data.runs).toHaveLength(1)
    })
  }
)
