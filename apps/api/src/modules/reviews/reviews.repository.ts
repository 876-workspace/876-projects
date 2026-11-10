import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { startCorrectionAttempt } from '../run-tasks/index.js'

export type ExecutionReviewRow = {
  id: string
  tenantId: string
  executionId: string
  sourceReportId: string | null
  reviewerUserId: string | null
  reviewerExecutionId: string | null
  verdict: string
  summaryMarkdown: string
  reviewedRevision: string | null
  reviewedCriteria: unknown
  verificationIds: unknown
  briefContentHash: string | null
  provenance: string
  escaped: boolean
  sourceRef: string | null
  createdAt: bigint
}

export type ReviewFindingRow = {
  id: string
  tenantId: string
  reviewId: string
  executionId: string
  briefId: string | null
  position: number
  title: string
  descriptionMarkdown: string
  category: string
  severity: string
  status: string
  cause: string
  attribution: string
  evidence: unknown
  criterionId: string | null
  provenance: string
  escaped: boolean
  machineKey: string | null
  updatedByUserId: string | null
  updatedByExecutionId: string | null
  linkedIssueId: string | null
  dismissReason: string | null
  createdAt: bigint
  updatedAt: bigint
}

export type FindingRemediationRow = {
  id: string
  tenantId: string
  findingId: string
  correctionTaskId: string | null
  executionId: string | null
  verificationId: string | null
  outcome: string
  noteMarkdown: string | null
  createdAt: bigint
}

export type ReviewFindingWithRemediationsRow = ReviewFindingRow & {
  remediations?: FindingRemediationRow[]
}

export type ReportClassificationRow = {
  id: string
  tenantId: string
  executionId: string
  execution: {
    id: string
    role: string
    briefId: string | null
    taskId: string | null
    modelKey: string | null
    rawModelIdentifier: string | null
    harnessKey: string | null
    reasoningEffort: string | null
    rawReasoningEffort: string | null
    task: {
      id: string
      taskClass: string | null
    } | null
  }
}

export type ListFindingsFilters = {
  executionId?: string
  /** Findings of any of these Executions (resolved from a Run or model filter). */
  executionIds?: string[]
  /** Findings with a remediation on this Correction task. */
  correctionTaskId?: string
  briefId?: string
  status?: string
  severity?: string
  category?: string
}

export async function createReviewWithFindings(
  review: ExecutionReviewRow,
  findings: ReviewFindingRow[],
  remediations: FindingRemediationRow[] = []
): Promise<{ review: ExecutionReviewRow; findings: ReviewFindingRow[] }> {
  return prisma.$transaction(async (tx) => {
    const createdReview = await tx.executionReview.create({
      data: review as Prisma.ExecutionReviewUncheckedCreateInput,
    })
    const createdFindings: ReviewFindingRow[] = []
    for (const finding of findings) {
      const createdFinding = await tx.reviewFinding.create({
        data: finding as Prisma.ReviewFindingUncheckedCreateInput,
      })
      createdFindings.push(createdFinding as ReviewFindingRow)
    }
    for (const remediation of remediations) {
      await tx.findingRemediation.create({
        data: remediation as Prisma.FindingRemediationUncheckedCreateInput,
      })
    }
    return {
      review: createdReview as ExecutionReviewRow,
      findings: createdFindings,
    }
  })
}

export async function retrieveReviewBySourceRef(
  tenantId: string,
  sourceRef: string
): Promise<{
  review: ExecutionReviewRow
  findings: ReviewFindingRow[]
} | null> {
  const row = await prisma.executionReview.findUnique({
    where: {
      tenantId_sourceRef: {
        tenantId,
        sourceRef,
      },
    },
    include: {
      findings: {
        orderBy: { position: 'asc' },
      },
    },
  })
  if (!row) return null
  const { findings, ...review } = row
  return {
    review: review as ExecutionReviewRow,
    findings: findings as ReviewFindingRow[],
  }
}

export async function listReviewsForExecution(
  tenantId: string,
  executionId: string
): Promise<ExecutionReviewRow[]> {
  const rows = await prisma.executionReview.findMany({
    where: { tenantId, executionId },
    orderBy: { createdAt: 'desc' },
  })
  return rows as ExecutionReviewRow[]
}

export async function retrieveFinding(
  tenantId: string,
  id: string
): Promise<ReviewFindingWithRemediationsRow | null> {
  const row = await prisma.reviewFinding.findFirst({
    where: { tenantId, id },
    include: {
      remediations: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      },
    },
  })
  return row as ReviewFindingWithRemediationsRow | null
}

export async function listFindings(
  tenantId: string,
  filters: ListFindingsFilters = {}
): Promise<ReviewFindingWithRemediationsRow[]> {
  const rows = await prisma.reviewFinding.findMany({
    where: {
      tenantId,
      ...(filters.executionId ? { executionId: filters.executionId } : {}),
      ...(filters.executionIds
        ? { executionId: { in: filters.executionIds } }
        : {}),
      ...(filters.correctionTaskId
        ? {
            remediations: {
              some: { tenantId, correctionTaskId: filters.correctionTaskId },
            },
          }
        : {}),
      ...(filters.briefId ? { briefId: filters.briefId } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.severity ? { severity: filters.severity } : {}),
      ...(filters.category ? { category: filters.category } : {}),
    },
    include: {
      remediations: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      },
    },
    orderBy: [{ createdAt: 'asc' }, { position: 'asc' }],
  })
  return rows as ReviewFindingWithRemediationsRow[]
}

