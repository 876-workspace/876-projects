import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { RunTask } from '@876/projects/contracts'
import { executionReviewSubmitSchema } from '@876/projects/reviews'
import type {
  ExecutionReviewRow,
  FindingRemediationRow,
  ListFindingsFilters,
  ReportClassificationRow,
  ReviewFindingRow,
} from './reviews.repository.js'

const reviewsStore: ExecutionReviewRow[] = []
const findingsStore: ReviewFindingRow[] = []
const remediationsStore: FindingRemediationRow[] = []
const tasksStore: RunTask[] = []
const attemptsStore: {
  id: string
  tenantId: string
  taskId: string
  runId: string
  executionId: string | null
  attemptNumber: number
  status: string
}[] = []

type MockExecution = {
  id: string
  tenantId: string
  runId?: string
  assignedIssueId?: string | null
  briefId: string | null
  taskId?: string | null
  role?: string
  modelKey?: string | null
  harnessKey?: string | null
  reasoningEffort?: string | null
}

type MockBrief = {
  id: string
  tenantId: string
  runId?: string
  issueId?: string
  bodyMarkdown: string
}

type MockRun = {
  id: string
  tenantId: string
  issueId: string
}

type MockReport = {
  id: string
  tenantId: string
  executionId: string
  result: string | null
  status: string
}

let mockExecution: MockExecution | null = null
let mockBrief: MockBrief | null = null
const executionsStore: MockExecution[] = []
const runsStore: MockRun[] = []
const reportsStore: MockReport[] = []
const verificationIds = new Set<string>()
/** Executions that exist but are not otherwise modelled in a test. */
const fixerExecutionIds = new Set(['agex_fix', 'agex_fix_1', 'agex_fix_2'])
const runExecutions: { runId: string; model: string; id: string }[] = []

function findExecution(tenantId: string, id: string): MockExecution | null {
  if (
    mockExecution &&
    mockExecution.tenantId === tenantId &&
    mockExecution.id === id
  ) {
    return mockExecution
  }
  const stored = executionsStore.find(
    (e) => e.tenantId === tenantId && e.id === id
  )
  if (stored) return stored
  return fixerExecutionIds.has(id)
    ? { id, tenantId, runId: 'imprun_1', briefId: null }
    : null
}

function attachRemediations(f: ReviewFindingRow) {
  return {
    ...f,
    remediations: remediationsStore.filter(
      (r) => r.tenantId === f.tenantId && r.findingId === f.id
    ),
  }
}

vi.mock('../delivery/delivery.service.js', () => ({
  resolveEnabledTenant: vi.fn(async (organizationId: string) => {
    if (organizationId === 'disabled_org') {
      return { data: null, error: { code: 'projects/delivery-disabled' } }
    }
    return { data: { id: 'tenant_1' }, error: null }
  }),
}))

vi.mock('../delivery/delivery.review-source.js', () => ({
  retrieveVerificationForReview: vi.fn(async (tenantId: string, id: string) =>
    tenantId === 'tenant_1' && verificationIds.has(id) ? { id } : null
  ),
  listExecutionIdsForFindings: vi.fn(
    async (_tenantId: string, filter: { runId?: string; model?: string }) =>
      runExecutions
        .filter(
          (e) =>
            (!filter.runId || e.runId === filter.runId) &&
            (!filter.model || e.model === filter.model)
        )
        .map((e) => e.id)
  ),
  retrieveExecutionForReview: vi.fn(async (tenantId: string, id: string) => {
    return findExecution(tenantId, id)
  }),
  retrieveBriefForReview: vi.fn(async (tenantId: string, id: string) => {
    if (mockBrief && mockBrief.tenantId === tenantId && mockBrief.id === id) {
      return mockBrief
    }
    return null
  }),
  retrieveRunForReview: vi.fn(async (tenantId: string, id: string) => {
    return runsStore.find((r) => r.tenantId === tenantId && r.id === id) ?? null
  }),
}))

vi.mock('../run-tasks/index.js', () => ({
  createTask: vi.fn(
    async (
      _organizationId: string,
      issueId: string,
      body: {
        title: string
        description?: string
        planId?: string | null
        taskClass?: RunTask['taskClass']
        origin?: RunTask['origin']
        assignedExecutionId?: string | null
        createdByUserId?: string | null
        createdByExecutionId?: string | null
      }
    ) => {
      const task: RunTask = {
        object: 'projects.run-task',
        id: `itask_${tasksStore.length + 1}`,
        tenantId: 'tenant_1',
        projectId: 'prj_1',
        issueId,
        planId: body.planId ?? null,
        goalKey: null,
        parentTaskId: null,
        key: null,
        title: body.title,
        description: body.description ?? '',
        content: null,
        activeForm: null,
        taskClass: body.taskClass ?? null,
        status: 'pending',
        position: tasksStore.length,
        priority: 'none',
        origin: body.origin ?? 'projects',
        revision: 1,
        sourceRef: null,
        createdByUserId: body.createdByUserId ?? null,
        createdByExecutionId: body.createdByExecutionId ?? null,
        assignedExecutionId: body.assignedExecutionId ?? null,
        blockingReason: null,
        startedAt: null,
        completedAt: null,
        canceledAt: null,
        runAttempt: null,
        createdAt: 1700000000,
        updatedAt: 1700000000,
      }
      tasksStore.push(task)
      return { data: task, error: null }
    }
  ),
  deleteTask: vi.fn(async (_organizationId: string, taskId: string) => ({
    data: { id: taskId, deleted: true },
    error: null,
  })),
  retrieveTask: vi.fn(async (_organizationId: string, taskId: string) => {
    const task = tasksStore.find((t) => t.id === taskId)
    if (!task) {
      return { data: null, error: { code: 'projects/run-task-not-found' } }
    }
    return { data: task, error: null }
  }),
}))

