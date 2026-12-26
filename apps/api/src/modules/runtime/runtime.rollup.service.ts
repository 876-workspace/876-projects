import { addCounts } from '@876/projects'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import type { ServiceResult } from '../../http/result.js'
import {
  listExecutions,
  resolveEnabledTenant,
  retrieveRun,
} from '../delivery/index.js'
import {
  listAttemptsByRun,
  type RunTaskAttemptWindow,
} from '../run-tasks/index.js'
import * as repository from './runtime.repository.js'
import type { ExecutionItemWithCallRow } from './runtime.repository.js'
import type { ExecutionTurnRow } from './runtime.repository.js'

export type RollupWindow = {
  start: number | null
  end: number | null
}

export type ComputedTaskRollup = {
  taskId: string
  executionId: string | null
  window: RollupWindow
  elapsedMs: number
  modelMs: number
  toolMs: number
  humanWaitMs: number
  quietMs: number
  toolCount: number
  failedTools: number
  editCount: number
  filesTouched: number
  tokensIn: number | null
  tokensOut: number | null
}

type Span = { start: number; end: number }

function spanOf(
  startedAt: bigint,
  endedAt: bigint | null,
  now: number
): Span | null {
  const start = Number(startedAt)
  if (!Number.isFinite(start)) return null
  const end =
    endedAt !== null && Number.isFinite(Number(endedAt)) ? Number(endedAt) : now
  if (end < start) return null
  return { start, end }
}

function unionMs(spans: Span[]): number {
  const sorted = [...spans].sort((a, b) => a.start - b.start)
  let total = 0
  let cursor: Span | null = null
  for (const span of sorted) {
    if (!cursor || span.start > cursor.end) {
      if (cursor) total += cursor.end - cursor.start
      cursor = { ...span }
    } else if (span.end > cursor.end) {
      cursor.end = span.end
    }
  }
  if (cursor) total += cursor.end - cursor.start
  return total
}

const TOOL_ITEM_KINDS = new Set(['tool_call', 'command', 'mcp_call', 'edit'])
const MODEL_ITEM_KINDS = new Set(['model_call'])

function filePathsOf(item: ExecutionItemWithCallRow): string[] {
  const attrs = item.safeAttributesJson as Record<string, unknown> | null
  if (!attrs) return []
  const raw = attrs.filePaths ?? attrs.file_paths
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (value): value is string => typeof value === 'string' && value.length > 0
  )
}

/**
 * Pure rollup computation over one task's attempts and the run's
 * runtime items/turns. Windows come from attempt/task timestamps;
 * items join by execution and time overlap. Parallel tasks overlap,
 * so every rollup stays explicitly derived.
 */
export function computeTaskRollup(
  taskId: string,
  attempts: RunTaskAttemptWindow[],
  itemsByExecution: Map<string, ExecutionItemWithCallRow[]>,
  turnsByExecution: Map<string, ExecutionTurnRow[]>,
  now: number
): ComputedTaskRollup {
  const windows: { start: number; end: number; executionId: string | null }[] =
    []
  const executionIds = new Set<string>()
  for (const attempt of attempts) {
    const startRaw =
      attempt.startedAt ?? attempt.taskStartedAt ?? attempt.createdAt
    const endRaw =
      attempt.completedAt ??
      attempt.taskCompletedAt ??
      attempt.taskCanceledAt ??
      null
    if (startRaw === null) continue
    const start = Number(startRaw)
    if (!Number.isFinite(start)) continue
    const end =
      endRaw !== null && Number.isFinite(Number(endRaw)) ? Number(endRaw) : now
    if (end < start) continue
    windows.push({
      start,
      end,
      executionId: attempt.executionId ?? attempt.taskAssignedExecutionId,
    })
    const executionId = attempt.executionId ?? attempt.taskAssignedExecutionId
    if (executionId) executionIds.add(executionId)
  }

  const empty: ComputedTaskRollup = {
    taskId,
    executionId: null,
    window: { start: null, end: null },
    elapsedMs: 0,
    modelMs: 0,
    toolMs: 0,
    humanWaitMs: 0,
    quietMs: 0,
    toolCount: 0,
    failedTools: 0,
    editCount: 0,
    filesTouched: 0,
    tokensIn: null,
    tokensOut: null,
  }
  if (windows.length === 0) return empty

  const windowStart = Math.min(...windows.map((window) => window.start))
  const windowEnd = Math.max(...windows.map((window) => window.end))
  const joined = windows.flatMap((window) =>
    [...executionIds]
      .flatMap((executionId) => itemsByExecution.get(executionId) ?? [])
      .filter((item) => {
        const start = Number(item.startedAt)
        return start >= window.start && start <= window.end
      })
  )
  const seen = new Set<string>()
  const items = joined.filter((item) =>
    seen.has(item.id) ? false : (seen.add(item.id), true)
  )

  let modelMs = 0
  let toolMs = 0
  let humanWaitMs = 0
  let toolCount = 0
  let failedTools = 0
  let editCount = 0
  const files = new Set<string>()
  let tokensIn: number | null = null
  let tokensOut: number | null = null
  const covered: Span[] = []
  for (const item of items) {
    const span = spanOf(item.startedAt, item.endedAt, now)
    if (span) covered.push(span)
    const duration = span !== null ? span.end - span.start : 0
    if (MODEL_ITEM_KINDS.has(item.kind)) {
      modelMs += duration
      if (item.modelCall) {
        tokensIn = addCounts(tokensIn, item.modelCall.tokensIn)
        tokensOut = addCounts(tokensOut, item.modelCall.tokensOut)
      }
    } else if (TOOL_ITEM_KINDS.has(item.kind)) {
      toolMs += duration
      toolCount += 1
      if (item.status === 'failed') failedTools += 1
      if (item.kind === 'edit') {
        editCount += 1
        for (const path of filePathsOf(item)) files.add(path)
      }
    } else if (item.kind === 'approval') {
      humanWaitMs += duration
    }
  }
  // Open turns cover long generations with no inner events; without
  // them a healthy working turn would read as quiet time.
  for (const executionId of executionIds) {
    for (const turn of turnsByExecution.get(executionId) ?? []) {
      const turnStart = Number(turn.startedAt)
      if (turnStart < windowStart || turnStart > windowEnd) continue
      const span = spanOf(turn.startedAt, turn.endedAt, now)
      if (span) covered.push(span)
    }
  }

  // Sources resolve whole seconds; rollups report milliseconds.
  const elapsedMs = Math.max(0, windowEnd - windowStart) * 1000
  return {
    taskId,
    executionId: executionIds.size === 1 ? [...executionIds][0]! : null,
    window: { start: windowStart, end: windowEnd },
    elapsedMs,
    modelMs: modelMs * 1000,
    toolMs: toolMs * 1000,
    humanWaitMs: humanWaitMs * 1000,
    quietMs: Math.max(0, elapsedMs - unionMs(covered) * 1000),
    toolCount,
    failedTools,
    editCount,
    filesTouched: files.size,
    tokensIn,
    tokensOut,
  }
}

