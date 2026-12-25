import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  executionReview: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
  reviewFinding: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  findingRemediation: {
    create: vi.fn(),
  },
  execution: {
    update: vi.fn(),
  },
  runTask: {
    update: vi.fn(),
  },
  executionReport: {
    findFirst: vi.fn(),
  },
  startCorrectionAttempt: vi.fn(),
  transaction: vi.fn(),
}))

vi.mock('../run-tasks/index.js', () => ({
  startCorrectionAttempt: mocks.startCorrectionAttempt,
}))

vi.mock('../../db/index.js', () => ({
  prisma: {
    $transaction: (fn: (tx: unknown) => Promise<unknown>) =>
      mocks.transaction(fn),
    executionReview: mocks.executionReview,
    reviewFinding: mocks.reviewFinding,
    findingRemediation: mocks.findingRemediation,
    execution: mocks.execution,
    runTask: mocks.runTask,
    executionReport: mocks.executionReport,
  },
}))

import * as repository from './reviews.repository.js'

describe('reviews.repository', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.transaction.mockImplementation(async (callback) => {
      const tx = {
        executionReview: mocks.executionReview,
        reviewFinding: mocks.reviewFinding,
        findingRemediation: mocks.findingRemediation,
        execution: mocks.execution,
        runTask: mocks.runTask,
      }
      return callback(tx)
    })
  })

  it('retrieveReviewBySourceRef queries by tenantId and sourceRef including findings', async () => {
    mocks.executionReview.findUnique.mockResolvedValueOnce({
      id: 'exrev_1',
      tenantId: 'tenant_1',
      sourceRef: 'ref_1',
      findings: [{ id: 'rfind_1', position: 0 }],
    })

    const result = await repository.retrieveReviewBySourceRef(
      'tenant_1',
      'ref_1'
    )
    expect(result).not.toBeNull()
    expect(result?.review.id).toBe('exrev_1')
    expect(result?.findings).toHaveLength(1)
    expect(mocks.executionReview.findUnique).toHaveBeenCalledWith({
      where: {
        tenantId_sourceRef: {
          tenantId: 'tenant_1',
          sourceRef: 'ref_1',
        },
      },
      include: {
        findings: {
          orderBy: { position: 'asc' },
        },
      },
    })
  })

  it('listReviewsForExecution queries by tenantId and executionId', async () => {
    mocks.executionReview.findMany.mockResolvedValueOnce([
      { id: 'exrev_1', executionId: 'agex_1' },
    ])

    const result = await repository.listReviewsForExecution(
      'tenant_1',
      'agex_1'
    )
    expect(result).toHaveLength(1)
    expect(mocks.executionReview.findMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant_1', executionId: 'agex_1' },
      orderBy: { createdAt: 'desc' },
    })
  })

  it('retrieveFinding queries by tenantId and id with remediations', async () => {
    mocks.reviewFinding.findFirst.mockResolvedValueOnce({
      id: 'rfind_1',
      tenantId: 'tenant_1',
      remediations: [],
    })

    const result = await repository.retrieveFinding('tenant_1', 'rfind_1')
    expect(result?.id).toBe('rfind_1')
    expect(mocks.reviewFinding.findFirst).toHaveBeenCalledWith({
      where: { tenantId: 'tenant_1', id: 'rfind_1' },
      include: {
        remediations: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    })
  })

  it('createReviewWithFindings writes remediation rows in the same transaction', async () => {
    mocks.executionReview.create.mockResolvedValueOnce({ id: 'exrev_1' })
    mocks.reviewFinding.create.mockResolvedValueOnce({ id: 'rfind_1' })
    const remediation = {
      id: 'frem_1',
      tenantId: 'tenant_1',
      findingId: 'rfind_1',
    } as repository.FindingRemediationRow
    await repository.createReviewWithFindings(
      { id: 'exrev_1' } as repository.ExecutionReviewRow,
      [{ id: 'rfind_1' } as repository.ReviewFindingRow],
      [remediation]
    )
    expect(mocks.transaction).toHaveBeenCalledTimes(1)
    expect(mocks.findingRemediation.create).toHaveBeenCalledWith({
      data: remediation,
    })
  })

  it('bindExecutionToCorrectionTask starts the attempt inside the transaction', async () => {
    mocks.findingRemediation.create.mockResolvedValue({ id: 'frem_1' })
    const result = await repository.bindExecutionToCorrectionTask({
      tenantId: 'tenant_1',
      executionId: 'agex_1',
      runId: 'run_1',
      correctionTaskId: 'itask_1',
      nowSec: 10n,
      remediations: [{ id: 'frem_1' } as repository.FindingRemediationRow],
    })
    expect(mocks.startCorrectionAttempt).toHaveBeenCalledWith(
      expect.objectContaining({ execution: mocks.execution }),
      {
        tenantId: 'tenant_1',
        taskId: 'itask_1',
        runId: 'run_1',
        executionId: 'agex_1',
        startedAt: 10n,
      }
    )
    expect(result.remediations).toHaveLength(1)
  })

  it('updateFindingWithRemediation updates finding status and creates remediation in one transaction', async () => {
    const remediation: repository.FindingRemediationRow = {
      id: 'frem_1',
      tenantId: 'tenant_1',
      findingId: 'rfind_1',
      correctionTaskId: 'itask_1',
      executionId: 'agex_2',
      verificationId: null,
      outcome: 'addressed',
      noteMarkdown: 'Fixed',
      createdAt: 2000n,
    }
    mocks.findingRemediation.create.mockResolvedValueOnce(remediation)
    mocks.reviewFinding.update.mockResolvedValueOnce({
      id: 'rfind_1',
      tenantId: 'tenant_1',
      status: 'addressed',
      updatedAt: 2000n,
      remediations: [remediation],
    })

    const updated = await repository.updateFindingWithRemediation(
      'tenant_1',
      'rfind_1',
      {
        status: 'addressed',
        updatedAt: 2000n,
        updatedByUserId: null,
        updatedByExecutionId: null,
      },
      remediation
    )
    expect(mocks.transaction).toHaveBeenCalledTimes(1)
    expect(mocks.findingRemediation.create).toHaveBeenCalledWith({
      data: remediation,
    })
    expect(mocks.reviewFinding.update).toHaveBeenCalledWith({
      where: { id: 'rfind_1' },
      data: {
        status: 'addressed',
        updatedAt: 2000n,
        updatedByUserId: null,
        updatedByExecutionId: null,
      },
      include: {
        remediations: {
          where: { tenantId: 'tenant_1' },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    })
    expect(updated.status).toBe('addressed')
    expect(updated.remediations).toHaveLength(1)
  })

  it('retrieveReportForClassification selects structural fields and never selects bodyMarkdown', async () => {
    mocks.executionReport.findFirst.mockResolvedValueOnce({
      id: 'agexrpt_1',
      tenantId: 'tenant_1',
      executionId: 'agex_1',
      execution: {
        id: 'agex_1',
        role: 'implementer',
        briefId: 'impbrf_1',
        taskId: 'itask_1',
        modelKey: 'claude-sonnet-4-5',
        rawModelIdentifier: null,
        harnessKey: 'claude-code',
        reasoningEffort: 'high',
        rawReasoningEffort: null,
        task: { id: 'itask_1', taskClass: 'correction' },
      },
    })

    const result = await repository.retrieveReportForClassification(
      'tenant_1',
      'agexrpt_1'
    )
    expect(result?.id).toBe('agexrpt_1')
    const callArg = mocks.executionReport.findFirst.mock.calls[0]?.[0]
    expect(callArg?.select).toBeDefined()
    expect('bodyMarkdown' in (callArg?.select ?? {})).toBe(false)
  })
})
