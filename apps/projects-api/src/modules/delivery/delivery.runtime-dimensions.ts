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
 * queries (sync links by session, task origins by execution). Semantic
 * lifecycle fields are never touched here. Origins stay per execution:
 * an execution must never borrow todo health from another session's
 * tasks on the same issue.
 */

export type SessionLinkCounts = { fresh: number; stale: number }
export type ExecutionOriginCounts = { native: boolean; projects: boolean }

export type TodoSourceBatch = {
  linksBySession: Map<string, SessionLinkCounts>
  originsByExecution: Map<string, ExecutionOriginCounts>
}

type LinkRow = {
  harness_session_id: string
  total: bigint
  stale: bigint
}

type OriginRow = {
  origin: string
  assigned_id: string | null
  created_id: string | null
}

export async function fetchTodoSourceBatch(
  tenantId: string,
  sessionIds: string[],
  executionIds: string[]
): Promise<TodoSourceBatch> {
  const linksBySession = new Map<string, SessionLinkCounts>()
  const originsByExecution = new Map<string, ExecutionOriginCounts>()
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
  if (executionIds.length > 0) {
    const rows = await prisma.$queryRaw<OriginRow[]>(Prisma.sql`
      SELECT task.origin, task.assigned_execution_id AS assigned_id,
        task.created_by_execution_id AS created_id
      FROM projects_run_tasks task
      WHERE task.tenant_id = ${tenantId}
        AND (task.assigned_execution_id IN (${Prisma.join(executionIds)})
          OR task.created_by_execution_id IN (${Prisma.join(executionIds)}))
      GROUP BY task.origin, task.assigned_execution_id, task.created_by_execution_id
    `)
    for (const row of rows) {
      for (const executionId of [row.assigned_id, row.created_id]) {
        if (!executionId) continue
        const entry = originsByExecution.get(executionId) ?? {
          native: false,
          projects: false,
        }
        if (row.origin === 'harness') entry.native = true
        else entry.projects = true
        originsByExecution.set(executionId, entry)
      }
    }
  }
  return { linksBySession, originsByExecution }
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
    executionIds: string[]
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
  const executionIds = [...new Set(executions.map((execution) => execution.id))]
  let batch: TodoSourceBatch
  try {
    batch = await deps.fetchTodoBatch(tenantId, sessionIds, executionIds)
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
    const origins = batch.originsByExecution.get(execution.id) ?? {
      native: false,
      projects: false,
    }
    return {
      ...execution,
      runtime: projectRuntimeDimensions({
        verdict,
        freshLinks: links.fresh,
        staleLinks: links.stale,
        hasNativeTasks: links.fresh + links.stale > 0 || origins.native,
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
