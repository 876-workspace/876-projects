import type { ProjectsClient } from './client.js'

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
  const [taskResult, attemptsResult, findingsResult] = await Promise.all([
    client.delivery.tasks.retrieve(organizationId, correctionTaskId),
    client.delivery.tasks.attempts(organizationId, correctionTaskId),
    client.reviews.findings.list(organizationId, {
      correction: correctionTaskId,
    }),
  ])

  if (taskResult.error || !taskResult.data) {
    throw new Error(
      `Cannot read Correction task ${correctionTaskId}: ${
        taskResult.error?.message ?? 'no data returned'
      }`
    )
  }
  const task = taskResult.data

  // A failed read is missing data, never an empty success.
  let failedReads = 0
  let successfulReads = 0
  const note = (ok: boolean) => {
    if (ok) successfulReads += 1
    else failedReads += 1
  }

  const findings = findingsResult.data ?? []
  note(findingsResult.data !== null && !findingsResult.error)
  const attempts = attemptsResult.error ? [] : (attemptsResult.data?.data ?? [])
  note(!attemptsResult.error && Boolean(attemptsResult.data))

  const sourceExecutionIds = unique(
    findings.map((finding) => finding.executionId)
  )
  const correctiveExecutionIds = unique([
    ...attempts.map((attempt) => attempt.executionId),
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
    const reports = lists.flatMap((list) => {
      note(!list.error && Boolean(list.data))
      return list.data?.data ?? []
    })
    const classified = await Promise.all(
      reports.map(async (report) => {
        const classification = await client.reviews.reports.work(
          organizationId,
          report.id
        )
        note(!classification.error && Boolean(classification.data))
        return classification.data
          ? [{ id: report.id, work: classification.data.work }]
          : []
      })
    )
    return classified.flat()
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
      note(!result.error && Boolean(result.data))
      const data = result.data
      return data && 'change' in data ? (data.change ?? null) : null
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
    failedReads > 0
      ? successfulReads > 0
        ? 'partial'
        : 'unavailable'
      : checks.length > 0 && satisfied === checks.length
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
      .filter((report) => report.work !== 'corrective')
      .map((report) => report.id),
    correctiveReportIds: correctiveReports
      .filter((report) => report.work === 'corrective')
      .map((report) => report.id),
    sourceRevision: headRevisions.find((revision) => revision !== null) ?? null,
    baseRevision: baseRevisions.find((revision) => revision !== null) ?? null,
    evidenceReferences: findings.flatMap((finding) => finding.evidence),
    expectedBehavior: task.description,
    correctionRequirements: task.content ?? '',
    evidenceStatus,
  }
}
