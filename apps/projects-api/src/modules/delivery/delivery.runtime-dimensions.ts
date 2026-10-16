import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type {
  ActiveDeliveryWork,
  ActiveExecutionSummary,
} from '@876/projects/contracts'
import { projectRuntimeDimensions } from '@876/projects/runtime/projection'
import type { AdmissionVerdict } from '@876/projects/admission'
import { deriveExecutionAdmission } from './delivery.admission.service.js'

/**
 * Live execution dimensions (§12.3) batch attach. Admission verdicts are
 * read-time per execution; todo-source bookkeeping comes from two batch
 * queries (sync links by session, task origins by issue). Semantic
 * lifecycle fields are never touched here.
 */

export type SessionLinkCounts = { fresh: number; stale: number }
export type IssueOriginCounts = { native: boolean; projects: boolean }

export type TodoSourceBatch = {
  linksBySession: Map<string, SessionLinkCounts>
  originsByIssue: Map<string, IssueOriginCounts>
}

type LinkRow = {
  harness_session_id: string
  total: bigint
  stale: bigint
}

type OriginRow = {
  issue_id: string
  origin: string
  total: bigint
}

export async function fetchTodoSourceBatch(
  tenantId: string,
  sessionIds: string[],
  issueIds: string[]
): Promise<TodoSourceBatch> {
  const linksBySession = new Map<string, SessionLinkCounts>()
  const originsByIssue = new Map<string, IssueOriginCounts>()
  if (sessionIds.length > 0) {
    const rows = await prisma.$queryRaw<LinkRow[]>(Prisma.sql`
      SELECT link.harness_session_id, COUNT(*) AS total,
        COUNT(*) FILTER (WHERE COALESCE((link.metadata->>'stale')::boolean, FALSE)) AS stale
      FROM projects_run_task_sync_links link
      WHERE link.tenant_id = ${tenantId}
        AND link.harness_session_id IN (${Prisma.join(sessionIds)})
      GROUP BY link.harness_session_id
    `)
    for (const row of rows)
      linksBySession.set(row.harness_session_id, {
        fresh: Number(row.total) - Number(row.stale),
        stale: Number(row.stale),
      })
  }
  if (issueIds.length > 0) {
    const rows = await prisma.$queryRaw<OriginRow[]>(Prisma.sql`
      SELECT task.issue_id, task.origin, COUNT(*) AS total
      FROM projects_run_tasks task
      WHERE task.tenant_id = ${tenantId}
        AND task.issue_id IN (${Prisma.join(issueIds)})
      GROUP BY task.issue_id, task.origin
    `)
    for (const row of rows) {
      const entry = originsByIssue.get(row.issue_id) ?? {
        native: false,
        projects: false,
      }
      if (row.origin === 'harness') entry.native = true
      else entry.projects = true
      originsByIssue.set(row.issue_id, entry)
    }
  }
  return { linksBySession, originsByIssue }
}

export type RuntimeDimensionsDeps = {
  deriveAdmission: (
    tenantId: string,
    executionId: string,
    now: number
  ) => Promise<{
    data: (AdmissionVerdict & { executionId: string }) | null
    error: unknown
  }>
  fetchTodoBatch: (
    tenantId: string,
    sessionIds: string[],
    issueIds: string[]
  ) => Promise<TodoSourceBatch>
}

const defaultDeps: RuntimeDimensionsDeps = {
  deriveAdmission: deriveExecutionAdmission,
  fetchTodoBatch: fetchTodoSourceBatch,
}

/**
 * Attach `runtime` dimensions to every execution in the page. Admission
 * failures leave the execution untouched (existing presence/display
 * still render) — a dimensions outage must never blank the Live view.
 */
export async function attachRuntimeDimensions(
  tenantId: string,
  items: ActiveDeliveryWork[],
  now: number,
  deps: RuntimeDimensionsDeps = defaultDeps
): Promise<ActiveDeliveryWork[]> {
  const executions = items.flatMap((item) => [
    ...item.activeExecutions,
    ...(item.orchestrator ? [item.orchestrator] : []),
  ])
  if (executions.length === 0) return items
  const sessionIds = [
    ...new Set(
      executions.flatMap((execution) =>
        execution.harnessSessionId ? [execution.harnessSessionId] : []
      )
    ),
  ]
  const issueIds = [...new Set(items.map((item) => item.issue.id))]
  let batch: TodoSourceBatch
  try {
    batch = await deps.fetchTodoBatch(tenantId, sessionIds, issueIds)
  } catch {
    return items
  }
  const verdicts = new Map<string, AdmissionVerdict>()
  await Promise.all(
    executions.map(async (execution) => {
      try {
        const result = await deps.deriveAdmission(tenantId, execution.id, now)
        if (result.data) verdicts.set(execution.id, result.data)
      } catch {
        // Leave this execution untouched; others still attach.
      }
    })
  )
  const attach = (
    item: ActiveDeliveryWork,
    execution: ActiveExecutionSummary
  ): ActiveExecutionSummary => {
    const verdict = verdicts.get(execution.id)
    if (!verdict) return execution
    const links = execution.harnessSessionId
      ? (batch.linksBySession.get(execution.harnessSessionId) ?? {
          fresh: 0,
          stale: 0,
        })
      : { fresh: 0, stale: 0 }
    const origins = batch.originsByIssue.get(item.issue.id) ?? {
      native: false,
      projects: false,
    }
    return {
      ...execution,
      runtime: projectRuntimeDimensions({
        verdict,
        freshLinks: links.fresh,
        staleLinks: links.stale,
        hasNativeTasks: origins.native,
        hasProjectsTasks: origins.projects,
      }),
    }
  }
  return items.map((item) => ({
    ...item,
    orchestrator: item.orchestrator
      ? attach(item, item.orchestrator)
      : item.orchestrator,
    activeExecutions: item.activeExecutions.map((execution) =>
      attach(item, execution)
    ),
  }))
}
