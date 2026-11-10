import type { ProjectsClient } from './client.js'
import type { ReviewFinding } from './types/reviews.js'

export type CorrectionHandoff = {
  originalBriefId: string
  correctionTaskId: string
  sourceExecutionIds: string[]
  /** Empty until a worker is bound. */
  correctiveExecutionIds: string[]
  findingIds: string[]
  sourceReportIds: string[]
  correctiveReportIds: string[]
  /** headRevision of the source Execution's change record; null when unknown. */
  sourceRevision: string | null
  baseRevision: string | null
  /** The findings' evidence items, unchanged. */
  evidenceReferences: unknown[]
  expectedBehavior: string
  correctionRequirements: string
  evidenceStatus: 'available' | 'partial' | 'unavailable'
}

const unique = (values: Array<string | null | undefined>): string[] => [
  ...new Set(values.filter((value): value is string => Boolean(value))),
]

export async function getCorrectionHandoff(
  client: ProjectsClient,
  organizationId: string,
  correctionTaskId: string
): Promise<CorrectionHandoff> {
  const [task, attempts, allFindings] = await Promise.all([
    client.delivery.tasks.retrieve(organizationId, correctionTaskId),
    client.delivery.tasks.attempts(organizationId, correctionTaskId),
    client.reviews.findings.list(organizationId),
  ])

  const findings: ReviewFinding[] = allFindings.filter((finding) =>
    finding.remediations.some(
      (remediation) => remediation.correctionTaskId === correctionTaskId
    )
  )
  const sourceExecutionIds = unique(
    findings.map((finding) => finding.executionId)
  )
  const correctiveExecutionIds = unique([
    ...attempts.data.map((attempt) => attempt.executionId),
    ...findings.flatMap((finding) =>
      finding.remediations
        .filter(
          (remediation) => remediation.correctionTaskId === correctionTaskId
        )
        .map((remediation) => remediation.executionId)
    ),
    task.assignedExecutionId,
  ]).filter((id) => !sourceExecutionIds.includes(id))

  const classifiedReports = async (executionIds: string[]) => {
    const lists = await Promise.all(
      executionIds.map((executionId) =>
        client.delivery.executions.reports.list(organizationId, executionId)
      )
    )
    return Promise.all(
      lists
        .flatMap((list) => list.data)
        .map(async (report) => ({
          id: report.id,
          classification: await client.reviews.reports.work(
            organizationId,
            report.id
          ),
        }))
    )
  }
  const [sourceReports, correctiveReports] = await Promise.all([
    classifiedReports(sourceExecutionIds),
    classifiedReports(correctiveExecutionIds),
  ])

  const attributions = await Promise.all(
    sourceExecutionIds.map(async (executionId) => {
      const result = await client.delivery.attribution.get(organizationId, {
        executionId,
      })
      return 'change' in result ? (result.change ?? null) : null
    })
  )
  const headRevisions = attributions.map(
    (change) => change?.headRevision ?? null
  )
  const baseRevisions = attributions.map(
    (change) => change?.baseRevision ?? null
  )

  const checks = [
    ...headRevisions.map((revision) => revision !== null),
    ...findings.map((finding) => finding.evidence.length > 0),
  ]
  const satisfied = checks.filter(Boolean).length
  const evidenceStatus: CorrectionHandoff['evidenceStatus'] =
    checks.length > 0 && satisfied === checks.length
      ? 'available'
      : satisfied > 0
        ? 'partial'
        : 'unavailable'

  return {
    originalBriefId: findings.find((finding) => finding.briefId)?.briefId ?? '',
    correctionTaskId,
    sourceExecutionIds,
    correctiveExecutionIds,
    findingIds: findings.map((finding) => finding.id),
    sourceReportIds: sourceReports
      .filter((report) => report.classification.work !== 'corrective')
      .map((report) => report.id),
    correctiveReportIds: correctiveReports
      .filter((report) => report.classification.work === 'corrective')
      .map((report) => report.id),
    sourceRevision: headRevisions.find((revision) => revision !== null) ?? null,
    baseRevision: baseRevisions.find((revision) => revision !== null) ?? null,
    evidenceReferences: findings.flatMap((finding) => finding.evidence),
    expectedBehavior: task.description,
    correctionRequirements: task.content ?? '',
    evidenceStatus,
  }
}
