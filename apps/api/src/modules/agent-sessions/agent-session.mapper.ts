import {
  agentSessionState,
  isFailedLaunch,
  type AgentActivityKind,
  type AgentActivitySource,
  runStepSchema,
  type AgentSession,
  type AgentSessionStage,
  type AgentSessionOutcome,
  type AgentIdentitySource,
  type AgentSessionTaskStatus,
  type AgentSessionReport,
  type RuntimeAuthority,
  type RuntimeStatus,
  workNameCandidates,
} from '@876/projects/contracts'
import { parseEndReason } from '@876/projects/agent-end-reason'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { serializeRunStep } from '../delivery/index.js'
import { serializeTaskWorkers } from '../run-tasks/index.js'
import { sortBriefAttempts } from '../delivery/brief-attempts.js'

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
      threadRef: true,
      runRef: true,
      machineId: true,
      pid: true,
      runtimeStatus: true,
      heartbeatAt: true,
      runtimeUpdatedAt: true,
      metadata: true,
    },
  },
  assignedTasks: { orderBy: { position: 'asc' as const } },
} satisfies Prisma.ExecutionInclude
export type SessionRow = Prisma.ExecutionGetPayload<{
  include: typeof sessionInclude
}>
const iso = (value: bigint | null) =>
  value === null ? null : new Date(Number(value) * 1000).toISOString()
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
 * Ordered candidate names for what the agent is doing (see
 * workNameCandidates for the precedence). The card already shows the harness
 * and the Issue key, so neither appears in the name.
 */