async function listAllItems(
  tenantId: string,
  executionId: string
): Promise<ExecutionItemWithCallRow[]> {
  const all: ExecutionItemWithCallRow[] = []
  let cursor: string | undefined
  for (;;) {
    const page = await repository.listItemsByExecution(tenantId, executionId, {
      limit: 1000,
      ...(cursor !== undefined ? { cursor } : {}),
    })
    all.push(...page)
    if (page.length < 1000) break
    cursor = repository.itemCursorFor(page[page.length - 1]!)
  }
  return all
}

export async function refreshTaskRollups(
  tenantId: string,
  runId: string,
  attempts: RunTaskAttemptWindow[],
  now: number = nowUnixSeconds()
): Promise<repository.TaskRuntimeRollupRow[]> {
  const byTask = new Map<string, RunTaskAttemptWindow[]>()
  for (const attempt of attempts) {
    const list = byTask.get(attempt.taskId) ?? []
    list.push(attempt)
    byTask.set(attempt.taskId, list)
  }
  const executionIds = [
    ...new Set(
      attempts
        .map(
          (attempt) => attempt.executionId ?? attempt.taskAssignedExecutionId
        )
        .filter((id): id is string => id !== null)
    ),
  ]
  const itemsByExecution = new Map<string, ExecutionItemWithCallRow[]>()
  const turnsByExecution = new Map<string, ExecutionTurnRow[]>()
  for (const executionId of executionIds) {
    itemsByExecution.set(executionId, await listAllItems(tenantId, executionId))
    turnsByExecution.set(
      executionId,
      await repository.listTurnsByExecution(tenantId, executionId)
    )
  }
  const rows: repository.TaskRuntimeRollupRow[] = []
  for (const [taskId, taskAttempts] of byTask) {
    const computed = computeTaskRollup(
      taskId,
      taskAttempts,
      itemsByExecution,
      turnsByExecution,
      now
    )
    rows.push(
      await repository.upsertTaskRollup({
        id: generateId('taskRuntimeRollup'),
        tenantId,
        runId,
        taskId,
        executionId: computed.executionId,
        computedAt: BigInt(now),
        windowStart:
          computed.window.start !== null ? BigInt(computed.window.start) : null,
        windowEnd:
          computed.window.end !== null ? BigInt(computed.window.end) : null,
        elapsedMs: BigInt(computed.elapsedMs),
        modelMs: BigInt(computed.modelMs),
        toolMs: BigInt(computed.toolMs),
        humanWaitMs: BigInt(computed.humanWaitMs),
        quietMs: BigInt(computed.quietMs),
        toolCount: computed.toolCount,
        failedTools: computed.failedTools,
        editCount: computed.editCount,
        filesTouched: computed.filesTouched,
        tokensIn: computed.tokensIn,
        tokensOut: computed.tokensOut,
        derived: true,
      })
    )
  }
  return rows
}