vi.mock('./reviews.repository.js', () => ({
  createReviewWithFindings: vi.fn(
    async (
      review: ExecutionReviewRow,
      findings: ReviewFindingRow[],
      remediations: FindingRemediationRow[] = []
    ) => {
      reviewsStore.push({ ...review })
      remediationsStore.push(...remediations.map((r) => ({ ...r })))
      const createdFindings = findings.map((f) => ({ ...f }))
      findingsStore.push(...createdFindings)
      return {
        review: { ...review },
        findings: createdFindings.map(attachRemediations),
      }
    }
  ),
  retrieveReviewBySourceRef: vi.fn(
    async (tenantId: string, sourceRef: string) => {
      const rev = reviewsStore.find(
        (r) => r.tenantId === tenantId && r.sourceRef === sourceRef
      )
      if (!rev) return null
      const findings = findingsStore
        .filter((f) => f.reviewId === rev.id)
        .sort((a, b) => a.position - b.position)
        .map(attachRemediations)
      return {
        review: rev,
        findings,
      }
    }
  ),
  listReviewsForExecution: vi.fn(
    async (tenantId: string, executionId: string) => {
      return reviewsStore.filter(
        (r) => r.tenantId === tenantId && r.executionId === executionId
      )
    }
  ),
  retrieveFinding: vi.fn(async (tenantId: string, id: string) => {
    const found =
      findingsStore.find((f) => f.tenantId === tenantId && f.id === id) ?? null
    return found ? attachRemediations(found) : null
  }),
  listFindings: vi.fn(
    async (tenantId: string, filters: ListFindingsFilters = {}) => {
      return findingsStore
        .filter((f) => {
          if (f.tenantId !== tenantId) return false
          if (filters.executionId && f.executionId !== filters.executionId)
            return false
          if (filters.briefId && f.briefId !== filters.briefId) return false
          if (filters.status && f.status !== filters.status) return false
          if (filters.severity && f.severity !== filters.severity) return false
          if (filters.category && f.category !== filters.category) return false
          return true
        })
        .map(attachRemediations)
    }
  ),
  createRemediations: vi.fn(async (remediations: FindingRemediationRow[]) => {
    const created = remediations.map((r) => ({ ...r }))
    remediationsStore.push(...created)
    return created
  }),
  updateFindingWithRemediation: vi.fn(
    async (
      tenantId: string,
      findingId: string,
      patch: {
        status: string
        dismissReason?: string | null
        updatedAt: bigint
        updatedByUserId: string | null
        updatedByExecutionId: string | null
      },
      remediation: FindingRemediationRow
    ) => {
      const finding = findingsStore.find(
        (f) => f.tenantId === tenantId && f.id === findingId
      )
      if (!finding) throw new Error('Finding not found')
      finding.status = patch.status
      finding.updatedAt = patch.updatedAt
      if (patch.dismissReason !== undefined) {
        finding.dismissReason = patch.dismissReason
      }
      remediationsStore.push({ ...remediation })
      return attachRemediations(finding)
    }
  ),
  listFindingsForCorrection: vi.fn(
    async (tenantId: string, correctionTaskId: string) => {
      const findingIds = new Set(
        remediationsStore
          .filter(
            (r) =>
              r.tenantId === tenantId && r.correctionTaskId === correctionTaskId
          )
          .map((r) => r.findingId)
      )
      return findingsStore
        .filter((f) => f.tenantId === tenantId && findingIds.has(f.id))
        .map(attachRemediations)
    }
  ),
  bindExecutionToCorrectionTask: vi.fn(
    async (params: {
      tenantId: string
      executionId: string
      runId: string
      correctionTaskId: string
      nowSec: bigint
      remediations: FindingRemediationRow[]
    }) => {
      const exec = findExecution(params.tenantId, params.executionId)
      if (exec) exec.taskId = params.correctionTaskId
      const task = tasksStore.find((t) => t.id === params.correctionTaskId)
      if (task) task.assignedExecutionId = params.executionId
      const priorAttempts = attemptsStore.filter(
        (a) =>
          a.tenantId === params.tenantId &&
          a.taskId === params.correctionTaskId &&
          a.runId === params.runId
      )
      const attempt = {
        id: `itaskatt_${attemptsStore.length + 1}`,
        tenantId: params.tenantId,
        taskId: params.correctionTaskId,
        runId: params.runId,
        executionId: params.executionId,
        attemptNumber: priorAttempts.length + 1,
        status: 'in-progress',
        startedAt: params.nowSec,
        completedAt: null,
        failureReason: null,
        createdAt: params.nowSec,
        updatedAt: params.nowSec,
      }
      attemptsStore.push(attempt)
      const createdRemediations = params.remediations.map((r) => ({ ...r }))
      remediationsStore.push(...createdRemediations)
      return { attempt, remediations: createdRemediations }
    }
  ),
  retrieveReportForClassification: vi.fn(
    async (tenantId: string, reportId: string) => {
      const report = reportsStore.find(
        (r) => r.tenantId === tenantId && r.id === reportId
      )
      if (!report) return null
      const exec = findExecution(tenantId, report.executionId)
      if (!exec) return null
      const task = exec.taskId
        ? (tasksStore.find((t) => t.id === exec.taskId) ?? null)
        : null
      const row: ReportClassificationRow = {
        id: report.id,
        tenantId: report.tenantId,
        executionId: report.executionId,
        execution: {
          id: exec.id,
          role: exec.role ?? 'implementer',
          briefId: exec.briefId,
          taskId: exec.taskId ?? null,
          modelKey: exec.modelKey ?? null,
          rawModelIdentifier: null,
          harnessKey: exec.harnessKey ?? null,
          reasoningEffort: exec.reasoningEffort ?? null,
          rawReasoningEffort: null,
          task: task ? { id: task.id, taskClass: task.taskClass } : null,
        },
      }
      return row
    }
  ),
}))

import * as repository from './reviews.repository.js'
import * as service from './reviews.service.js'
import * as runTasks from '../run-tasks/index.js'

