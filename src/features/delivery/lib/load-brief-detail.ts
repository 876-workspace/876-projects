import 'server-only'
import type {
  Brief,
  BriefRevision,
  ClientError,
  Execution,
  ExecutionReportSummary,
  PhaseNote,
  Run,
  Verification,
} from '@876/projects/contracts'
import { projects } from '@/lib/clients/projects'

export type BriefDetailSectionErrors = {
  revisions?: string
  notes?: string
  executions?: string
  reports?: string
  checks?: string
}

export type BriefDetailData = {
  brief: Brief
  run: Run | null
  revisions: BriefRevision[]
  notes: PhaseNote[]
  executions: Execution[]
  reports: ExecutionReportSummary[]
  checks: Verification[]
  /** Parts of the page that could not be loaded; shown instead of "none recorded". */
  problems: string[]
  /** Per-section load errors so failed sections never render "No ... recorded." */
  sectionErrors: BriefDetailSectionErrors
}

export type BriefDetailResult =
  | { data: BriefDetailData; error: null }
  | { data: null; error: ClientError }

export async function loadBriefDetail(
  orgId: string,
  briefId: string
): Promise<BriefDetailResult> {
  const delivery = projects.delivery
  const [briefRes, revisionsRes, notesRes, executionsRes] = await Promise.all([
    delivery.briefs.retrieve(orgId, briefId),
    delivery.briefs.revisions(orgId, briefId),
    delivery.briefs.notes.list(orgId, briefId, { limit: 500 }),
    delivery.briefs.executions(orgId, briefId),
  ])
  if (briefRes.error) return briefRes

  const brief = briefRes.data
  const problems: string[] = []
  const sectionErrors: BriefDetailSectionErrors = {}
  if (revisionsRes.error) {
    const message = 'Revision history could not be loaded.'
    problems.push(message)
    sectionErrors.revisions = message
  }
  if (notesRes.error) {
    const message = 'Notes could not be loaded.'
    problems.push(message)
    sectionErrors.notes = message
  }
  if (executionsRes.error) {
    const message = 'Attempts could not be loaded.'
    problems.push(message)
    sectionErrors.executions = message
  }

  const executions = executionsRes.error
    ? []
    : [...executionsRes.data.data].sort(
        (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)
      )
  const executionIds = new Set(executions.map((execution) => execution.id))
  // The Brief keeps its attempts when a retry starts in a new Run, so reports
  // and checks come from every Run an attempt ran in, plus its current one.
  const runIds = [
    ...new Set([
      ...(brief.runId ? [brief.runId] : []),
      ...executions.map((execution) => execution.runId),
    ]),
  ]
  const perRun = await Promise.all(
    runIds.map(async (runId) => {
      const [reportsRes, checksRes] = await Promise.all([
        delivery.reports.listByRun(orgId, runId, { limit: 100 }),
        delivery.verifications.list(orgId, runId),
      ])
      return { runId, reportsRes, checksRes }
    })
  )
  const reports: ExecutionReportSummary[] = []
  const checks: Verification[] = []
  const reportErrors: string[] = []
  const checkErrors: string[] = []
  for (const { runId, reportsRes, checksRes } of perRun) {
    if (reportsRes.error) {
      const message = `Reports of Run ${runId} could not be loaded.`
      problems.push(message)
      reportErrors.push(message)
    } else
      reports.push(
        ...reportsRes.data.data.filter((report) =>
          executionIds.has(report.executionId)
        )
      )
    if (checksRes.error) {
      const message = `Checks of Run ${runId} could not be loaded.`
      problems.push(message)
      checkErrors.push(message)
    } else
      checks.push(
        ...checksRes.data.data.filter((check) => check.briefId === brief.id)
      )
  }
  if (reportErrors.length > 0) sectionErrors.reports = reportErrors.join(' ')
  if (checkErrors.length > 0) sectionErrors.checks = checkErrors.join(' ')

  const currentRunId = brief.runId ?? executions.at(-1)?.runId ?? null
  let run: Run | null = null
  if (currentRunId) {
    const runRes = await delivery.runs.retrieve(orgId, currentRunId)
    if (runRes.error) problems.push('The Run could not be loaded.')
    else run = runRes.data
  }

  return {
    data: {
      brief,
      run,
      revisions: revisionsRes.error ? [] : revisionsRes.data.data,
      notes: notesRes.error ? [] : notesRes.data.data,
      executions,
      reports,
      checks,
      problems,
      sectionErrors,
    },
    error: null,
  }
}