export function titleCandidates(
  row: SessionRow,
  executions: readonly SessionRow[] = []
): string[] {
  const tasks = row.assignedTasks
  const parent = row.parentExecutionId
    ? executions.find((candidate) => candidate.id === row.parentExecutionId)
    : undefined
  return workNameCandidates({
    isRoot: !row.parentExecutionId || row.role === 'orchestrator',
    sessionTitle: row.sessionTitle,
    runTitle: row.run.title,
    issueTitle: row.run.issue.title,
    assignedIssueTitle: row.assignedIssue?.title,
    parentTitle: parent?.sessionTitle ?? parent?.run.title,
    briefTitle: row.brief?.title,
    taskTitle: row.task?.title,
    currentTask: tasks.find(
      (t) => t.status === 'in-progress' || t.status === 'in_progress'
    )?.title,
    pendingTask: tasks.find((t) => t.status === 'pending')?.title,
    doneTask: tasks.findLast((t) => t.status === 'completed')?.title,
    role: row.role,
    reserved: [row.harnessKey, row.modelKey, row.rawModelIdentifier],
  })
}
export function mapSession(
  row: SessionRow,
  rootId: string,
  now = Date.now(),
  report: AgentSessionReport | null = null,
  executions: readonly SessionRow[] = [],
  attempt: number | null = null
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
  const endReason = parseEndReason(row.terminationReason)
  const issue = row.assignedIssue ?? row.run.issue
  const processStatus = (row.runtimeBinding?.runtimeStatus ??
    null) as RuntimeStatus | null
  const processHeartbeatAt = iso(
    row.runtimeBinding?.heartbeatAt ??
      row.runtimeBinding?.runtimeUpdatedAt ??
      null
  )
  const processAuthority = (row.runtimeBinding?.authority ??
    null) as RuntimeAuthority | null
  const process = processStatus
    ? { status: processStatus, heartbeatAt: processHeartbeatAt }
    : null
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
    title: titleCandidates(row, executions)[0]!,
    stage: (row.sessionStage ?? 'implementing') as AgentSessionStage,
    state: row.sessionOutcome
      ? 'ended'
      : agentSessionState({ endedAt, startedAt, lastActivityAt, process }, now),
    progressStatus: progressStatus(row, now),
    outcome: row.sessionOutcome as AgentSessionOutcome | null,
    endReason,
    launchFailed: isFailedLaunch({
      ended: Boolean(endedAt),
      outcome: row.sessionOutcome as AgentSessionOutcome | null,
      reason: endReason?.reason ?? null,
      hasServerActivity: row.lastServerActivityAt !== null,
      hasWork: Boolean(row.sessionActivityText || tasks.length > 0 || report),
    }),
    summary: row.reportSummary,
    note: row.sessionNote,
    ...(row.sessionActivityText &&
    row.sessionActivityKind &&
    row.sessionActivitySource &&
    row.sessionActivityAt !== null
      ? {
          activity: {
            text: row.sessionActivityText,
            kind: row.sessionActivityKind as AgentActivityKind,
            source: row.sessionActivitySource as AgentActivitySource,
            at: iso(row.sessionActivityAt)!,
            title: row.sessionActivityTitle,
          },
        }
      : {}),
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
          threadRef: row.runtimeBinding.threadRef ?? null,
          runRef: row.runtimeBinding.runRef ?? null,
          machineId: row.runtimeBinding.machineId ?? null,
          pid: row.runtimeBinding.pid ?? null,
          metadata:
            row.runtimeBinding.metadata &&
            typeof row.runtimeBinding.metadata === 'object' &&
            !Array.isArray(row.runtimeBinding.metadata)
              ? (row.runtimeBinding.metadata as Record<string, unknown>)
              : null,
        }
      : null,
    processStatus,
    processHeartbeatAt,
    processAuthority,
    briefId: row.briefId ?? row.brief?.id ?? null,
    attempt,
    nativeRef: row.nativeRef ?? null,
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
    // Present-tense form ("Wiring goals over MCP") when the plan carries one.
    currentTask:
      row.assignedTasks
        .find((task) => taskStatus(task.status) === 'in_progress')
        ?.activeForm?.trim() ||
      tasks.find((task) => task.status === 'in_progress')?.title ||
      null,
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
  const byCreatedOrder = sortBriefAttempts(rows)
  const briefAttemptCounts = new Map<string, number>()
  const attemptByExecutionId = new Map<string, number>()
  for (const row of byCreatedOrder) {
    const briefId = row.briefId ?? row.brief?.id ?? null
    if (!briefId) continue
    const next = (briefAttemptCounts.get(briefId) ?? 0) + 1
    briefAttemptCounts.set(briefId, next)
    attemptByExecutionId.set(row.id, next)
  }
  for (const row of ordered) {
    if (
      !row.parentExecutionId &&
      row.delegationDepth === 0 &&
      !runRoots.has(row.runId)
    )
      runRoots.set(row.runId, row)
  }
  const rootOf = (row: SessionRow): SessionRow | undefined => {
    const seen = new Set<string>()
    let current: SessionRow | undefined = row
    while (current && !seen.has(current.id)) {
      if (runRoots.get(current.runId)?.id === current.id) return current
      seen.add(current.id)
      current = current.parentExecutionId
        ? byId.get(current.parentExecutionId)
        : undefined
    }
    return runRoots.get(row.runId)
  }
  const parentOf = (row: SessionRow): string | null => {
    const root = rootOf(row)
    if (!root || root.id === row.id) return null
    const seen = new Set([row.id])
    let ancestor = row
    while (ancestor.parentExecutionId) {
      const parent = byId.get(ancestor.parentExecutionId)
      if (!parent || seen.has(parent.id)) return root.id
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
          rootOf(row)?.id ?? row.id,
          now,
          reports.get(row.id) ?? null,
          rows,
          attemptByExecutionId.get(row.id) ?? null
        ),
        parentId: parentOf(row),
        stageHistory: stageHistories.get(row.id) ?? [],
        children: [] as AgentSession[],
      },
    ])
  )
  // Siblings that resolved to the same name fall through to the next
  // distinguishing candidate. Retries of one task keep a shared name.
  const siblingKey = (row: SessionRow) => row.taskId ?? row.briefId ?? row.id
  const groups = new Map<string, SessionRow[]>()
  for (const row of ordered) {
    const parentId = mapped.get(row.id)?.parentId
    if (parentId) groups.set(parentId, [...(groups.get(parentId) ?? []), row])
  }
  for (const group of groups.values()) {
    const owner = new Map<string, string>()
    for (const row of group) {
      const candidates = titleCandidates(row, rows)
      const key = siblingKey(row)
      const pick =
        candidates.find((name) => {
          const holder = owner.get(name.toLowerCase())
          return holder === undefined || holder === key
        }) ?? candidates[0]!
      owner.set(pick.toLowerCase(), key)
      mapped.get(row.id)!.title = pick
    }
  }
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
