import {
  agentSessionState,
  type AgentSession,
  type AgentSessionStage,
  type AgentSessionOutcome,
  type AgentIdentitySource,
  type AgentSessionTaskStatus,
  type AgentSessionReport,
} from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'

export const sessionInclude = {
  run: { include: { issue: true } },
  assignedTasks: { orderBy: { position: 'asc' as const } },
} satisfies Prisma.ExecutionInclude
export type SessionRow = Prisma.ExecutionGetPayload<{
  include: typeof sessionInclude
}>
const iso = (value: bigint | null) =>
  value === null ? null : new Date(Number(value) * 1000).toISOString()
export function mapSession(
  row: SessionRow,
  rootId: string,
  now = Date.now(),
  report: AgentSessionReport | null = null
): AgentSession {
  const sources = (row.identitySources ?? {}) as Record<
    string,
    AgentIdentitySource
  >
  const field = (key: string, value: string | null) => ({
    value,
    source: sources[key] ?? null,
  })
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
  }))
  const endedAt = iso(row.finishedAt)
  const startedAt = iso(row.startedAt ?? row.createdAt)!
  const lastActivityAt = iso(row.lastServerActivityAt)
  return {
    id: row.id,
    rootId,
    parentId: row.parentExecutionId,
    depth: row.delegationDepth,
    projectId: row.run.projectId,
    issueId: row.run.issueId,
    issueKey: row.run.issue.identifier,
    runId: row.runId,
    goalId: row.run.issue.goalId,
    title: row.sessionTitle!,
    stage: (row.sessionStage ?? 'implementing') as AgentSessionStage,
    state: row.sessionOutcome
      ? 'ended'
      : agentSessionState({ endedAt, startedAt, lastActivityAt }, now),
    outcome: row.sessionOutcome as AgentSessionOutcome | null,
    summary: row.reportSummary,
    note: row.sessionNote,
    identity: {
      harness: field('harness', row.harnessKey),
      harnessVersion: field('harnessVersion', row.harnessVersion),
      model: field('model', row.rawModelIdentifier ?? row.modelKey),
      reasoningEffort: field(
        'reasoningEffort',
        row.rawReasoningEffort ?? row.reasoningEffort
      ),
      role: row.role || null,
    },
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
  reports: ReadonlyMap<string, AgentSessionReport> = new Map()
): AgentSession[] {
  const byId = new Map(rows.map((row) => [row.id, row]))
  const root = (row: SessionRow): string => {
    const seen = new Set([row.id])
    while (
      row.parentExecutionId &&
      byId.has(row.parentExecutionId) &&
      !seen.has(row.parentExecutionId)
    ) {
      row = byId.get(row.parentExecutionId)!
      seen.add(row.id)
    }
    return row.id
  }
  const mapped = new Map(
    rows.map((row) => [
      row.id,
      { ...mapSession(row, root(row), now, reports.get(row.id) ?? null), children: [] as AgentSession[] },
    ])
  )
  const roots: AgentSession[] = []
  for (const session of mapped.values()) {
    const parent = session.parentId ? mapped.get(session.parentId) : null
    if (parent) parent.children.push(session)
    else roots.push(session)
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