describe('reviews.service', () => {
  beforeEach(() => {
    reviewsStore.length = 0
    findingsStore.length = 0
    remediationsStore.length = 0
    tasksStore.length = 0
    attemptsStore.length = 0
    executionsStore.length = 0
    runsStore.length = 0
    reportsStore.length = 0
    runExecutions.length = 0
    verificationIds.clear()
    verificationIds.add('verchk_1')
    verificationIds.add('verchk_final')
    runsStore.push({
      id: 'imprun_1',
      tenantId: 'tenant_1',
      issueId: 'iss_1',
    })
    mockExecution = {
      id: 'agex_123',
      tenantId: 'tenant_1',
      runId: 'imprun_1',
      assignedIssueId: 'iss_1',
      briefId: 'impbrf_456',
      taskId: null,
      role: 'implementer',
      modelKey: 'gemini-2.5-pro',
      harnessKey: 'agy',
      reasoningEffort: 'high',
    }
    mockBrief = {
      id: 'impbrf_456',
      tenantId: 'tenant_1',
      runId: 'imprun_1',
      issueId: 'iss_1',
      bodyMarkdown: '# Test Brief\nDo some work.',
    }
    vi.clearAllMocks()
  })

  // 1. Submit with two findings creates one review and two findings with positions 0 and 1 and the Execution's briefId.
  it('1. submit with two findings creates one review and two findings with positions 0 and 1 and the Execution briefId', async () => {
    const result = await service.submitExecutionReview(
      'org_1',
      { userId: 'usr_1', executionId: 'agex_reviewer' },
      executionReviewSubmitSchema.parse({
        execution: 'agex_123',
        verdict: 'changes_requested',
        summary: 'Issues found',
        findings: [
          {
            title: 'First issue',
            description: 'Missing error handler',
            category: 'incorrect-implementation',
            severity: 'minor',
          },
          {
            title: 'Second issue',
            description: 'Missing tests',
            category: 'missing-test',
            severity: 'suggestion',
          },
        ],
      })
    )

    expect(result.error).toBeNull()
    expect(result.data).toBeDefined()
    expect(reviewsStore).toHaveLength(1)
    expect(findingsStore).toHaveLength(2)

    const { review, findings } = result.data!
    expect(review.executionId).toBe('agex_123')
    expect(review.verdict).toBe('changes_requested')

    expect(findings[0].position).toBe(0)
    expect(findings[0].briefId).toBe('impbrf_456')
    expect(findings[0].title).toBe('First issue')

    expect(findings[1].position).toBe(1)
    expect(findings[1].briefId).toBe('impbrf_456')
    expect(findings[1].title).toBe('Second issue')
  })

  // 2. Submit with zero findings and accepted creates a review only.
  it('2. submit with zero findings and accepted creates a review only', async () => {
    const result = await service.submitExecutionReview(
      'org_1',
      { userId: 'usr_1', executionId: 'agex_reviewer' },
      executionReviewSubmitSchema.parse({
        execution: 'agex_123',
        verdict: 'accepted',
        summary: 'All good',
        findings: [],
      })
    )

    expect(result.error).toBeNull()
    expect(reviewsStore).toHaveLength(1)
    expect(findingsStore).toHaveLength(0)
    expect(result.data?.review.verdict).toBe('accepted')
    expect(result.data?.findings).toHaveLength(0)
  })

  // 3. Same sourceRef twice returns the first review; the table counts stay 1 and 2.
  it('3. same sourceRef twice returns the first review; table counts stay 1 and 2', async () => {
    const payload = {
      execution: 'agex_123',
      verdict: 'changes_requested' as const,
      summary: 'Needs work',
      sourceRef: 'stable_ref_1',
      findings: [
        {
          title: 'Problem 1',
          category: 'incorrect-implementation' as const,
          severity: 'minor' as const,
        },
        {
          title: 'Problem 2',
          category: 'missing-test' as const,
          severity: 'minor' as const,
        },
      ],
    }

    const first = await service.submitExecutionReview(
      'org_1',
      { executionId: 'agex_reviewer' },
      executionReviewSubmitSchema.parse(payload)
    )
    expect(first.error).toBeNull()
    expect(reviewsStore).toHaveLength(1)
    expect(findingsStore).toHaveLength(2)

    const second = await service.submitExecutionReview(
      'org_1',
      { executionId: 'agex_reviewer' },
      executionReviewSubmitSchema.parse(payload)
    )
    expect(second.error).toBeNull()
    expect(second.data?.review.id).toBe(first.data?.review.id)
    expect(reviewsStore).toHaveLength(1)
    expect(findingsStore).toHaveLength(2)
  })

  // 4. accepted with a major finding → projects/review-open-blocking-findings; with a minor finding → success.
  it('4. accepted with a major finding → projects/review-open-blocking-findings; with minor → success', async () => {
    const blocked = await service.submitExecutionReview(
      'org_1',
      { executionId: 'agex_reviewer' },
      executionReviewSubmitSchema.parse({
        execution: 'agex_123',
        verdict: 'accepted',
        findings: [
          {
            title: 'Critical bug',
            category: 'regression',
            severity: 'major',
          },
        ],
      })
    )
    expect(blocked.data).toBeNull()
    expect(blocked.error?.code).toBe('projects/review-open-blocking-findings')
    expect(reviewsStore).toHaveLength(0)

    const success = await service.submitExecutionReview(
      'org_1',
      { executionId: 'agex_reviewer' },
      executionReviewSubmitSchema.parse({
        execution: 'agex_123',
        verdict: 'accepted',
        findings: [
          {
            title: 'Typo in comment',
            category: 'maintainability',
            severity: 'minor',
          },
        ],
      })
    )
    expect(success.error).toBeNull()
    expect(success.data?.review.verdict).toBe('accepted')
    expect(reviewsStore).toHaveLength(1)
  })

  // 5. Reviewer execution equal to reviewed execution → projects/review-self-review.
  it('5. reviewer execution equal to reviewed execution → projects/review-self-review', async () => {
    const result = await service.submitExecutionReview(
      'org_1',
      { executionId: 'agex_123' },
      executionReviewSubmitSchema.parse({
        execution: 'agex_123',
        verdict: 'accepted',
      })
    )
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/review-self-review')
    expect(reviewsStore).toHaveLength(0)
  })

  // 6. Execution of another tenant → not found; no rows written.
  it('6. execution of another tenant → not found; no rows written', async () => {
    mockExecution = {
      id: 'agex_other',
      tenantId: 'other_tenant',
      briefId: null,
    }

    const result = await service.submitExecutionReview(
      'org_1',
      { executionId: 'agex_reviewer' },
      executionReviewSubmitSchema.parse({
        execution: 'agex_other',
        verdict: 'accepted',
      })
    )
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/execution-not-found')
    expect(reviewsStore).toHaveLength(0)
  })

  // 7. A failure while inserting the second finding rolls back the review (mock the repository to throw).
  it('7. failure while inserting second finding rolls back the review (mock repository to throw)', async () => {
    vi.mocked(repository.createReviewWithFindings).mockRejectedValueOnce(
      new Error('Unique constraint violation or foreign key error')
    )

    await expect(
      service.submitExecutionReview(
        'org_1',
        { executionId: 'agex_reviewer' },
        executionReviewSubmitSchema.parse({
          execution: 'agex_123',
          verdict: 'changes_requested',
          findings: [
            {
              title: 'Finding 1',
              category: 'incorrect-implementation',
              severity: 'minor',
            },
            {
              title: 'Finding 2',
              category: 'missing-test',
              severity: 'minor',
            },
          ],
        })
      )
    ).rejects.toThrow('Unique constraint violation or foreign key error')

    expect(reviewsStore).toHaveLength(0)
    expect(findingsStore).toHaveLength(0)
  })

  // 9. Evidence round trip: a finding with file evidence (path, lines, revision), diff evidence and a requirement returns all three items unchanged; a finding with no revision returns evidence without any revision key.
  it('9. evidence round trip with file, diff and requirement; no revision omits revision key', async () => {
    const fileWithRev = {
      kind: 'file' as const,
      path: 'src/calc.ts',
      startLine: 12,
      endLine: 40,
      revision: 'git_rev_123',
    }
    const diffEv = {
      kind: 'diff' as const,
      baseRevision: 'v1.0.0',
      headRevision: 'v1.0.1',
      path: 'src/calc.ts',
    }
    const fileWithoutRev = {
      kind: 'file' as const,
      path: 'src/util.ts',
    }

    const result = await service.submitExecutionReview(
      'org_1',
      { executionId: 'agex_reviewer' },
      executionReviewSubmitSchema.parse({
        execution: 'agex_123',
        verdict: 'changes_requested',
        findings: [
          {
            title: 'Finding with requirements and evidence',
            category: 'incorrect-implementation',
            severity: 'minor',
            evidence: [fileWithRev, diffEv],
            requirement: 'Must be idempotent',
          },
          {
            title: 'Finding with no revision in file evidence',
            category: 'missing-test',
            severity: 'minor',
            evidence: [fileWithoutRev],
          },
        ],
      })
    )

    expect(result.error).toBeNull()
    const findings = result.data!.findings
    expect(findings).toHaveLength(2)

    // First finding: all 3 items returned unchanged
    expect(findings[0].evidence).toHaveLength(3)
    expect(findings[0].evidence[0]).toEqual(fileWithRev)
    expect(findings[0].evidence[1]).toEqual(diffEv)
    expect(findings[0].evidence[2]).toEqual({
      kind: 'criterion',
      text: 'Must be idempotent',
    })
    expect(findings[0].requirement).toBe('Must be idempotent')

    // Second finding: no revision key in evidence
    expect(findings[1].evidence).toHaveLength(1)
    expect(findings[1].evidence[0]).toEqual({
      kind: 'file',
      path: 'src/util.ts',
    })
    expect('revision' in findings[1].evidence[0]).toBe(false)
  })

  // 10. reviewedRevision omitted → stored null and returned null.
  it('10. reviewedRevision omitted → stored null and returned null', async () => {
    const result = await service.submitExecutionReview(
      'org_1',
      { executionId: 'agex_reviewer' },
      executionReviewSubmitSchema.parse({
        execution: 'agex_123',
        verdict: 'accepted',
      })
    )
    expect(result.error).toBeNull()
    expect(result.data?.review.reviewedRevision).toBeNull()
    expect(reviewsStore[0].reviewedRevision).toBeNull()
  })

  // 11. A finding body containing a fake token (a fixture constant such as ghp_ plus 36 characters) is refused and nothing is written.
  it('11. finding body containing a fake token (ghp_ + 36 chars) is refused and nothing is written', async () => {
    const fakeToken = 'ghp_' + 'A'.repeat(36)
    const result = await service.submitExecutionReview(
      'org_1',
      { executionId: 'agex_reviewer' },
      executionReviewSubmitSchema.parse({
        execution: 'agex_123',
        verdict: 'changes_requested',
        findings: [
          {
            title: 'Secret leak',
            description: `Found token ${fakeToken} in logs`,
            category: 'security',
            severity: 'critical',
          },
        ],
      })
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(result.error?.message).toContain('findings[0].description')
    expect(reviewsStore).toHaveLength(0)
    expect(findingsStore).toHaveLength(0)
  })

  it('11b. a commit SHA and a file path in a finding are not mistaken for secrets', async () => {
    const result = await service.submitExecutionReview(
      'org_1',
      { executionId: 'agex_reviewer' },
      executionReviewSubmitSchema.parse({
        execution: 'agex_123',
        verdict: 'changes_requested',
        findings: [
          {
            title: 'Regression since a commit',
            description:
              'Introduced in 2bbc1716aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa, see apps/api/src/modules/delivery/delivery.plan-service.ts',
            category: 'incorrect-implementation',
            severity: 'minor',
          },
        ],
      })
    )
    expect(result.error).toBeNull()
    expect(reviewsStore).toHaveLength(1)
  })

  it('11c. a submit that loses the sourceRef race returns the first review', async () => {
    const first = await service.submitExecutionReview(
      'org_1',
      { executionId: 'agex_reviewer' },
      executionReviewSubmitSchema.parse({
        execution: 'agex_123',
        verdict: 'accepted',
        sourceRef: 'race-1',
      })
    )
    expect(first.error).toBeNull()
    vi.mocked(repository.retrieveReviewBySourceRef)
      .mockResolvedValueOnce(null)
      .mockImplementationOnce(async () => ({
        review: reviewsStore[0],
        findings: [],
      }))
    vi.mocked(repository.createReviewWithFindings).mockRejectedValueOnce(
      new Error('Unique constraint failed')
    )
    const second = await service.submitExecutionReview(
      'org_1',
      { executionId: 'agex_reviewer' },
      executionReviewSubmitSchema.parse({
        execution: 'agex_123',
        verdict: 'accepted',
        sourceRef: 'race-1',
      })
    )
    expect(second.error).toBeNull()
    expect(second.data?.review.id).toBe(first.data?.review.id)
    expect(reviewsStore).toHaveLength(1)
  })

  // 12. briefContentHash equals the sha256 of the Brief body; a Brief-less Execution stores null.
  it('12. briefContentHash equals the sha256 of the Brief body; Brief-less Execution stores null', async () => {
    const expectedHash = createHash('sha256')
      .update(mockBrief!.bodyMarkdown)
      .digest('hex')

    const withBrief = await service.submitExecutionReview(
      'org_1',
      { executionId: 'agex_reviewer' },
      executionReviewSubmitSchema.parse({
        execution: 'agex_123',
        verdict: 'accepted',
      })
    )
    expect(withBrief.error).toBeNull()
    expect(withBrief.data?.review.briefContentHash).toBe(expectedHash)

    // Brief-less execution
    mockExecution = {
      id: 'agex_nobrief',
      tenantId: 'tenant_1',
      briefId: null,
    }
    const noBrief = await service.submitExecutionReview(
      'org_1',
      { executionId: 'agex_reviewer' },
      executionReviewSubmitSchema.parse({
        execution: 'agex_nobrief',
        verdict: 'accepted',
      })
    )
    expect(noBrief.error).toBeNull()
    expect(noBrief.data?.review.briefContentHash).toBeNull()
  })

  // 13. A test asserts the service module does not import delivery.delegation-service or delivery.managed-delegation-service (read its imports with readFileSync).
  it('13. service module does not import delivery.delegation-service or delivery.managed-delegation-service', () => {
    const serviceSource = readFileSync(
      new URL('./reviews.service.ts', import.meta.url),
      'utf-8'
    )
    expect(serviceSource).not.toContain('delivery.delegation-service')
    expect(serviceSource).not.toContain('delivery.managed-delegation-service')
  })

  describe('17c: corrections, remediation history and finding status', () => {
    async function seedTwoFindings() {
      const submitted = await service.submitExecutionReview(
        'org_1',
        { executionId: 'agex_reviewer' },
        executionReviewSubmitSchema.parse({
          execution: 'agex_123',
          verdict: 'changes_requested',
          summary: 'Two findings to fix',
          findings: [
            {
              title: 'Finding F1',
              description: 'Defect 1',
              category: 'incorrect-implementation',
              severity: 'major',
            },
            {
              title: 'Finding F2',
              description: 'Defect 2',
              category: 'missing-test',
              severity: 'minor',
            },
          ],
        })
      )
      expect(submitted.error).toBeNull()
      return submitted.data!.findings
    }

    // 1. One correction addressing F1 and F2 creates one task with class correction and two remediations.
    it('17c-1. one correction addressing F1 and F2 creates one task with class correction and two remediations', async () => {
      const [f1, f2] = await seedTwoFindings()

      const corr = await service.createCorrection(
        'org_1',
        { executionId: 'agex_orch' },
        {
          issueId: 'iss_1',
          title: 'Fix F1 and F2',
          description: 'Carry out correction',
          findingIds: [f1.id, f2.id],
        }
      )

      expect(corr.error).toBeNull()
      expect(tasksStore).toHaveLength(1)
      expect(corr.data?.task.taskClass).toBe('correction')
      expect(corr.data?.task.origin).toBe('projects')
      expect(corr.data?.remediations).toHaveLength(2)
      expect(corr.data?.remediations[0]).toMatchObject({
        findingId: f1.id,
        correctionTaskId: corr.data?.task.id,
        outcome: 'attempted',
      })
      expect(corr.data?.remediations[1]).toMatchObject({
        findingId: f2.id,
        correctionTaskId: corr.data?.task.id,
        outcome: 'attempted',
      })
    })

    // 2. open → verified is rejected; open → addressed → verified succeeds; the findings keep three remediation rows in order.
    it('17c-2. open → verified is rejected; open → addressed → verified succeeds; findings keep three remediation rows in order', async () => {
      const [f1] = await seedTwoFindings()

      const corr = await service.createCorrection(
        'org_1',
        { executionId: 'agex_orch' },
        {
          issueId: 'iss_1',
          title: 'Fix F1',
          description: 'Address F1',
          findingIds: [f1.id],
        }
      )
      expect(corr.error).toBeNull()
      const taskId = corr.data!.task.id

      const directVerify = await service.updateFinding(
        'org_1',
        { executionId: 'agex_orch' },
        f1.id,
        {
          status: 'verified',
          verificationId: 'verchk_1',
        }
      )
      expect(directVerify.data).toBeNull()
      expect(directVerify.error?.code).toBe(
        'projects/finding-invalid-transition'
      )
      expect(directVerify.error?.message).toBe(
        'That finding cannot move from open to verified.'
      )

      const addressed = await service.updateFinding(
        'org_1',
        { executionId: 'agex_fix_1' },
        f1.id,
        {
          status: 'addressed',
          executionId: 'agex_fix_1',
          correctionTaskId: taskId,
          note: 'Implemented fix',
        }
      )
      expect(addressed.error).toBeNull()
      expect(addressed.data?.status).toBe('addressed')

      const verified = await service.updateFinding(
        'org_1',
        { executionId: 'agex_orch' },
        f1.id,
        {
          status: 'verified',
          verificationId: 'verchk_1',
          note: 'Unit tests green',
        }
      )
      expect(verified.error).toBeNull()
      expect(verified.data?.status).toBe('verified')
      expect(verified.data?.remediations).toHaveLength(3)
      expect(verified.data?.remediations.map((r) => r.outcome)).toEqual([
        'attempted',
        'addressed',
        'verified',
      ])

      const listed = await service.listFindings('org_1', {
        execution: 'agex_123',
      })
      const listedF1 = listed.data?.find((f) => f.id === f1.id)
      expect(listedF1?.remediations.map((r) => r.outcome)).toEqual([
        'attempted',
        'addressed',
        'verified',
      ])
    })

    // 3. addressed → open records unsuccessful; a second addressed follows; history has both.
    it('17c-3. addressed → open records unsuccessful; a second addressed follows; history has both', async () => {
      const [f1] = await seedTwoFindings()

      // Direct link without a correctionTaskId is valid (Step 4)
      const firstAddress = await service.updateFinding(
        'org_1',
        { executionId: 'agex_fix_1' },
        f1.id,
        {
          status: 'addressed',
          executionId: 'agex_fix_1',
        }
      )
      expect(firstAddress.error).toBeNull()
      expect(firstAddress.data?.status).toBe('addressed')

      const reopened = await service.updateFinding(
        'org_1',
        { executionId: 'agex_orch' },
        f1.id,
        {
          status: 'open',
          note: 'Fix did not hold under load',
        }
      )
      expect(reopened.error).toBeNull()
      expect(reopened.data?.status).toBe('open')

      const secondAddress = await service.updateFinding(
        'org_1',
        { executionId: 'agex_fix_2' },
        f1.id,
        {
          status: 'addressed',
          executionId: 'agex_fix_2',
        }
      )
      expect(secondAddress.error).toBeNull()
      expect(secondAddress.data?.status).toBe('addressed')
      expect(secondAddress.data?.remediations.map((r) => r.outcome)).toEqual([
        'addressed',
        'unsuccessful',
        'addressed',
      ])
    })

    // 4. Dismiss without a note is rejected; with a note succeeds.
    it('17c-4. dismiss without a note is rejected; with a note and dismissReason succeeds', async () => {
      const [f1] = await seedTwoFindings()

      const noNote = await service.updateFinding(
        'org_1',
        { executionId: 'agex_reviewer' },
        f1.id,
        {
          status: 'dismissed',
          dismissReason: 'review_error',
        }
      )
      expect(noNote.data).toBeNull()
      expect(noNote.error?.code).toBe('projects/invalid-request')

      const withNote = await service.updateFinding(
        'org_1',
        { executionId: 'agex_reviewer' },
        f1.id,
        {
          status: 'dismissed',
          dismissReason: 'review_error',
          note: 'False positive in initial review',
        }
      )
      expect(withNote.error).toBeNull()
      expect(withNote.data?.status).toBe('dismissed')
      expect(withNote.data?.dismissReason).toBe('review_error')
    })

    // 5. Verified with neither verification nor note → projects/finding-verification-required.
    it('17c-5. verified with neither verification nor note → projects/finding-verification-required', async () => {
      const [f1] = await seedTwoFindings()

      await service.updateFinding(
        'org_1',
        { executionId: 'agex_fix_1' },
        f1.id,
        {
          status: 'addressed',
          executionId: 'agex_fix_1',
        }
      )

      const rejected = await service.updateFinding(
        'org_1',
        { executionId: 'agex_orch' },
        f1.id,
        {
          status: 'verified',
        }
      )
      expect(rejected.data).toBeNull()
      expect(rejected.error?.code).toBe(
        'projects/finding-verification-required'
      )
      expect(rejected.error?.message).toBe(
        'Marking a finding verified needs a Verification record or a note on what you ran.'
      )
    })

    // 6. Completing the correction task (status completed) leaves findings open.
    it('17c-6. completing the correction task (status completed) leaves findings open', async () => {
      const [f1, f2] = await seedTwoFindings()

      const corr = await service.createCorrection(
        'org_1',
        { executionId: 'agex_orch' },
        {
          issueId: 'iss_1',
          title: 'Fix F1 and F2',
          description: 'Address both',
          findingIds: [f1.id, f2.id],
        }
      )
      expect(corr.error).toBeNull()

      // Mark the correction task completed
      tasksStore[0].status = 'completed'

      const listed = await service.listFindings('org_1', {
        execution: 'agex_123',
      })
      expect(listed.error).toBeNull()
      expect(listed.data?.map((f) => f.status)).toEqual(['open', 'open'])
    })

    // 8. Creating a correction does not call the delegation service (spy or import test, as in 17b).
    it('17c-8. creating a correction does not call or import the delegation service', async () => {
      const [f1] = await seedTwoFindings()
      const corr = await service.createCorrection(
        'org_1',
        { executionId: 'agex_orch' },
        {
          issueId: 'iss_1',
          title: 'Fix F1',
          description: 'Address F1',
          findingIds: [f1.id],
        }
      )
      expect(corr.error).toBeNull()

      const serviceSource = readFileSync(
        new URL('./reviews.service.ts', import.meta.url),
        'utf-8'
      )
      expect(serviceSource).not.toContain('delivery.delegation-service')
      expect(serviceSource).not.toContain('delivery.managed-delegation-service')
    })

    // 9. Two Corrections C1 (F1) and C2 (F2) on one Brief; Execution E1 bound to C1 gets remediations for F1 only; E2 bound to C2 for F2 only.
    it('17c-9. two Corrections C1 (F1) and C2 (F2) on one Brief; E1 bound to C1 gets remediations for F1 only; E2 bound to C2 for F2 only', async () => {
      const [f1, f2] = await seedTwoFindings()

      const c1 = await service.createCorrection(
        'org_1',
        { executionId: 'agex_orch' },
        {
          issueId: 'iss_1',
          title: 'Correction 1 for F1',
          description: 'Fix F1',
          findingIds: [f1.id],
        }
      )
      const c2 = await service.createCorrection(
        'org_1',
        { executionId: 'agex_orch' },
        {
          issueId: 'iss_1',
          title: 'Correction 2 for F2',
          description: 'Fix F2',
          findingIds: [f2.id],
        }
      )
      expect(c1.error).toBeNull()
      expect(c2.error).toBeNull()

      executionsStore.push(
        {
          id: 'agex_e1',
          tenantId: 'tenant_1',
          runId: 'imprun_1',
          briefId: 'impbrf_456',
          taskId: null,
        },
        {
          id: 'agex_e2',
          tenantId: 'tenant_1',
          runId: 'imprun_1',
          briefId: 'impbrf_456',
          taskId: null,
        }
      )

      const bound1 = await service.bindExecutionToCorrection(
        'org_1',
        { executionId: 'agex_e1' },
        {
          executionId: 'agex_e1',
          correctionTaskId: c1.data!.task.id,
        }
      )
      expect(bound1.error).toBeNull()
      expect(bound1.data?.remediations).toHaveLength(1)
      expect(bound1.data?.remediations[0].findingId).toBe(f1.id)
      expect(bound1.data?.remediations[0].executionId).toBe('agex_e1')

      const bound2 = await service.bindExecutionToCorrection(
        'org_1',
        { executionId: 'agex_e2' },
        {
          executionId: 'agex_e2',
          correctionTaskId: c2.data!.task.id,
        }
      )
      expect(bound2.error).toBeNull()
      expect(bound2.data?.remediations).toHaveLength(1)
      expect(bound2.data?.remediations[0].findingId).toBe(f2.id)
      expect(bound2.data?.remediations[0].executionId).toBe('agex_e2')
    })

    // 10. Binding is idempotent; binding to a non-correction task or to a task of another Issue is rejected.
    it('17c-10. binding is idempotent; binding to a non-correction task or to a task of another Issue is rejected', async () => {
      const [f1] = await seedTwoFindings()
      const c1 = await service.createCorrection(
        'org_1',
        { executionId: 'agex_orch' },
        {
          issueId: 'iss_1',
          title: 'Correction 1',
          description: 'Fix F1',
          findingIds: [f1.id],
        }
      )

      executionsStore.push({
        id: 'agex_e1',
        tenantId: 'tenant_1',
        runId: 'imprun_1',
        briefId: 'impbrf_456',
        taskId: null,
      })

      const firstBind = await service.bindExecutionToCorrection(
        'org_1',
        { executionId: 'agex_e1' },
        {
          executionId: 'agex_e1',
          correctionTaskId: c1.data!.task.id,
        }
      )
      expect(firstBind.error).toBeNull()
      expect(attemptsStore).toHaveLength(1)
      expect(remediationsStore).toHaveLength(2) // 1 from createCorrection + 1 from firstBind

      const secondBind = await service.bindExecutionToCorrection(
        'org_1',
        { executionId: 'agex_e1' },
        {
          executionId: 'agex_e1',
          correctionTaskId: c1.data!.task.id,
        }
      )
      expect(secondBind.error).toBeNull()
      expect(attemptsStore).toHaveLength(1)
      expect(remediationsStore).toHaveLength(2)

      // Non-correction task
      tasksStore.push({
        ...c1.data!.task,
        id: 'itask_work',
        taskClass: 'work',
      })
      const nonCorr = await service.bindExecutionToCorrection(
        'org_1',
        { executionId: 'agex_e1' },
        {
          executionId: 'agex_e1',
          correctionTaskId: 'itask_work',
        }
      )
      expect(nonCorr.data).toBeNull()
      expect(nonCorr.error?.code).toBe('projects/invalid-request')

      // Task of another Issue
      tasksStore.push({
        ...c1.data!.task,
        id: 'itask_other_issue',
        issueId: 'iss_other',
        taskClass: 'correction',
      })
      const otherIssue = await service.bindExecutionToCorrection(
        'org_1',
        { executionId: 'agex_e1' },
        {
          executionId: 'agex_e1',
          correctionTaskId: 'itask_other_issue',
        }
      )
      expect(otherIssue.data).toBeNull()
      expect(otherIssue.error?.code).toBe('projects/invalid-request')
    })

    // 11. classifyReport: a report of an ordinary Execution gives implementation; of a bound Execution gives corrective with the Correction id, finding ids and sourceExecutionIds; of a reviewer Execution gives review. The corrective model (Sonnet) differs from the source model (Gemini) and both are returned correctly.
    it('17c-11. classifyReport classifies implementation, corrective and review reports and preserves source (Gemini) vs corrective (Sonnet) models', async () => {
      const [f1, f2] = await seedTwoFindings()
      const c1 = await service.createCorrection(
        'org_1',
        { executionId: 'agex_orch' },
        {
          issueId: 'iss_1',
          title: 'Fix F1 and F2',
          description: 'Address both',
          findingIds: [f1.id, f2.id],
        }
      )

      executionsStore.push(
        {
          id: 'agex_sonnet',
          tenantId: 'tenant_1',
          runId: 'imprun_1',
          briefId: 'impbrf_456',
          taskId: null,
          role: 'implementer',
          modelKey: 'claude-sonnet-4-5',
          harnessKey: 'claude-code',
          reasoningEffort: 'high',
        },
        {
          id: 'agex_reviewer',
          tenantId: 'tenant_1',
          runId: 'imprun_1',
          briefId: 'impbrf_456',
          taskId: null,
          role: 'reviewer',
          modelKey: 'claude-opus-4-6',
          harnessKey: 'claude-code',
          reasoningEffort: 'max',
        }
      )

      await service.bindExecutionToCorrection(
        'org_1',
        { executionId: 'agex_sonnet' },
        {
          executionId: 'agex_sonnet',
          correctionTaskId: c1.data!.task.id,
        }
      )

      reportsStore.push(
        {
          id: 'agexrpt_gemini',
          tenantId: 'tenant_1',
          executionId: 'agex_123',
          result: 'completed',
          status: 'final',
        },
        {
          id: 'agexrpt_sonnet',
          tenantId: 'tenant_1',
          executionId: 'agex_sonnet',
          result: 'completed',
          status: 'final',
        },
        {
          id: 'agexrpt_review',
          tenantId: 'tenant_1',
          executionId: 'agex_reviewer',
          result: 'completed',
          status: 'final',
        }
      )

      const implWork = await service.classifyReport('org_1', 'agexrpt_gemini')
      expect(implWork.error).toBeNull()
      expect(implWork.data).toEqual({
        work: 'implementation',
        executionId: 'agex_123',
        role: 'implementer',
        model: {
          modelKey: 'gemini-2.5-pro',
          harnessKey: 'agy',
          reasoningEffort: 'high',
        },
        correctionTaskId: null,
        findingIds: [],
        sourceExecutionIds: [],
        briefId: 'impbrf_456',
      })

      const corrWork = await service.classifyReport('org_1', 'agexrpt_sonnet')
      expect(corrWork.error).toBeNull()
      expect(corrWork.data).toEqual({
        work: 'corrective',
        executionId: 'agex_sonnet',
        role: 'implementer',
        model: {
          modelKey: 'claude-sonnet-4-5',
          harnessKey: 'claude-code',
          reasoningEffort: 'high',
        },
        correctionTaskId: c1.data!.task.id,
        findingIds: [f1.id, f2.id],
        sourceExecutionIds: ['agex_123'],
        briefId: 'impbrf_456',
      })

      const revWork = await service.classifyReport('org_1', 'agexrpt_review')
      expect(revWork.error).toBeNull()
      expect(revWork.data).toEqual({
        work: 'review',
        executionId: 'agex_reviewer',
        role: 'reviewer',
        model: {
          modelKey: 'claude-opus-4-6',
          harnessKey: 'claude-code',
          reasoningEffort: 'max',
        },
        correctionTaskId: null,
        findingIds: [],
        sourceExecutionIds: [],
        briefId: 'impbrf_456',
      })
    })

    // 12. Two failed attempts and one successful one on the same Correction keep three Executions, three Reports and three remediation sets; the finding stays open or addressed until a verification marks it verified.
    it('17c-12. two failed attempts and one successful one on the same Correction keep three Executions, three Reports and three remediation sets; finding stays open or addressed until verified', async () => {
      const [f1] = await seedTwoFindings()
      const c1 = await service.createCorrection(
        'org_1',
        { executionId: 'agex_orch' },
        {
          issueId: 'iss_1',
          title: 'Fix F1',
          description: 'Address F1',
          findingIds: [f1.id],
        }
      )
      const taskId = c1.data!.task.id

      for (const [idx, result] of [
        ['1', 'failed'],
        ['2', 'failed'],
        ['3', 'completed'],
      ] as const) {
        const execId = `agex_try_${idx}`
        executionsStore.push({
          id: execId,
          tenantId: 'tenant_1',
          runId: 'imprun_1',
          briefId: 'impbrf_456',
          taskId: null,
          role: 'implementer',
          modelKey: 'claude-sonnet-4-5',
          harnessKey: 'claude-code',
          reasoningEffort: 'high',
        })
        const bound = await service.bindExecutionToCorrection(
          'org_1',
          { executionId: execId },
          { executionId: execId, correctionTaskId: taskId }
        )
        expect(bound.error).toBeNull()
        reportsStore.push({
          id: `agexrpt_try_${idx}`,
          tenantId: 'tenant_1',
          executionId: execId,
          result,
          status: 'final',
        })
      }

      expect(executionsStore).toHaveLength(3)
      expect(reportsStore).toHaveLength(3)
      expect(attemptsStore.map((a) => a.attemptNumber)).toEqual([1, 2, 3])

      const executionRemediations = remediationsStore.filter(
        (r) => r.correctionTaskId === taskId && r.executionId !== null
      )
      expect(executionRemediations.map((r) => r.executionId)).toEqual([
        'agex_try_1',
        'agex_try_2',
        'agex_try_3',
      ])

      // Finding is still open even after attempt 3 reported completed
      const beforeAddress = await service.retrieveFinding('org_1', f1.id)
      expect(beforeAddress.data?.status).toBe('open')

      // Mark addressed by attempt 3
      const addressed = await service.updateFinding(
        'org_1',
        { executionId: 'agex_try_3' },
        f1.id,
        {
          status: 'addressed',
          executionId: 'agex_try_3',
          correctionTaskId: taskId,
        }
      )
      expect(addressed.data?.status).toBe('addressed')

      // Only verification marks it verified
      const verified = await service.updateFinding(
        'org_1',
        { executionId: 'agex_orch' },
        f1.id,
        {
          status: 'verified',
          verificationId: 'verchk_final',
        }
      )
      expect(verified.data?.status).toBe('verified')
    })

    // 13. A corrective Report with result completed does not change any finding status.
    it('17c-13. a corrective Report with result completed does not change any finding status', async () => {
      const [f1, f2] = await seedTwoFindings()
      const c1 = await service.createCorrection(
        'org_1',
        { executionId: 'agex_orch' },
        {
          issueId: 'iss_1',
          title: 'Fix F1 and F2',
          description: 'Address both',
          findingIds: [f1.id, f2.id],
        }
      )

      executionsStore.push({
        id: 'agex_fix',
        tenantId: 'tenant_1',
        runId: 'imprun_1',
        briefId: 'impbrf_456',
        taskId: null,
        role: 'implementer',
        modelKey: 'claude-sonnet-4-5',
        harnessKey: 'claude-code',
        reasoningEffort: 'high',
      })
      await service.bindExecutionToCorrection(
        'org_1',
        { executionId: 'agex_fix' },
        {
          executionId: 'agex_fix',
          correctionTaskId: c1.data!.task.id,
        }
      )

      reportsStore.push({
        id: 'agexrpt_completed',
        tenantId: 'tenant_1',
        executionId: 'agex_fix',
        result: 'completed',
        status: 'final',
      })

      const classified = await service.classifyReport(
        'org_1',
        'agexrpt_completed'
      )
      expect(classified.error).toBeNull()
      expect(classified.data?.work).toBe('corrective')

      const findingsAfter = await service.listFindings('org_1', {
        execution: 'agex_123',
      })
      expect(findingsAfter.data?.map((f) => f.status)).toEqual(['open', 'open'])
    })
  })
  describe('importExecutionReview', () => {
    const finding = (
      status: 'open' | 'addressed' | 'verified',
      severity: 'minor' | 'major' = 'minor'
    ) => ({
      title: 'Imported finding',
      description: 'Required fix: x',
      category: 'missing-test' as const,
      severity,
      cause: 'implementation' as const,
      attribution: 'unknown' as const,
      evidence: [],
      status,
    })
    const input = (findings = [finding('verified')], summary = 'ok') => ({
      execution: 'agex_123',
      sourceRef: 'plan/reports/a-report.md#review-1',
      verdict: 'accepted' as const,
      summary,
      findings,
    })

    it('creates an imported review with verified findings, then reports unchanged', async () => {
      const first = await service.importExecutionReview('org_1', input())
      expect(first.error).toBeNull()
      expect(first.data?.action).toBe('created')
      expect(first.data?.review.provenance).toBe('imported')
      expect(first.data?.review.reviewerUserId).toBeNull()
      expect(first.data?.findings[0].status).toBe('verified')
      expect(first.data?.findings[0].provenance).toBe('imported')
      expect(remediationsStore.map((r) => r.noteMarkdown)).toContain(
        'imported from report'
      )

      const second = await service.importExecutionReview('org_1', input())
      expect(second.data?.action).toBe('unchanged')
      expect(reviewsStore).toHaveLength(1)
    })

    it('imports an open major finding under accepted as changes_requested with a problem', async () => {
      const result = await service.importExecutionReview(
        'org_1',
        input([finding('open', 'major')])
      )
      expect(result.data?.review.verdict).toBe('changes_requested')
      expect(result.data?.problems).toHaveLength(1)
      expect(result.data?.findings[0].status).toBe('open')
    })

    it('reports changed text as a conflict and leaves stored data unchanged', async () => {
      await service.importExecutionReview('org_1', input())
      const changed = await service.importExecutionReview(
        'org_1',
        input([finding('verified')], 'different')
      )
      expect(changed.data?.action).toBe('conflict')
      expect(reviewsStore).toHaveLength(1)
      expect(reviewsStore[0].summaryMarkdown).toBe('ok')
    })
  })

  describe('final fix pass: references, atomicity and filters', () => {
    async function seedFinding() {
      const submitted = await service.submitExecutionReview(
        'org_1',
        { executionId: 'agex_reviewer' },
        executionReviewSubmitSchema.parse({
          execution: 'agex_123',
          verdict: 'changes_requested',
          summary: 'One finding',
          findings: [
            {
              title: 'F1',
              description: 'Defect',
              category: 'incorrect-implementation',
              severity: 'major',
            },
          ],
        })
      )
      return submitted.data!.findings[0]
    }

    it('updateFinding rejects an executionId, correctionTaskId or verificationId that is not in the tenant', async () => {
      const finding = await seedFinding()
      for (const [field, value] of [
        ['executionId', 'agex_missing'],
        ['correctionTaskId', 'itask_missing'],
      ] as const) {
        const result = await service.updateFinding('org_1', {}, finding.id, {
          status: 'addressed',
          [field]: value,
        })
        expect(result.data).toBeNull()
        expect(result.error?.code).toBe('projects/invalid-request')
        expect(result.error?.description).toBe(
          `${field} does not exist in this organization.`
        )
      }
      expect(repository.updateFindingWithRemediation).not.toHaveBeenCalled()

      const addressed = await service.updateFinding('org_1', {}, finding.id, {
        status: 'addressed',
        executionId: 'agex_fix_1',
      })
      expect(addressed.error).toBeNull()
      const unknownVerification = await service.updateFinding(
        'org_1',
        {},
        finding.id,
        { status: 'verified', verificationId: 'verchk_missing' }
      )
      expect(unknownVerification.error?.description).toBe(
        'verificationId does not exist in this organization.'
      )
    })

    it('stores the actor on the finding update and labels findings', async () => {
      const finding = await seedFinding()
      const res = await service.updateFinding(
        'org_1',
        { userId: 'user_1' },
        finding.id,
        { status: 'addressed', executionId: 'agex_fix_1' }
      )
      expect(res.data?.label).toBe(
        `F${String(finding.position + 1).padStart(2, '0')}`
      )
      expect(repository.updateFindingWithRemediation).toHaveBeenLastCalledWith(
        'tenant_1',
        finding.id,
        expect.objectContaining({
          updatedByUserId: 'user_1',
          updatedByExecutionId: null,
        }),
        expect.anything()
      )
    })

    it('reopening an addressed finding clears the dismiss reason', async () => {
      const finding = await seedFinding()
      await service.updateFinding('org_1', {}, finding.id, {
        status: 'addressed',
        executionId: 'agex_fix_1',
      })
      await service.updateFinding('org_1', {}, finding.id, { status: 'open' })
      expect(repository.updateFindingWithRemediation).toHaveBeenLastCalledWith(
        'tenant_1',
        finding.id,
        expect.objectContaining({ status: 'open', dismissReason: null }),
        expect.objectContaining({ outcome: 'unsuccessful' })
      )
    })

    it('createCorrection cancels the task when the remediation rows fail', async () => {
      const finding = await seedFinding()
      vi.mocked(repository.createRemediations).mockRejectedValueOnce(
        new Error('db down')
      )
      await expect(
        service.createCorrection(
          'org_1',
          {},
          {
            issueId: 'iss_1',
            title: 'Fix',
            description: 'Fix it',
            findingIds: [finding.id],
          }
        )
      ).rejects.toThrow('db down')
      expect(runTasks.deleteTask).toHaveBeenCalledWith(
        'org_1',
        tasksStore[0].id
      )
    })

    it('bindExecutionToCorrection attempts on the Execution Run and refuses a different Correction', async () => {
      const finding = await seedFinding()
      const make = (title: string) =>
        service.createCorrection(
          'org_1',
          {},
          {
            issueId: 'iss_1',
            title,
            description: 'Fix',
            findingIds: [finding.id],
          }
        )
      const c1 = await make('C1')
      const c2 = await make('C2')
      executionsStore.push({
        id: 'agex_bind',
        tenantId: 'tenant_1',
        runId: 'imprun_1',
        briefId: null,
        taskId: null,
      })
      const first = await service.bindExecutionToCorrection(
        'org_1',
        {},
        { executionId: 'agex_bind', correctionTaskId: c1.data!.task.id }
      )
      expect(first.error).toBeNull()
      expect(repository.bindExecutionToCorrectionTask).toHaveBeenCalledWith(
        expect.objectContaining({
          executionId: 'agex_bind',
          runId: 'imprun_1',
          correctionTaskId: c1.data!.task.id,
        })
      )
      const second = await service.bindExecutionToCorrection(
        'org_1',
        {},
        { executionId: 'agex_bind', correctionTaskId: c2.data!.task.id }
      )
      expect(second.data).toBeNull()
      expect(second.error?.description).toBe(
        'The Execution is already bound to another Correction.'
      )
      expect(repository.bindExecutionToCorrectionTask).toHaveBeenCalledTimes(1)
    })

    it('listFindings resolves run and model to Execution ids and passes the correction filter', async () => {
      const finding = await seedFinding()
      runExecutions.push(
        { runId: 'imprun_1', model: 'gemini-2.5-pro', id: 'agex_123' },
        { runId: 'imprun_2', model: 'other', id: 'agex_other' }
      )
      const byRun = await service.listFindings('org_1', { run: 'imprun_1' })
      expect(repository.listFindings).toHaveBeenLastCalledWith(
        'tenant_1',
        expect.objectContaining({ executionIds: ['agex_123'] })
      )
      expect(byRun.data?.map((f) => f.id)).toEqual([finding.id])

      const noMatch = await service.listFindings('org_1', {
        run: 'imprun_1',
        model: 'other',
      })
      expect(noMatch.data).toEqual([])

      const narrowed = await service.listFindings('org_1', {
        run: 'imprun_1',
        execution: 'agex_other',
      })
      expect(narrowed.data).toEqual([])

      await service.listFindings('org_1', { correction: 'itask_1' })
      expect(repository.listFindings).toHaveBeenLastCalledWith(
        'tenant_1',
        expect.objectContaining({ correctionTaskId: 'itask_1' })
      )
    })

    it('importExecutionReview writes statuses and remediation rows in the same call as the review', async () => {
      const result = await service.importExecutionReview('org_1', {
        execution: 'agex_123',
        sourceRef: 'plan/reports/r.md#review-1',
        verdict: 'changes_requested',
        summary: 'ok',
        findings: [
          {
            title: 'A',
            description: 'a',
            category: 'missing-test',
            severity: 'minor',
            cause: 'implementation',
            attribution: 'unknown',
            evidence: [],
            status: 'addressed',
            remediationExecutionId: 'agex_fix_1',
          },
          {
            title: 'B',
            description: 'b',
            category: 'missing-test',
            severity: 'minor',
            cause: 'implementation',
            attribution: 'unknown',
            evidence: [],
            status: 'verified',
            remediationExecutionId: 'agex_missing',
          },
        ],
      })
      expect(repository.createReviewWithFindings).toHaveBeenCalledTimes(1)
      const [, findings, remediations = []] = vi.mocked(
        repository.createReviewWithFindings
      ).mock.calls[0]
      expect(findings.map((f) => f.status)).toEqual(['addressed', 'verified'])
      expect(
        remediations.map((r) => [r.findingId, r.outcome, r.executionId])
      ).toEqual([
        [findings[0].id, 'addressed', 'agex_fix_1'],
        [findings[1].id, 'addressed', 'agex_123'],
        [findings[1].id, 'verified', 'agex_123'],
      ])
      expect(result.data?.problems).toHaveLength(1)
      expect(result.data?.findings[0].remediations ?? []).toHaveLength(1)
    })
  })
})
