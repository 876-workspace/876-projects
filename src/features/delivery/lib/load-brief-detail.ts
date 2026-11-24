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

export type BriefDetailData = {
  brief: Brief
  run: Run | null
  revisions: BriefRevision[]
  notes: PhaseNote[]
  executions: Execution[]
  reports: ExecutionReportSummary[]
  checks: Verification[]
}

export type BriefDetailResult =
  | { data: BriefDetailData; error: null }
  | { data: null; error: ClientError }

export async function loadBriefDetail(
  orgId: string,
  briefId: string
): Promise<BriefDetailResult> {
  const delivery = projects.delivery
  const [briefRes, revisionsRes, notesRes] = await Promise.all([
    delivery.briefs.retrieve(orgId, briefId),
    delivery.briefs.revisions(orgId, briefId),
    delivery.briefs.notes.list(orgId, briefId, { limit: 100 }),
  ])
  if (briefRes.error) return briefRes

  const brief = briefRes.data
  let run: Run | null = null
  let executions: Execution[] = []
  let reports: ExecutionReportSummary[] = []
  let checks: Verification[] = []

  if (brief.runId) {
    const [runRes, executionsRes, reportsRes, checksRes] = await Promise.all([
      delivery.runs.retrieve(orgId, brief.runId),
      delivery.executions.list(orgId, brief.runId),
      delivery.reports.listByRun(orgId, brief.runId, { limit: 100 }),
      delivery.verifications.list(orgId, brief.runId),
    ])
    if (!runRes.error) run = runRes.data
    if (!executionsRes.error) {
      executions = executionsRes.data.data
        .filter((execution) => execution.briefId === brief.id)
        .sort(
          (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)
        )
    }
    const executionIds = new Set(executions.map((execution) => execution.id))
    if (!reportsRes.error) {
      reports = reportsRes.data.data.filter((report) =>
        executionIds.has(report.executionId)
      )
    }
    if (!checksRes.error) {
      checks = checksRes.data.data.filter(
        (check) => check.briefId === brief.id || check.briefId === null
      )
    }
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
    },
    error: null,
  }
}
