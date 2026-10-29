import {
  agentSessionState,
  runStepSchema,
  type AgentSession,
  type AgentSessionStage,
  type AgentSessionOutcome,
  type AgentIdentitySource,
  type AgentSessionTaskStatus,
  type AgentSessionReport,
} from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { serializeRunStep } from '../delivery/index.js'
import { serializeTaskWorkers } from '../run-tasks/index.js'

export const sessionInclude = {
  run: {
    include: { issue: true, steps: { orderBy: { position: 'asc' as const } } },
  },
  assignedIssue: true,
  task: { select: { id: true, title: true } },
  brief: { select: { id: true, title: true } },
  runtimeBinding: {
    select: {
      provider: true,
      authority: true,
      harness: true,
      model: true,
      reasoningEffort: true,
      accessMode: true,
    },
  },
  assignedTasks: { orderBy: { position: 'asc' as const } },
} satisfies Prisma.ExecutionInclude
export type SessionRow = Prisma.ExecutionGetPayload<{
  include: typeof sessionInclude
}>
const iso = (value: bigint | null) =>
  value === null ? null : new Date(Number(value) * 1000).toISOString()
const placeholder =
  /^(agent session|.* session|orchestrator|general[- ]purpose|explore|worker|subagent|default|unknown)$/i
/**
 * Five minutes without a RunTask change or a session_update is "No progress
 * reported". Server activity (the execution state) is a separate signal: the
 * two together tell a stuck worker apart from a quiet one.
 */
export const NO_PROGRESS_MS = 5 * 60_000
export function progressStatus(
  row: SessionRow,
  now: number
): NonNullable<AgentSession['progressStatus']> {
  const started = Number(row.startedAt ?? row.createdAt) * 1000
  const latest = Math.max(
    started,
    Number(row.lastSessionUpdateAt ?? 0) * 1000,
    ...row.assignedTasks.map((task) => Number(task.updatedAt ?? 0) * 1000)
  )
  return now - latest >= NO_PROGRESS_MS ? 'no_progress' : 'reported'
}
/**
 * What the agent is working on: a real session or Issue title, else the task
 * it is on (in progress, next pending, last done). Never the harness name:
 * the card already shows the harness and the Issue key.
 */