/** Machine keys already recorded for an Execution, in one query. */
export async function listMachineKeys(
  tenantId: string,
  executionId: string,
  keys: string[]
): Promise<Set<string>> {
  const rows = await prisma.reviewFinding.findMany({
    where: { tenantId, executionId, machineKey: { in: keys } },
    select: { machineKey: true },
  })
  return new Set(rows.flatMap((r) => (r.machineKey ? [r.machineKey] : [])))
}

export async function createRemediations(
  remediations: FindingRemediationRow[]
): Promise<FindingRemediationRow[]> {
  return prisma.$transaction(async (tx) => {
    const created: FindingRemediationRow[] = []
    for (const remediation of remediations) {
      const row = await tx.findingRemediation.create({
        data: remediation as Prisma.FindingRemediationUncheckedCreateInput,
      })
      created.push(row as FindingRemediationRow)
    }
    return created
  })
}

export async function updateFindingWithRemediation(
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
): Promise<ReviewFindingWithRemediationsRow> {
  return prisma.$transaction(async (tx) => {
    await tx.findingRemediation.create({
      data: remediation as Prisma.FindingRemediationUncheckedCreateInput,
    })
    const updated = await tx.reviewFinding.update({
      where: { id: findingId },
      data: {
        status: patch.status,
        updatedAt: patch.updatedAt,
        updatedByUserId: patch.updatedByUserId,
        updatedByExecutionId: patch.updatedByExecutionId,
        ...(patch.dismissReason !== undefined
          ? { dismissReason: patch.dismissReason }
          : {}),
      },
      include: {
        remediations: {
          where: { tenantId },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    })
    return updated as ReviewFindingWithRemediationsRow
  })
}

export async function listFindingsForCorrection(
  tenantId: string,
  correctionTaskId: string
): Promise<ReviewFindingWithRemediationsRow[]> {
  const rows = await prisma.reviewFinding.findMany({
    where: {
      tenantId,
      remediations: {
        some: {
          tenantId,
          correctionTaskId,
        },
      },
    },
    include: {
      remediations: {
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      },
    },
    orderBy: [{ createdAt: 'asc' }, { position: 'asc' }],
  })
  return rows as ReviewFindingWithRemediationsRow[]
}

export async function bindExecutionToCorrectionTask(params: {
  tenantId: string
  executionId: string
  runId: string
  correctionTaskId: string
  nowSec: bigint
  remediations: FindingRemediationRow[]
}): Promise<{ remediations: FindingRemediationRow[] }> {
  return prisma.$transaction(async (tx) => {
    await tx.execution.update({
      where: { id: params.executionId },
      data: {
        taskId: params.correctionTaskId,
        updatedAt: params.nowSec,
      },
    })
    await tx.runTask.update({
      where: { id: params.correctionTaskId },
      data: {
        assignedExecutionId: params.executionId,
        updatedAt: params.nowSec,
      },
    })
    await startCorrectionAttempt(tx, {
      tenantId: params.tenantId,
      taskId: params.correctionTaskId,
      runId: params.runId,
      executionId: params.executionId,
      startedAt: params.nowSec,
    })
    const createdRemediations: FindingRemediationRow[] = []
    for (const remediation of params.remediations) {
      const row = await tx.findingRemediation.create({
        data: remediation as Prisma.FindingRemediationUncheckedCreateInput,
      })
      createdRemediations.push(row as FindingRemediationRow)
    }
    return { remediations: createdRemediations }
  })
}

export async function retrieveReportForClassification(
  tenantId: string,
  reportId: string
): Promise<ReportClassificationRow | null> {
  const row = await prisma.executionReport.findFirst({
    where: { tenantId, id: reportId },
    select: {
      id: true,
      tenantId: true,
      executionId: true,
      execution: {
        select: {
          id: true,
          role: true,
          briefId: true,
          taskId: true,
          modelKey: true,
          rawModelIdentifier: true,
          harnessKey: true,
          reasoningEffort: true,
          rawReasoningEffort: true,
          task: {
            select: {
              id: true,
              taskClass: true,
            },
          },
        },
      },
    },
  })
  return row as ReportClassificationRow | null
}

export async function listReviewsWithFindingsForTenant(
  tenantId: string,
  executionIds?: string[]
): Promise<Array<ExecutionReviewRow & { findings: ReviewFindingRow[] }>> {
  const rows = await prisma.executionReview.findMany({
    where: {
      tenantId,
      ...(executionIds ? { executionId: { in: executionIds } } : {}),
    },
    include: { findings: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as Array<ExecutionReviewRow & { findings: ReviewFindingRow[] }>
}

export async function listRemediationsForTenant(
  tenantId: string,
  executionIds?: string[]
): Promise<FindingRemediationRow[]> {
  const rows = await prisma.findingRemediation.findMany({
    where: {
      tenantId,
      ...(executionIds ? { executionId: { in: executionIds } } : {}),
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as FindingRemediationRow[]
}
