import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockPrisma = vi.hoisted(() => ({
  tenant: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
  },
  project: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
  },
  reconciliationObligation: {
    findMany: vi.fn(),
    count: vi.fn(),
    groupBy: vi.fn(),
  },
  docsPage: {
    groupBy: vi.fn(),
    findMany: vi.fn(),
    findFirst: vi.fn(),
  },
  docsPageLink: {
    findMany: vi.fn(),
  },
  run: {
    findMany: vi.fn(),
    count: vi.fn(),
    groupBy: vi.fn(),
  },
  issue: {
    findMany: vi.fn(),
    count: vi.fn(),
    groupBy: vi.fn(),
  },
  plan: {
    findMany: vi.fn(),
  },
  activityEvent: {
    findMany: vi.fn(),
  },
  workItemDevelopmentLink: {
    findMany: vi.fn(),
  },
  projectTeam: {
    findMany: vi.fn(),
  },
  projectMember: {
    findMany: vi.fn(),
  },
  statusUpdate: {
    groupBy: vi.fn(),
  },
  team: {
    findMany: vi.fn(),
  },
  projectCustomFieldValue: {
    findMany: vi.fn(),
  },
  workflowState: {
    findMany: vi.fn(),
  },
  $queryRaw: vi.fn(),
}))

const mockListActiveUnits = vi.hoisted(() => vi.fn())
const mockCountActiveUnitsByStatus = vi.hoisted(() => vi.fn())

vi.mock('../../../db/index.js', () => ({
  prisma: mockPrisma,
}))

vi.mock('../../docs/docs.progress.js', () => ({
  listActiveUnits: mockListActiveUnits,
  countActiveUnitsByStatus: mockCountActiveUnitsByStatus,
  unitReadinessFilter: (current: boolean) => [
    { publishedRevisionId: current ? { not: null } : null },
  ],
}))
vi.mock('../../docs/docs.policy.js', () => ({
  resolveDocsPolicy: vi.fn(async () => ({
    publishing: { requireReview: false },
  })),
}))
vi.mock('../../preferences/index.js', () => ({
  resolveForProject: vi.fn(async () => []),
}))

vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async (orgId: string) =>
    orgId === 'ten_1' ? { id: 'ten_1', organizationId: 'ten_1' } : null
  ),
}))

vi.mock('../../custom-fields/index.js', () => ({
  listCustomFieldValuesForProjects: vi.fn(async () => new Map()),
}))

import { getProjectDocsReadiness } from '../project-docs.service.js'
import { DOCS_READINESS_LABELS } from '@876/projects/docs-readiness'
import { getProjectProgressDrilldown } from '../project-progress.service.js'
import {
  decodeProjectActivityCursor,
  listProjectActivityUnion,
  normalizeActivityActorKind,
} from '../project-activity.js'
import { getProjectRunsRollup } from '../project-runs.service.js'
import {
  listPortfolioProjects,
  parsePortfolioFilters,
} from '../project-portfolio.service.js'