function assignmentTitle(row: SessionRow): string {
  for (const title of [
    row.assignedIssue
      ? `${row.assignedIssue.identifier}: ${row.assignedIssue.title}`
      : row.sessionTitle,
    row.sessionTitle,
    row.run.issue.title,
  ]) {
    const trimmed = title?.trim()
    if (
      trimmed &&
      !placeholder.test(trimmed) &&
      trimmed.toLowerCase() !== row.role?.toLowerCase()
    )
      return trimmed
  }
  const tasks = row.assignedTasks
  const task =
    tasks.find(
      (t) => t.status === 'in-progress' || t.status === 'in_progress'
    ) ??
    tasks.find((t) => t.status === 'pending') ??
    tasks.findLast((t) => t.status === 'completed')
  return task?.title.trim() || 'Untitled work'
}
export function mapSession(
  row: SessionRow,
  rootId: string,
  now = Date.now(),
  report: AgentSessionReport | null = null,
  executions: readonly SessionRow[] = []
): AgentSession {
  const sources = (row.identitySources ?? {}) as Record<
    string,
    AgentIdentitySource
  >
  const field = (key: string, value: string | null) => ({
    value,
    source: sources[key] ?? null,
  })
  const boundField = (
    key: string,
    resolved: string | null | undefined,
    fallback: string | null
  ) =>
    resolved
      ? { value: resolved, source: 'reported' as const }
      : field(key, fallback)
  const taskStatus = (status: string): AgentSessionTaskStatus =>
    status === 'completed'
      ? 'done'
      : status === 'canceled' || status === 'skipped'
        ? 'skipped'
        : status === 'in-progress' || status === 'in_progress'
          ? 'in_progress'
          : 'pending'
  const tasks = row.assignedTasks.map((task) => ({
    id: task.id,
    title: task.title,
    status: taskStatus(task.status),
    position: task.position,
    issueId: task.issueId,
    ...serializeTaskWorkers(
      executions.filter(
        (worker) =>
          worker.taskId === task.id &&
          worker.tenantId === row.tenantId &&
          worker.runId === row.runId &&
          worker.parentExecutionId === row.id
      ),
      task.issueId
    ),
  }))
  const endedAt = iso(row.finishedAt)
  const startedAt = iso(row.startedAt ?? row.createdAt)!
  const lastActivityAt = iso(row.lastServerActivityAt)
  const issue = row.assignedIssue ?? row.run.issue
  return {
    id: row.id,
    rootId,
    parentId: row.parentExecutionId,
    depth: row.delegationDepth,
    projectId: row.run.projectId,
    issueId: issue.id,
    issueKey: issue.identifier,
    runId: row.runId,
    runSteps: row.run.steps.map((step) =>
      runStepSchema.parse(
        serializeRunStep({
          ...step,
          completionCriteria: runStepSchema.shape.completionCriteria.parse(
            step.completionCriteria
          ),
        })
      )
    ),
    goalId: issue.goalId,
    title: assignmentTitle(row),
    stage: (row.sessionStage ?? 'implementing') as AgentSessionStage,
    state: row.sessionOutcome
      ? 'ended'
      : agentSessionState({ endedAt, startedAt, lastActivityAt }, now),
    progressStatus: progressStatus(row, now),
    outcome: row.sessionOutcome as AgentSessionOutcome | null,
    summary: row.reportSummary,
    note: row.sessionNote,
    identity: {
      harness: boundField(
        'harness',
        row.runtimeBinding?.harness,
        row.harnessKey
      ),
      harnessVersion: field('harnessVersion', row.harnessVersion),
      model: boundField(
        'model',
        row.runtimeBinding?.model,
        row.rawModelIdentifier ?? row.modelKey
      ),
      reasoningEffort: boundField(
        'reasoningEffort',
        row.runtimeBinding?.reasoningEffort,
        row.rawReasoningEffort ?? row.reasoningEffort
      ),
      role: row.role || null,
    },
    assignment: {
      task: row.task ? { id: row.task.id, title: row.task.title } : null,
      brief: row.brief ? { id: row.brief.id, title: row.brief.title } : null,
    },
    runtime: row.runtimeBinding
      ? {
          provider: row.runtimeBinding.provider,
          authority: row.runtimeBinding.authority,
          accessMode: row.runtimeBinding.accessMode,
        }
      : null,
    ...((row.runtimeConfiguration as { changedPaths?: unknown } | null)
      ?.changedPaths instanceof Array
      ? {
          changedPaths: (
            row.runtimeConfiguration as { changedPaths: string[] }
          ).changedPaths.filter((path) => typeof path === 'string'),
        }
      : {}),
    tasks,
    taskCounts: {
      total: tasks.length,
      done: tasks.filter((task) => task.status === 'done').length,
    },
    currentTask:
      tasks.find((task) => task.status === 'in_progress')?.title ?? null,
    startedAt,
    lastActivityAt,
    endedAt,
    report,
  }
}
export function sessionTree(
  rows: SessionRow[],
  now = Date.now(),
  reports: ReadonlyMap<string, AgentSessionReport> = new Map(),
  stageHistories: ReadonlyMap<
    string,
    NonNullable<AgentSession['stageHistory']>
  > = new Map()
): AgentSession[] {
  const byId = new Map(rows.map((row) => [row.id, row]))
  const runRoots = new Map<string, SessionRow>()
  const ordered = [...rows].sort(
    (a, b) =>
      Number((a.startedAt ?? a.createdAt) - (b.startedAt ?? b.createdAt)) ||
      a.id.localeCompare(b.id)
  )
  for (const row of ordered) {
    if (
      !row.parentExecutionId &&
      row.delegationDepth === 0 &&
      !runRoots.has(row.runId)
    )
      runRoots.set(row.runId, row)
  }
  const parentOf = (row: SessionRow): string | null => {
    const root = runRoots.get(row.runId)
    if (!root || root.id === row.id) return null
    const seen = new Set([row.id])
    let ancestor = row
    while (ancestor.parentExecutionId) {
      const parent = byId.get(ancestor.parentExecutionId)
      if (!parent || parent.runId !== row.runId || seen.has(parent.id))
        return root.id
      if (parent.id === root.id) return row.parentExecutionId
      seen.add(parent.id)
      ancestor = parent
    }
    return root.id
  }
  const mapped = new Map(
    rows.map((row) => [
      row.id,
      {
        ...mapSession(
          row,
          runRoots.get(row.runId)?.id ?? row.id,
          now,
          reports.get(row.id) ?? null,
          rows
        ),
        parentId: parentOf(row),
        stageHistory: stageHistories.get(row.id) ?? [],
        children: [] as AgentSession[],
      },
    ])
  )
  const roots: AgentSession[] = []
  for (const session of mapped.values()) {
    const parent = session.parentId ? mapped.get(session.parentId) : null
    if (parent) parent.children.push(session)
    else if (runRoots.get(session.runId)?.id === session.id) roots.push(session)
  }
  const sort = (items: AgentSession[]) => {
    items.sort(
      (a, b) =>
        Date.parse(b.lastActivityAt ?? b.startedAt) -
        Date.parse(a.lastActivityAt ?? a.startedAt)
    )
    items.forEach((item) => sort(item.children ?? []))
  }
  sort(roots)
  return roots
}