export type TaskValue = { apiValue: string | null; currency: string | null }
const NO_VALUE: TaskValue = { apiValue: null, currency: null }

/** The executions that each task has worked with, in every attempt. */
function executionsByTask(
  attempts: readonly RunTaskAttemptWindow[]
): Map<string, Set<string>> {
  const byTask = new Map<string, Set<string>>()
  for (const attempt of attempts) {
    const executionId = attempt.executionId ?? attempt.taskAssignedExecutionId
    if (!executionId) continue
    const ids = byTask.get(attempt.taskId) ?? new Set()
    byTask.set(attempt.taskId, ids.add(executionId))
  }
  return byTask
}

/**
 * The API-price value of each task whose executions worked on nothing else. An
 * execution that served several tasks cannot be divided, so they have none.
 */
export function taskValues(
  attempts: readonly RunTaskAttemptWindow[],
  usage: ReadonlyMap<
    string,
    { apiValue: Prisma.Decimal | null; apiValueCurrency: string | null }
  >
): Map<string, TaskValue> {
  const byTask = executionsByTask(attempts)
  const tasksOf = new Map<string, number>()
  for (const ids of byTask.values())
    for (const id of ids) tasksOf.set(id, (tasksOf.get(id) ?? 0) + 1)
  return new Map(
    [...byTask].map(([taskId, ids]) => {
      let sum = new Prisma.Decimal(0)
      let currency: string | null = null
      for (const id of ids) {
        const row = usage.get(id)
        if (tasksOf.get(id) !== 1 || !row?.apiValue || !row.apiValueCurrency)
          return [taskId, NO_VALUE]
        if (currency !== null && currency !== row.apiValueCurrency)
          return [taskId, NO_VALUE]
        currency = row.apiValueCurrency
        sum = sum.add(row.apiValue)
      }
      return [taskId, { apiValue: sum.toFixed(), currency }]
    })
  )
}

/** Read when asked for, because usage arrives after the task has ended. */
async function valuesOfTasks(
  tenantId: string,
  attempts: readonly RunTaskAttemptWindow[]
): Promise<Map<string, TaskValue>> {
  const executionIds = [
    ...new Set(
      [...executionsByTask(attempts).values()].flatMap((ids) => [...ids])
    ),
  ]
  const rows =
    executionIds.length > 0
      ? await prisma.executionUsage.findMany({
          where: { tenantId, executionId: { in: executionIds } },
          select: { executionId: true, apiValue: true, apiValueCurrency: true },
        })
      : []
  return taskValues(
    attempts,
    new Map(rows.map((row) => [row.executionId, row]))
  )
}

export type TaskRollupWithValue = repository.TaskRuntimeRollupRow & TaskValue

/**
 * Read-through task rollups for a Run. Refreshes when tasks changed
 * or new runtime items landed since the last computation; otherwise
 * serves the stored projection.
 */
export async function getTaskRollups(
  organizationId: string,
  runId: string
): Promise<ServiceResult<TaskRollupWithValue[]>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null)
    return { data: null, error: tenantResolution.error }
  const tenantId = tenantResolution.data.id

  const runResolution = await retrieveRun(organizationId, runId)
  if (runResolution.error !== null)
    return { data: null, error: runResolution.error }

  const executionsResolution = await listExecutions(organizationId, runId)
  if (executionsResolution.error !== null)
    return { data: null, error: executionsResolution.error }
  const executionIds = executionsResolution.data.map(
    (execution) => execution.id
  )
  const attemptsResolution = await listAttemptsByRun(organizationId, runId)
  if (attemptsResolution.error !== null)
    return { data: null, error: attemptsResolution.error }
  const attempts = attemptsResolution.data
  const [stored, newestItem] = await Promise.all([
    repository.listTaskRollupsByRun(tenantId, runId),
    repository.maxItemStartedAt(tenantId, executionIds),
  ])
  const newestTaskActivity = attempts.reduce(
    (max, attempt) => (attempt.updatedAt > max ? attempt.updatedAt : max),
    0
  )
  const oldestComputed = stored.reduce(
    (min, row) => (row.computedAt < min ? row.computedAt : min),
    stored.length > 0 ? stored[0]!.computedAt : 0n
  )
  const taskIds = new Set(attempts.map((attempt) => attempt.taskId))
  const oldestComputedSeconds = Number(oldestComputed)
  const stale =
    stored.length !== taskIds.size ||
    (newestItem !== null && Number(newestItem) > oldestComputedSeconds) ||
    newestTaskActivity > oldestComputedSeconds
  const [rows, values] = await Promise.all([
    stale ? refreshTaskRollups(tenantId, runId, attempts) : stored,
    valuesOfTasks(tenantId, attempts),
  ])
  return {
    data: rows.map((row) => ({
      ...row,
      ...(values.get(row.taskId) ?? NO_VALUE),
    })),
    error: null,
  }
}
