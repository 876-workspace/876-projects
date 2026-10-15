import type { ExecutionReport } from '@876/projects/contracts'
import type { ProjectsError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import {
  listChecks,
  listReportsByRun,
  resolveEnabledTenant,
  retrieveExecution,
  retrieveRun,
} from '../delivery/index.js'
import * as repository from './runtime.repository.js'
import type {
  ExecutionItemWithCallRow,
  ExecutionTurnRow,
} from './runtime.repository.js'

export type TimelineEntry =
  | { entry: 'turn'; turn: ExecutionTurnRow }
  | { entry: 'item'; item: ExecutionItemWithCallRow }
  | {
      entry: 'semantic'
      id: string
      occurredAt: number
      title: string
      status: string
      source: 'verification' | 'report' | 'run'
      executionId: string | null
    }

export type ExecutionTimeline = {
  executionId: string
  runId: string
  turns: ExecutionTurnRow[]
  entries: TimelineEntry[]
  nextCursor: string | null
  hasMore: boolean
}

export type TimelineFilters = {
  turnId?: string
  kinds?: string[]
  limit?: number
  cursor?: string
}

async function resolveExecutionTenant(
  organizationId: string,
  executionId: string
): Promise<
  | { tenantId: string; execution: { id: string; runId: string } }
  | { error: ProjectsError }
> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { error: tenantResolution.error }
  const tenantId = tenantResolution.data.id
  const executionResolution = await retrieveExecution(
    organizationId,
    executionId
  )
  if (executionResolution.error !== null)
    return { error: executionResolution.error }
  return { tenantId, execution: executionResolution.data }
}

async function listAllReportsByRun(
  organizationId: string,
  runId: string
): Promise<ServiceResult<ExecutionReport[]>> {
  const items: ExecutionReport[] = []
  let startingAfter: string | undefined
  for (;;) {
    const page = await listReportsByRun(organizationId, runId, {
      limit: 100,
      ...(startingAfter === undefined ? {} : { startingAfter }),
    })
    if (page.error !== null) return { data: null, error: page.error }
    items.push(...page.data.items)
    const last = page.data.items[page.data.items.length - 1]
    if (!page.data.hasMore || last === undefined)
      return { data: items, error: null }
    startingAfter = last.id
  }
}

export async function listExecutionTurns(
  organizationId: string,
  executionId: string
): Promise<ServiceResult<ExecutionTurnRow[]>> {
  const resolved = await resolveExecutionTenant(organizationId, executionId)
  if ('error' in resolved) return { data: null, error: resolved.error }
  return {
    data: await repository.listTurnsByExecution(
      resolved.tenantId,
      resolved.execution.id
    ),
    error: null,
  }
}

export type ExecutionItemsPage = {
  items: ExecutionItemWithCallRow[]
  nextCursor: string | null
  hasMore: boolean
}

export async function listExecutionItems(
  organizationId: string,
  executionId: string,
  filters: TimelineFilters = {}
): Promise<ServiceResult<ExecutionItemsPage>> {
  const resolved = await resolveExecutionTenant(organizationId, executionId)
  if ('error' in resolved) return { data: null, error: resolved.error }
  const limit = Math.min(Math.max(filters.limit ?? 200, 1), 1000)
  const rows = await repository.listItemsByExecution(
    resolved.tenantId,
    resolved.execution.id,
    {
      ...(filters.turnId !== undefined ? { turnId: filters.turnId } : {}),
      ...(filters.kinds !== undefined ? { kinds: filters.kinds } : {}),
      ...(filters.cursor !== undefined ? { cursor: filters.cursor } : {}),
      limit: limit + 1,
    }
  )
  const hasMore = rows.length > limit
  const items = hasMore ? rows.slice(0, limit) : rows
  const last = items[items.length - 1]
  return {
    data: {
      items,
      nextCursor: hasMore && last ? repository.itemCursorFor(last) : null,
      hasMore,
    },
    error: null,
  }
}

function entryTime(entry: TimelineEntry): number {
  if (entry.entry === 'turn') return Number(entry.turn.startedAt)
  if (entry.entry === 'item') return Number(entry.item.startedAt)
  return entry.occurredAt
}

