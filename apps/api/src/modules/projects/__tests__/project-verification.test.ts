import { describe, expect, it, vi, beforeEach } from 'vitest'

const mockPrisma = vi.hoisted(() => ({
  project: {
    findFirst: vi.fn(),
  },
  issueAcceptanceCriterion: {
    groupBy: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
  },
  verification: {
    groupBy: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
  },
  run: {
    findMany: vi.fn(),
    count: vi.fn(),
  },
  issue: {
    findMany: vi.fn(),
    count: vi.fn(),
  },
  reconciliationObligation: {
    findMany: vi.fn(),
    count: vi.fn(),
  },
}))

vi.mock('../../../db/index.js', () => ({
  prisma: mockPrisma,
}))

import { getProjectVerificationRollup } from '../project-verification.service.js'
import { getProjectProgressDrilldown } from '../project-progress.service.js'

describe('getProjectVerificationRollup', () => {
  const tenantId = 'ten_1'
  const projectId = 'proj_1'

  beforeEach(() => {
    vi.clearAllMocks()
    mockPrisma.project.findFirst.mockResolvedValue({ id: projectId })
  })

  it('matches getProjectProgressDrilldown counts for verified, pending, and failed', async () => {
    // 2 verified criteria (1 passed, 1 waived), 1 pending, 1 failed
    const mockCriteria = [
      {
        id: 'crit_1',
        description: 'Criterion 1',
        status: 'passed',
        updatedAt: 1700000000n,
        issue: {
          id: 'iss_1',
          identifier: 'PROJ-1',
          title: 'Issue 1',
          runs: [
            { id: 'run_1', number: 1, title: 'Run 1', status: 'completed' },
          ],
        },
      },
      {
        id: 'crit_2',
        description: 'Criterion 2',
        status: 'waived',
        updatedAt: 1700000000n,
        issue: {
          id: 'iss_1',
          identifier: 'PROJ-1',
          title: 'Issue 1',
          runs: [],
        },
      },
      {
        id: 'crit_3',
        description: 'Criterion 3',
        status: 'pending',
        updatedAt: 1700000000n,
        issue: {
          id: 'iss_2',
          identifier: 'PROJ-2',
          title: 'Issue 2',
          runs: [],
        },
      },
      {
        id: 'crit_4',
        description: 'Criterion 4',
        status: 'failed',
        updatedAt: 1700000000n,
        issue: {
          id: 'iss_2',
          identifier: 'PROJ-2',
          title: 'Issue 2',
          runs: [],
        },
      },
    ]

    // 1 verified check (passed), 2 pending checks, 1 failed check
    const mockChecks = [
      {
        id: 'chk_1',
        name: 'Unit tests',
        status: 'passed',
        kind: 'vitest',
        evidenceProvenance: 'github',
        externalUrl: 'https://github.com/org/repo/actions/runs/123',
        command: 'pnpm test',
        durationMs: 4200,
        updatedAt: 1700000000n,
        run: {
          id: 'run_1',
          number: 1,
          title: 'Run 1',
          status: 'completed',
          issue: { id: 'iss_1', identifier: 'PROJ-1', title: 'Issue 1' },
        },
      },
      {
        id: 'chk_2',
        name: 'Lint check',
        status: 'pending',
        kind: 'eslint',
        evidenceProvenance: null,
        externalUrl: null,
        command: 'pnpm lint',
        durationMs: null,
        updatedAt: 1700000000n,
        run: {
          id: 'run_1',
          number: 1,
          title: 'Run 1',
          status: 'running',
          issue: { id: 'iss_1', identifier: 'PROJ-1', title: 'Issue 1' },
        },
      },
      {
        id: 'chk_3',
        name: 'Build check',
        status: 'pending',
        kind: 'build',
        evidenceProvenance: null,
        externalUrl: null,
        command: 'pnpm build',
        durationMs: null,
        updatedAt: 1700000000n,
        run: {
          id: 'run_1',
          number: 1,
          title: 'Run 1',
          status: 'running',
          issue: { id: 'iss_1', identifier: 'PROJ-1', title: 'Issue 1' },
        },
      },
      {
        id: 'chk_4',
        name: 'E2E check',
        status: 'failed',
        kind: 'playwright',
        evidenceProvenance: 'github',
        externalUrl: 'https://github.com/org/repo/actions/runs/124',
        command: 'pnpm e2e',
        durationMs: 12000,
        updatedAt: 1700000000n,
        run: {
          id: 'run_1',
          number: 1,
          title: 'Run 1',
          status: 'failed',
          issue: { id: 'iss_1', identifier: 'PROJ-1', title: 'Issue 1' },
        },
      },
    ]

    mockPrisma.issueAcceptanceCriterion.findMany.mockImplementation(
      async (args: any) => {
        const statuses = args?.where?.status?.in
        if (statuses) {
          return mockCriteria.filter((c) => statuses.includes(c.status))
        }
        return mockCriteria
      }
    )
    mockPrisma.issueAcceptanceCriterion.count.mockImplementation(
      async (args: any) => {
        const statuses = args?.where?.status?.in
        if (statuses) {
          return mockCriteria.filter((c) => statuses.includes(c.status)).length
        }
        return mockCriteria.length
      }
    )

    const grouped = (rows: Array<{ status: string }>) => async () => {
      const counts = new Map<string, number>()
      for (const row of rows)
        counts.set(row.status, (counts.get(row.status) ?? 0) + 1)
      return [...counts].map(([status, n]) => ({ status, _count: { _all: n } }))
    }
    mockPrisma.issueAcceptanceCriterion.groupBy.mockImplementation(
      grouped(mockCriteria)
    )
    mockPrisma.verification.groupBy.mockImplementation(grouped(mockChecks))

    mockPrisma.verification.findMany.mockImplementation(async (args: any) => {
      const statuses = args?.where?.status?.in
      if (statuses) {
        return mockChecks.filter((c) => statuses.includes(c.status))
      }
      return mockChecks
    })
    mockPrisma.verification.count.mockImplementation(async (args: any) => {
      const statuses = args?.where?.status?.in
      if (statuses) {
        return mockChecks.filter((c) => statuses.includes(c.status)).length
      }
      return mockChecks.length
    })

    const rollup = await getProjectVerificationRollup(tenantId, projectId)
    expect(rollup.error).toBeNull()
    expect(rollup.data).not.toBeNull()

    // Query drilldown for each bucket
    const [drilldownVerified, drilldownPending, drilldownFailed] =
      await Promise.all([
        getProjectProgressDrilldown(
          tenantId,
          projectId,
          'verification',
          'verified'
        ),
        getProjectProgressDrilldown(
          tenantId,
          projectId,
          'verification',
          'pending'
        ),
        getProjectProgressDrilldown(
          tenantId,
          projectId,
          'verification',
          'failed'
        ),
      ])

    // Verified: 2 criteria (passed + waived) + 1 check (passed) = 3
    expect(rollup.data!.counts.verified).toBe(3)
    expect(drilldownVerified.data!.count).toBe(3)
    expect(rollup.data!.counts.verified).toBe(drilldownVerified.data!.count)

    // Pending: 1 criterion + 2 checks = 3
    expect(rollup.data!.counts.pending).toBe(3)
    expect(drilldownPending.data!.count).toBe(3)
    expect(rollup.data!.counts.pending).toBe(drilldownPending.data!.count)

    // Failed: 1 criterion + 1 check = 2
    expect(rollup.data!.counts.failed).toBe(2)
    expect(drilldownFailed.data!.count).toBe(2)
    expect(rollup.data!.counts.failed).toBe(drilldownFailed.data!.count)

    // Waived count: 1 criterion
    expect(rollup.data!.counts.waived).toBe(1)

    // Check trace links
    const checkRow = rollup.data!.rows.find((r) => r.id === 'chk_1')
    expect(checkRow).toBeDefined()
    expect(checkRow!.isGitHubEvidence).toBe(true)
    expect(checkRow!.issue?.identifier).toBe('PROJ-1')
    expect(checkRow!.run?.number).toBe(1)
    expect(checkRow!.check?.name).toBe('Unit tests')
  })

  it('returns project-not-found error when project does not exist', async () => {
    mockPrisma.project.findFirst.mockResolvedValue(null)
    const rollup = await getProjectVerificationRollup(tenantId, 'non-existent')
    expect(rollup.error).not.toBeNull()
    expect(rollup.error?.code).toBe('projects/project-not-found')
  })
})