describe('P4 Project Execution Services', () => {
  const tenantId = 'ten_1'
  const projectId = 'prj_1'

  beforeEach(() => {
    vi.clearAllMocks()
    mockPrisma.project.findFirst.mockResolvedValue({
      id: projectId,
      tenant: { organizationId: 'org' },
    })
  })

  describe('getProjectDocsReadiness & drilldown parity', () => {
    it('matches getProjectProgressDrilldown counts for current and pending documentation', async () => {
      const obligations = [
        {
          id: 'obl_1',
          projectId,
          status: 'fulfilled',
          obligationKind: 'docs-update',
          targetRef: 'architecture',
          reason: 'Updated architecture diagram',
          updatedAt: 1700000100n,
          runId: 'run_1',
          issueId: 'iss_1',
        },
        {
          id: 'obl_2',
          projectId,
          status: 'pending',
          obligationKind: 'docs-update',
          targetRef: 'api/auth',
          reason: null,
          updatedAt: 1700000200n,
          runId: 'run_1',
          issueId: 'iss_1',
        },
      ]

      const activeUnits = [
        {
          projectId,
          pageId: 'doc_1',
          key: 'architecture',
          title: 'Architecture Overview',
          unitKind: 'page',
          anchor: null,
          status: 'draft',
          updatedAt: 1700000300,
        },
        {
          projectId,
          pageId: 'doc_2',
          key: 'api/auth',
          title: 'Auth API',
          unitKind: 'section',
          anchor: 'tokens',
          status: 'stale',
          updatedAt: 1700000400,
        },
        {
          projectId,
          pageId: 'doc_3',
          key: 'runbook',
          title: 'Operations Runbook',
          unitKind: 'page',
          anchor: null,
          status: 'stub',
          updatedAt: 1700000500,
        },
      ]

      mockPrisma.reconciliationObligation.findMany.mockImplementation(
        async (args: { where?: { status?: { in?: string[] } } }) => {
          const statuses = args?.where?.status?.in
          if (statuses) {
            return obligations.filter((o) => statuses.includes(o.status))
          }
          return obligations
        }
      )
      mockPrisma.reconciliationObligation.count.mockImplementation(
        async (args: { where?: { status?: { in?: string[] } } }) => {
          const statuses = args?.where?.status?.in
          if (statuses) {
            return obligations.filter((o) => statuses.includes(o.status)).length
          }
          return obligations.length
        }
      )
      mockListActiveUnits.mockImplementation(
        async (
          _tenantId: string,
          _projectId: string,
          unitFilter: Array<{ publishedRevisionId?: unknown }>
        ) => {
          const wantCurrent = unitFilter.some(
            (f) => f.publishedRevisionId !== null
          )
          const filtered = activeUnits.filter((u) => {
            const isCurrent = u.status === 'draft'
            return wantCurrent ? isCurrent : !isCurrent
          })
          return { rows: filtered, total: filtered.length }
        }
      )
      mockPrisma.$queryRaw.mockResolvedValue([
        {
          unitStatus: 'draft',
          hasPublishedContent: true,
          awaitingApproval: false,
          total: 1,
        },
        {
          unitStatus: 'stale',
          hasPublishedContent: true,
          awaitingApproval: false,
          total: 1,
        },
        {
          unitStatus: 'stub',
          hasPublishedContent: false,
          awaitingApproval: false,
          total: 1,
        },
      ])
      mockPrisma.reconciliationObligation.groupBy.mockImplementation(
        async () => {
          const counts = new Map<string, number>()
          for (const o of obligations)
            counts.set(o.status, (counts.get(o.status) ?? 0) + 1)
          return [...counts].map(([status, n]) => ({
            status,
            _count: { _all: n },
          }))
        }
      )
      mockPrisma.docsPage.findMany.mockResolvedValue([
        {
          id: 'doc_1',
          key: 'architecture',
          title: 'Architecture Overview',
          unitKind: 'page',
          unitStatus: 'draft',
          publishedRevisionId: 'rev_1',
          _count: { revisions: 0 },
          updatedAt: 1700000300n,
          entity: null,
          links: [
            {
              targetType: 'issue',
              targetId: 'iss_1',
              relation: 'documents',
            },
          ],
          revisions: [
            {
              id: 'rev_1',
              state: 'published',
              runId: 'run_1',
              executionId: 'agex_1',
              publicationEvidence: null,
            },
          ],
        },
        {
          id: 'doc_2',
          key: 'api/auth',
          title: 'Auth API',
          unitKind: 'section',
          unitStatus: 'stale',
          publishedRevisionId: 'rev_2',
          _count: { revisions: 0 },
          updatedAt: 1700000400n,
          entity: null,
          links: [],
          revisions: [],
        },
        {
          id: 'doc_3',
          key: 'runbook',
          title: 'Operations Runbook',
          unitKind: 'page',
          unitStatus: 'stub',
          publishedRevisionId: null,
          _count: { revisions: 0 },
          updatedAt: 1700000500n,
          entity: null,
          links: [],
          revisions: [],
        },
      ])
      mockPrisma.run.findMany.mockResolvedValue([
        {
          id: 'run_1',
          number: 1,
          title: 'Auth Run',
          issueId: 'iss_1',
          planId: 'pln_1',
          issue: { id: 'iss_1', identifier: 'PRJ-1', title: 'Auth Issue' },
          plan: { id: 'pln_1', title: 'Auth Plan' },
          executions: [
            {
              id: 'agex_1',
              reports: [
                {
                  id: 'rep_1',
                  title: 'Final Report',
                },
              ],
            },
          ],
        },
      ])
      mockPrisma.issue.findMany.mockResolvedValue([
        { id: 'iss_1', identifier: 'PRJ-1', title: 'Auth Issue' },
      ])
      mockPrisma.plan.findMany.mockResolvedValue([
        { id: 'pln_1', title: 'Auth Plan' },
      ])

      const [readiness, drilldownCurrent, drilldownPending] = await Promise.all(
        [
          getProjectDocsReadiness(tenantId, projectId),
          getProjectProgressDrilldown(
            tenantId,
            projectId,
            'documentation',
            'current'
          ),
          getProjectProgressDrilldown(
            tenantId,
            projectId,
            'documentation',
            'pending'
          ),
        ]
      )

      expect(readiness.error).toBeNull()
      expect(readiness.data!.counts.current).toBe(drilldownCurrent.data!.count)
      expect(readiness.data!.counts.pendingTotal).toBe(
        drilldownPending.data!.count
      )
      expect(readiness.data!.counts.current).toBe(2)
      expect(readiness.data!.counts.pendingTotal).toBe(3)

      expect(DOCS_READINESS_LABELS.current).toBe('Up to date')
      expect(DOCS_READINESS_LABELS['needs-update']).toBe('Out of date')
      expect(DOCS_READINESS_LABELS.missing).toBe('Not written')

      const obRow = readiness.data!.rows.find((i) => i.id === 'obl_1')
      expect(obRow?.provenance.issue?.identifier).toBe('PRJ-1')
      expect(obRow?.provenance.run?.number).toBe(1)
      expect(obRow?.provenance.report?.id).toBe('rep_1')
    })

    it('enforces tenant isolation when project does not belong to tenant', async () => {
      mockPrisma.project.findFirst.mockResolvedValue(null)
      const res = await getProjectDocsReadiness('ten_other', projectId)
      expect(res.error?.code).toBe('projects/project-not-found')
    })
  })

  describe('listProjectActivityUnion', () => {
    it('queries ActivityEvent union across Project, Issues, Plans, and Runs with cursor pagination and actor kinds', async () => {
      mockPrisma.issue.findMany.mockResolvedValue([
        { id: 'iss_1', identifier: 'PRJ-1', title: 'Issue 1' },
      ])
      mockPrisma.plan.findMany.mockResolvedValue([
        { id: 'pln_1', title: 'Primary Plan' },
      ])
      mockPrisma.run.findMany.mockResolvedValue([
        { id: 'run_1', number: 7, title: 'Run Seven' },
      ])
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        { id: 'act_3' },
        { id: 'act_2' },
        { id: 'act_1' },
      ])
      mockPrisma.activityEvent.findMany.mockResolvedValue([
        {
          id: 'act_3',
          ordinal: 30n,
          tenantId,
          entityType: 'run',
          entityId: 'run_1',
          eventType: 'run.completed',
          actorType: 'agent',
          actorId: 'agex_1',
          metadata: {},
          createdAt: 1700000300n,
        },
        {
          id: 'act_2',
          ordinal: 20n,
          tenantId,
          entityType: 'plan',
          entityId: 'pln_1',
          eventType: 'plan.updated',
          actorType: 'user',
          actorId: 'usr_1',
          metadata: {},
          createdAt: 1700000200n,
        },
        {
          id: 'act_1',
          ordinal: 10n,
          tenantId,
          entityType: 'project',
          entityId: projectId,
          eventType: 'project.updated',
          actorType: 'system',
          actorId: null,
          metadata: {},
          createdAt: 1700000100n,
        },
      ])

      const result = await listProjectActivityUnion(tenantId, projectId, {
        limit: 2,
      })

      expect(result.error).toBeNull()
      expect(result.data!.hasMore).toBe(true)
      expect(result.data!.items).toHaveLength(2)
      expect(result.data!.items[0]!.actorKind).toBe('agent')
      expect(result.data!.items[0]!.entityLabel).toContain('Run #7')
      expect(result.data!.items[1]!.actorKind).toBe('human')
      expect(result.data!.items[1]!.entityLabel).toBe('Primary Plan')

      const decoded = decodeProjectActivityCursor(result.data!.nextCursor!)
      expect(decoded).toEqual({
        createdAt: 1700000200n,
        id: 'act_2',
      })
      expect(normalizeActivityActorKind('user')).toBe('human')
      expect(normalizeActivityActorKind('agent')).toBe('agent')
      expect(normalizeActivityActorKind('automation')).toBe('system')
    })
  })

  describe('getProjectRunsRollup', () => {
    it('groups runs into needsAttention, active, and completed and filters by team/issue/agent', async () => {
      mockPrisma.run.findMany.mockResolvedValue([
        {
          id: 'run_fail',
          number: 1,
          title: 'Failed Run',
          status: 'failed',
          result: 'failed',
          summary: 'Tests failed',
          issueId: 'iss_1',
          startedAt: 1700000000n,
          completedAt: 1700000100n,
          createdAt: 1700000000n,
          updatedAt: 1700000100n,
          issue: {
            id: 'iss_1',
            identifier: 'PRJ-1',
            title: 'First issue',
            teamId: 'team_1',
            team: { id: 'team_1', key: 'ENG', name: 'Engineering' },
          },
          executions: [
            {
              id: 'agex_1',
              role: 'implementer',
              harnessKey: 'claude-code',
              modelKey: 'claude-sonnet',
              status: 'failed',
              startedAt: 1700000000n,
              finishedAt: 1700000100n,
              terminationReason: 'error',
            },
          ],
          verifications: [{ id: 'ver_1', name: 'unit', status: 'failed' }],
        },
        {
          id: 'run_active',
          number: 2,
          title: 'Active Run',
          status: 'implementing',
          result: null,
          summary: null,
          issueId: 'iss_2',
          startedAt: 1700000200n,
          completedAt: null,
          createdAt: 1700000200n,
          updatedAt: 1700000300n,
          issue: {
            id: 'iss_2',
            identifier: 'PRJ-2',
            title: 'Second issue',
            teamId: 'team_1',
            team: { id: 'team_1', key: 'ENG', name: 'Engineering' },
          },
          executions: [
            {
              id: 'agex_2',
              role: 'implementer',
              harnessKey: 'codex',
              modelKey: 'gpt-5',
              status: 'active',
              startedAt: 1700000200n,
              finishedAt: null,
              terminationReason: null,
            },
          ],
          verifications: [],
        },
      ])
      mockPrisma.workItemDevelopmentLink.findMany.mockResolvedValue([])

      const res = await getProjectRunsRollup(tenantId, projectId, {
        agent: 'codex',
      })
      expect(res.error).toBeNull()
      expect(res.data!.active).toHaveLength(1)
      expect(res.data!.needsAttention).toHaveLength(1)
      expect(res.data!.availableAgents).toEqual(['claude-code', 'codex'])
    })
  })

  describe('listPortfolioProjects', () => {
    it('validates portfolio filters and executes bulk roll-ups without per-row N+1', async () => {
      const invalid = parsePortfolioFilters({
        maxUpdateAgeDays: -5,
      })
      expect(invalid.error).not.toBeNull()

      mockPrisma.project.findMany.mockResolvedValue([
        {
          id: 'prj_1',
          tenantId,
          name: 'Alpha',
          key: 'ALP',
          slug: 'alpha',
          description: 'Alpha description',
          manualIdentity: null,
          detectedIdentity: null,
          identityObservation: null,
          leadUserId: 'usr_1',
          leadMembershipId: null,
          status: 'active',
          health: 'at-risk',
          priority: 'high',
          startDate: null,
          targetDate: 1710000000n,
          startDatePrecision: 'day',
          targetDatePrecision: 'day',
          revision: 1,
          nextIssueNumber: 2,
          customerId: 'cust_1',
          defaultWorkItemTypeId: null,
          position: 0,
          archivedAt: null,
          createdAt: 1700000000n,
          updatedAt: 1700000000n,
          _count: { members: 2 },
        },
      ])
      mockPrisma.team.findMany.mockResolvedValue([
        { id: 'team_1', key: 'ENG', name: 'Engineering' },
      ])
      mockPrisma.projectTeam.findMany.mockResolvedValue([
        {
          projectId: 'prj_1',
          teamId: 'team_1',
          role: 'lead',
          team: { key: 'ENG', name: 'Engineering' },
        },
      ])
      mockPrisma.projectMember.findMany.mockResolvedValue([
        { projectId: 'prj_1', userId: 'usr_1' },
      ])
      mockPrisma.statusUpdate.groupBy.mockResolvedValue([
        {
          subjectId: 'prj_1',
          _max: { publishedAt: 1700000500n, createdAt: 1700000500n },
        },
      ])
      mockPrisma.issue.groupBy.mockResolvedValue([
        {
          projectId: 'prj_1',
          workflowStateId: 'ws_1',
          estimate: null,
          _sum: { estimate: null },
          _count: { _all: 2 },
        },
      ])
      mockPrisma.workflowState.findMany.mockResolvedValue([
        { id: 'ws_1', category: 'started' },
      ])
      mockPrisma.run.groupBy.mockResolvedValue([
        { projectId: 'prj_1', status: 'implementing', _count: { _all: 1 } },
      ])
      mockPrisma.$queryRaw.mockResolvedValue([])
      mockPrisma.reconciliationObligation.groupBy.mockResolvedValue([])
      mockCountActiveUnitsByStatus.mockResolvedValue([])

      const res = await listPortfolioProjects('ten_1', {
        status: ['active'],
        blocked: true,
        activeRun: true,
      })

      expect(res.error).toBeNull()
      expect(res.data!.items).toHaveLength(1)
      expect(res.data!.items[0]!.project.name).toBe('Alpha')
      expect(res.data!.items[0]!.blockedIssueCount).toBe(2)
      expect(res.data!.items[0]!.progress.runs.active).toBe(1)
      expect(res.data!.items[0]!.lastUpdateAt).toBe(1700000500)
    })
  })
})