/**
 * Execution timeline: runtime turns and items interleaved with the
 * semantic work record (verification checks, execution reports, run
 * transitions). Semantic entries are derived at read time — no write
 * coupling between the Projects plane and the runtime plane.
 */
export async function getExecutionTimeline(
  organizationId: string,
  executionId: string,
  filters: TimelineFilters = {}
): Promise<ServiceResult<ExecutionTimeline>> {
  const resolved = await resolveExecutionTenant(organizationId, executionId)
  if ('error' in resolved) return { data: null, error: resolved.error }
  const { tenantId, execution } = resolved

  const limit = Math.min(Math.max(filters.limit ?? 200, 1), 1000)
  const [turns, itemsPlusOne, checksResolution, reportsResolution, runResolution] =
    await Promise.all([
      repository.listTurnsByExecution(tenantId, executionId),
      repository.listItemsByExecution(tenantId, executionId, {
        ...(filters.turnId !== undefined ? { turnId: filters.turnId } : {}),
        ...(filters.kinds !== undefined ? { kinds: filters.kinds } : {}),
        ...(filters.cursor !== undefined ? { cursor: filters.cursor } : {}),
        limit: limit + 1,
      }),
      listChecks(organizationId, execution.runId),
      listAllReportsByRun(organizationId, execution.runId),
      retrieveRun(organizationId, execution.runId),
    ])
  if (checksResolution.error !== null)
    return { data: null, error: checksResolution.error }
  if (reportsResolution.error !== null)
    return { data: null, error: reportsResolution.error }
  if (runResolution.error !== null)
    return { data: null, error: runResolution.error }
  const checks = checksResolution.data
  const reports = reportsResolution.data
  const run = runResolution.data
  const hasMore = itemsPlusOne.length > limit
  const items = hasMore ? itemsPlusOne.slice(0, limit) : itemsPlusOne

  const semantic: TimelineEntry[] = []
  for (const check of checks) {
    if (check.executionId !== null && check.executionId !== executionId)
      continue
    const at = check.verifiedAt ?? check.updatedAt ?? check.createdAt
    semantic.push({
      entry: 'semantic',
      id: `verification:${check.id}`,
      occurredAt: at,
      title:
        check.status === 'passed'
          ? `Verified: ${check.name}`
          : check.status === 'failed'
            ? `Verification failed: ${check.name}`
            : `Verification ${check.status}: ${check.name}`,
      status:
        check.status === 'passed'
          ? 'completed'
          : check.status === 'failed'
            ? 'failed'
            : 'in_progress',
      source: 'verification',
      executionId: check.executionId,
    })
  }
  for (const report of reports) {
    if (report.executionId !== executionId) continue
    semantic.push({
      entry: 'semantic',
      id: `report:${report.id}`,
      occurredAt: report.submittedAt,
      title: report.title || 'Execution report',
      status: 'completed',
      source: 'report',
      executionId: report.executionId,
    })
  }
  if (run.startedAt !== null)
    semantic.push({
      entry: 'semantic',
      id: `run:${run.id}:started`,
      occurredAt: run.startedAt,
      title: `Run started: ${run.title}`,
      status: 'completed',
      source: 'run',
      executionId: null,
    })
  if (run.completedAt !== null)
    semantic.push({
      entry: 'semantic',
      id: `run:${run.id}:completed`,
      occurredAt: run.completedAt,
      title: `Run ${run.status}: ${run.title}`,
      status: run.status === 'completed' ? 'completed' : 'failed',
      source: 'run',
      executionId: null,
    })

  const entries: TimelineEntry[] = [
    ...items.map(
      (item): TimelineEntry => ({ entry: 'item', item })
    ),
    ...semantic,
  ].sort((a, b) => entryTime(a) - entryTime(b))

  const last = items[items.length - 1]
  return {
    data: {
      executionId,
      runId: execution.runId,
      turns,
      entries,
      nextCursor: hasMore && last ? repository.itemCursorFor(last) : null,
      hasMore,
    },
    error: null,
  }
}
