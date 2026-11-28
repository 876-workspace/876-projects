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
import { providers, setProvidersForTest } from '../../../providers/index.js'
import { generateId } from '../../../platform/ids.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'
import { createNumberedRun } from '../../delivery/delivery.repository.js'
import * as tenants from '../../tenants/index.js'

vi.mock('../../module-state/index.js', () => ({
  effectiveModules: async (_org: string, entitled: readonly string[]) => ({
    data: [...entitled],
    error: null,
  }),
}))

const { createProjectReadsRouter } = await import('../project-reads.routes.js')
const { createProjectsRouter } = await import('../projects.routes.js')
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
      otherTenantId = (await tenants.ensure(OTHER_ORG, { onboarding: true }))
        .data!.id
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
      tenantId = (await tenants.ensure(ORG, { onboarding: true })).data!.id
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
        '/v1/organizations/:organizationId/projects',
        createProjectsRouter()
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

    it('lists leadless and private non-member projects for an organization admin session', async () => {
      const leadlessId = generateId('project')
      const privateLeadlessId = generateId('project')
      await prisma.project.create({
        data: {
          id: leadlessId,
          tenantId,
          name: 'Unassigned Admin Visible',
          key: 'UAV',
          slug: 'uav',
          leadUserId: null,
          leadMembershipId: null,
          visibility: 'organization',
          status: 'active',
          ...stamp,
        },
      })
      await prisma.project.create({
        data: {
          id: privateLeadlessId,
          tenantId,
          name: 'Private Admin Visible',
          key: 'PAV',
          slug: 'pav',
          leadUserId: null,
          leadMembershipId: null,
          visibility: 'private',
          status: 'active',
          ...stamp,
        },
      })
      const previousProviders = {
        identity: providers.identity,
        entitlements: providers.entitlements,
      }
      setProvidersForTest({
        identity: {
          ...providers.identity,
          verifySessionToken: async (token) =>
            token === 'admin-session-token'
              ? {
                  userId: 'usr_non_member_admin',
                  organizationId: ORG,
                  realm: 'enterprise',
                }
              : null,
          resolveSessionAccess: async () => ({
            status: 'ok',
            access: {
              userId: 'usr_non_member_admin',
              organizationId: ORG,
              appId: 'app_projects',
              organizationRole: 'admin',
              memberType: 'member',
              modules: ['projects'],
              permissions: [
                'projects.view',
                'projects.create',
                'projects.edit',
              ],
            },
          }),
        },
        entitlements: {
          resolveModules: async (_organizationId, verified) => [
            ...(verified ?? ['projects']),
          ],
          resolveTeamEntitlements: async () => null,
        },
      })
      try {
        const headers = { authorization: 'Bearer admin-session-token' }
        const [portfolioRes, listRes] = await Promise.all([
          fetch(
            `${baseUrl}/v1/organizations/${ORG}/projects/portfolio?filters=${encodeURIComponent(JSON.stringify({ v: 1, status: ['all'] }))}`,
            { headers }
          ),
          fetch(`${baseUrl}/v1/organizations/${ORG}/projects`, { headers }),
        ])
        expect(portfolioRes.status).toBe(200)
        expect(listRes.status).toBe(200)
        const portfolioBody = (await portfolioRes.json()) as {
          data: unknown
          error: unknown
        }
        const listBody = (await listRes.json()) as {
          data: {
            data: Array<{
              id: string
              leadUserId: string | null
              memberCount: number
            }>
          }
          error: unknown
        }
        expect(portfolioBody.error).toBeNull()
        expect(listBody.error).toBeNull()
        const portfolio = projectPortfolioSchema.parse(portfolioBody.data)
        const leadlessPortfolioItem = portfolio.items.find(
          (item) => item.project.id === leadlessId
        )
        const privatePortfolioItem = portfolio.items.find(
          (item) => item.project.id === privateLeadlessId
        )
        expect(leadlessPortfolioItem).toBeDefined()
        expect(leadlessPortfolioItem?.project.leadUserId).toBeNull()
        expect(leadlessPortfolioItem?.memberUserIds).toEqual([])
        expect(privatePortfolioItem).toBeDefined()
        const leadlessListItem = listBody.data.data.find(
          (item) => item.id === leadlessId
        )
        const privateListItem = listBody.data.data.find(
          (item) => item.id === privateLeadlessId
        )
        expect(leadlessListItem).toMatchObject({
          id: leadlessId,
          leadUserId: null,
          memberCount: 0,
        })
        expect(privateListItem).toMatchObject({
          id: privateLeadlessId,
          leadUserId: null,
          memberCount: 0,
        })
      } finally {
        setProvidersForTest(previousProviders)
        await prisma.project.deleteMany({
          where: { id: { in: [leadlessId, privateLeadlessId] } },
        })
      }
    })
  }
)
