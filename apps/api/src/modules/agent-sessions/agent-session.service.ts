import { harnessCatalogKey } from '@876/projects/ai-catalog/seed'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type {
  AgentSession,
  AgentSessionStartResult,
  AgentSessionStatus,
  StartAgentSessionInput,
  UpdateAgentSessionInput,
  EndAgentSessionInput,
  ListAgentSessionsQuery,
} from '@876/projects/contracts'
import {
  AGENT_SESSION_STAGES,
  isActiveAgentSession,
  normalizeExecutionRole,
  sanitizeActivityText,
  unfinishedChildren,
} from '@876/projects/contracts'
import { formatEndReason } from '@876/projects/agent-end-reason'
import { parseNativeRef } from '@876/projects/agent-lineage'
import { projectsWebOrigin } from '@876/projects/shared/projects-origins'
import {
  redactSecretShapes,
  redactSecretsIn,
} from '@876/projects/secret-shapes'
import { Prisma } from '../../db/generated/prisma/client.js'
import { digestedSections, type SectionReader } from '../../db/json-sections.js'
import {
  getError,
  type ErrorOptions,
  type ProjectsError,
  type ProjectsErrorCode,
} from '../../http/errors.js'
import { withErrorField, type ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import { getLogger } from '../../platform/logger.js'
import {
  resolveEnabledTenant,
  createRunInTransaction,
  createExecutionInTransaction,
  recordDeliveryEvent,
  countExecutionStageEvents,
  expirePendingAccessRequests,
  isTerminalExecutionStatus,
  reconcileExpiredDelegateCommands,
} from '../delivery/index.js'
import { findShownModel, listModelIdentities } from '../ai-catalog/index.js'
import { createIssueInTransaction, resolveIssue } from '../issues/index.js'
import { setIssueGoalIfMissing } from '../issues/issues.service.js'
import {
  claimIssue,
  claimRefusal,
  releaseForExecutions,
  releaseLapsed,
} from '../issue-claims/index.js'
import { isHandoffSession } from '../delivery/handoff-runtime.js'
import {
  lastTry,
  NO_PERSON_PROOF,
  ownerOfLine,
  personOfNewSession,
  type PersonProof,
  RightsNotAskedError,
  type SessionAnswer,
  type SessionGrant,
  type SessionRights,
} from './agent-session.owner.js'
import { moveLineage } from './agent-session.lineage.js'
import {
  NO_TAKEOVER,
  takeOverIdleSessions,
  withTakeoverWarning,
} from './agent-session.takeover.js'
import { pruneUsageHistoryIfDue } from '../delivery/delivery.usage-history.js'
import {
  liveObservedExecutionIds,
  liveRuntimeBinding,
  ORPHAN_SILENCE_SECONDS,
} from '../delivery/delivery.execution-sweep.js'
import { recordEndCheckpointSafely } from '../plans/index.js'
import { missingChangesetNotices } from '../releases/index.js'
import { createRunTaskInTransaction } from '../run-tasks/index.js'
import { UNPLANNED_ACTOR_ID } from '../delivery/delivery.lifecycle.js'
import { skipOpenTodos } from '../delivery/delivery.open-todos.js'
import { OPEN_COMPLETION_BRIEF_STATUSES } from '../delivery/delivery.completion.js'
import { setOpenRunCreatorIfMissing } from '../delivery/delivery.run-creator-service.js'
import { deriveRunAttempts } from '../delivery/delivery.attempt-service.js'
import { deriveRunMilestones } from '../delivery/delivery.milestone-service.js'
import { listRunEvidence } from '../delivery/delivery.run-evidence.js'
import { sortBriefAttempts } from '../delivery/brief-attempts.js'
import * as repository from './agent-session.repository.js'
import * as treeRepository from './agent-session.tree-repository.js'
import {
  sessionInclude,
  sessionTree,
  mapSession,
  mapSessionStatus,
  NO_PROGRESS_MS,
  taskStatus,
  type RuntimeInputs,
  type SessionRow,
} from './agent-session.mapper.js'

class SessionError extends Error {
  constructor(
    readonly code: ProjectsErrorCode,
    readonly options?: ErrorOptions
  ) {
    super(code)
  }
}
/** The answer where nobody has to be asked. */
const ALLOWED: SessionGrant = { error: null, confirm: async () => {} }

/** Fails when the session works for somebody else than when rights were asked. */
async function checkOwner(
  tx: Prisma.TransactionClient,
  tenantId: string,
  id: string,
  rights: SessionRights | undefined
) {
  if (!rights) return
  const line = await repository.sessionLine(tenantId, id, tx)
  if (ownerOfLine(line) !== rights.ownerUserId) throw new RightsNotAskedError()
}

export const fail = (
  code: ProjectsErrorCode,
  options?: ErrorOptions
): never => {
  throw new SessionError(code, options)
}
const now = () => BigInt(Math.floor(Date.now() / 1000))
const normalized = (title: string) =>
  title.trim().replace(/\s+/g, ' ').toLowerCase()

async function recordStage(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string
    projectId: string
    issueId: string
    runId: string
    executionId: string
    stage: string
    timestamp: bigint
  }
) {
  const sequence = await countExecutionStageEvents(
    tx,
    input.tenantId,
    input.executionId
  )
  await recordDeliveryEvent(
    input.tenantId,
    {
      projectId: input.projectId,
      issueId: input.issueId,
      runId: input.runId,
      subjectType: 'execution',
      subjectId: input.executionId,
      executionId: input.executionId,
      eventType: 'execution.stage-changed',
      actorType: 'execution',
      actorExecutionId: input.executionId,
      metadata: { stage: input.stage, sequence },
      occurredAt: Number(input.timestamp),
    },
    tx
  )
}

/**
 * After sessions ended: write their phase checkpoints and close the Runs that
 * are finished. A failure never fails the caller.
 */
async function checkpointEnded(tenantId: string, executionIds: string[]) {
  if (!tenantId || !executionIds.length) return
  await recordEndCheckpointSafely(tenantId, executionIds)
  const { closeRunsOfEndedSessionsSafely } =
    await import('../delivery/delivery.run-auto-close.js')
  await closeRunsOfEndedSessionsSafely(tenantId, executionIds)
}

export async function execute<T>(
  organizationId: string,
  operation: (tx: Prisma.TransactionClient, tenantId: string) => Promise<T>,
  /** The organization's enabled tenant, when the caller has resolved it. */
  enabled?: Awaited<ReturnType<typeof resolveEnabledTenant>>
): Promise<ServiceResult<T>> {
  const tenant = enabled ?? (await resolveEnabledTenant(organizationId))
  if (tenant.error)
    return {
      data: null,
      error: withErrorField(tenant.error, 'organizationId'),
    }
  try {
    return {
      data: await repository.transaction((tx) => operation(tx, tenant.data.id)),
      error: null,
    }
  } catch (error) {
    if (error instanceof SessionError)
      return { data: null, error: getError(error.code, error.options) }
    const refusal = claimRefusal(error)
    if (refusal) return { data: null, error: refusal }
    // P2028: interactive transaction expired or could not start in time.
    if ((error as { code?: string } | null)?.code === 'P2028')
      return {
        data: null,
        error: getError('agent-sessions/transaction-timeout'),
      }
    throw error
  }
}
/** Writes once more, with the rights of now, when the owner changed meanwhile. */
async function asOwner<T>(
  organizationId: string,
  rights: SessionRights | undefined,
  operation: (tx: Prisma.TransactionClient, tenantId: string) => Promise<T>,
  /** Asks again about the other sessions that the write names. */
  askOthers?: () => Promise<void>
): Promise<ServiceResult<T>> {
  try {
    return await execute(organizationId, operation)
  } catch (error) {
    if (!rights || !(error instanceof RightsNotAskedError)) throw error
    const refusal = await rights.askAgain()
    if (refusal) return { data: null, error: refusal }
    await askOthers?.()
    return lastTry(() => execute(organizationId, operation))
  }
}
const lockedSession = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  id: string,
  param = 'sessionId'
) => lockedRow(tx, tenantId, id, param, repository.retrieve, repository.placeOf)

async function lockedRow<
  Row extends Pick<SessionRow, 'finishedAt' | 'sessionOutcome'>,
>(
  tx: Prisma.TransactionClient,
  tenantId: string,
  id: string,
  param: string,
  load: (
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string
  ) => Promise<Row | null>,
  /** Names what to lock, before anything is locked. */
  locate: (
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string
  ) => Promise<{ runId: string; run: { issueId: string } } | null>
): Promise<Row> {
  const existing = await locate(tx, tenantId, id)
  if (!existing) return fail('agent-sessions/not-found', { param })
  // Use the delivery lock order: Issue, Run, then Executions.
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM projects_issues WHERE tenant_id = ${tenantId} AND id = ${existing.run.issueId} FOR UPDATE`
  )
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM projects_runs WHERE tenant_id = ${tenantId} AND id = ${existing.runId} FOR UPDATE`
  )
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM projects_executions WHERE tenant_id = ${tenantId} AND run_id = ${existing.runId} ORDER BY id FOR UPDATE`
  )
  const row = (await load(tx, tenantId, id))!
  if (row.finishedAt || row.sessionOutcome)
    fail('agent-sessions/ended', { param })
  return row
}
/**
 * The single current activity, overwritten in place. Text is sanitized here
 * even though the CLI already did: the server never trusts a client to have
 * removed secrets. Unusable text clears nothing and stores nothing.
 */
export function activityColumns(
  input: NonNullable<UpdateAgentSessionInput['activity']>,
  timestamp: bigint
): Prisma.ExecutionUncheckedUpdateInput {
  const text = sanitizeActivityText(input.text)
  if (!text) return {}
  const observed =
    input.at !== undefined &&
    BigInt(input.at) <= timestamp &&
    timestamp - BigInt(input.at) < 86_400n
      ? BigInt(input.at)
      : timestamp
  return {
    sessionActivityText: text,
    sessionActivityKind: input.kind,
    sessionActivitySource: input.source,
    sessionActivityTitle: sanitizeActivityText(input.title, 80),
    sessionActivityAt: observed,
  }
}
function identityPatch(
  identity: StartAgentSessionInput['identity'],
  existing?: Pick<SessionRow, 'identitySources'>
): Prisma.ExecutionUncheckedUpdateInput {
  if (!identity) return {}
  const sources = {
    ...((existing?.identitySources ?? {}) as Record<string, string>),
  }
  const data: Prisma.ExecutionUncheckedUpdateInput = {}
  const source = identity.source ?? 'reported'
  const columns = {
    harness: 'harnessKey',
    harnessVersion: 'harnessVersion',
    model: 'rawModelIdentifier',
    reasoningEffort: 'rawReasoningEffort',
  } as const
  for (const key of Object.keys(columns) as (keyof typeof columns)[]) {
    if (
      identity[key] !== undefined &&
      !(sources[key] === 'observed' && source === 'reported')
    ) {
      data[columns[key]] = identity[key]
      sources[key] = source
    }
  }
  if (identity.role !== undefined) data.role = identity.role
  data.identitySources = sources
  return data
}
/** The input with every text that an agent writes freed of credentials. */
function withoutSecrets<
  T extends Partial<
    Pick<StartAgentSessionInput, 'title' | 'plan' | 'summary'> &
      Pick<UpdateAgentSessionInput, 'note' | 'tasks'>
  >,
>(input: T): T {
  const clean = { ...input }
  const redact = <Key extends keyof T>(key: Key) => {
    if (input[key] !== undefined) clean[key] = redactSecretsIn(input[key])
  }
  for (const key of ['title', 'note', 'summary', 'plan', 'tasks'] as const)
    redact(key)
  return clean
}
/** True when a plan step would leave its stored task exactly as it is. */
const isSameTask = (
  old: UpdatedRow['assignedTasks'][number],
  next: { title: string; status: string; position: number; issueId?: string }
) =>
  old.title === next.title &&
  old.status === next.status &&
  old.position === next.position &&
  (next.issueId === undefined || old.issueId === next.issueId)

/** The columns of a session that an update compares and writes. */
type UpdatedRow = repository.UpdatedSessionRow

/** What an update sets on the session itself, apart from its clocks. */
function reportedColumns(
  row: UpdatedRow,
  input: UpdateAgentSessionInput,
  timestamp: bigint
): Prisma.ExecutionUncheckedUpdateInput {
  const nativeRef = input.identity ? input.identityNativeRef : undefined
  return {
    sessionStage: input.stage,
    sessionTitle: input.title,
    sessionNote: input.note,
    ...(input.activity ? activityColumns(input.activity, timestamp) : {}),
    ...(nativeRef && !row.nativeRef ? { nativeRef } : {}),
    ...identityPatch(input.identity, row),
  }
}

/** Fails when the reported identity belongs to another native session. */
function checkIdentityOwner(row: UpdatedRow, input: UpdateAgentSessionInput) {
  const nativeRef = input.identity ? input.identityNativeRef : undefined
  if (
    nativeRef &&
    (row.nativeRef
      ? row.nativeRef !== nativeRef
      : row.runtimeBinding?.pid != null &&
        row.runtimeBinding.pid !== input.identityNativePid)
  )
    fail('projects/invalid-request', {
      param: 'identityNativeRef',
      description: 'Identity belongs to a different native session.',
    })
}

/** True when an update reports only what is already recorded. */
function changesNothing(
  row: UpdatedRow,
  input: UpdateAgentSessionInput,
  timestamp: bigint
): boolean {
  if (input.parentId !== undefined && input.parentId !== row.parentExecutionId)
    return false
  const stored: Record<string, unknown> = {
    ...row,
    // A stage never set reads as implementing.
    sessionStage: row.sessionStage ?? 'implementing',
  }
  for (const [column, value] of Object.entries(
    reportedColumns(row, input, timestamp)
  )) {
    // When the activity was seen is a clock, which is always written.
    if (value === undefined || column === 'sessionActivityAt') continue
    if (!isDeepStrictEqual(stored[column], value)) return false
  }
  if (!input.tasks) return true
  // Not stored either way, so only its links can change something.
  if (row.todoSource === 'tool')
    return input.tasks.every(
      (task) =>
        task.issueId === undefined && task.workerExecutionIds === undefined
    )
  const planStatus = {
    done: 'completed',
    in_progress: 'in-progress',
    pending: 'pending',
    skipped: 'skipped',
  } as const
  return (
    input.tasks.length === row.assignedTasks.length &&
    input.tasks.every(
      (task, position) =>
        // Either of these can do more than change the task.
        task.issueId === undefined &&
        task.workerExecutionIds === undefined &&
        isSameTask(row.assignedTasks[position]!, {
          title: task.title,
          status: planStatus[task.status],
          position,
        })
    )
  )
}

/**
 * Records that an open session was heard from: the clocks that decide when it
 * reads as idle, stalled, without progress or lost, when its activity was last
 * seen, and nothing else. Answers false when the session has ended.
 */
async function recordSessionHeard(
  tx: Prisma.TransactionClient,
  tenantId: string,
  id: string,
  activity: UpdateAgentSessionInput['activity'],
  timestamp: bigint
): Promise<boolean> {
  const { sessionActivityAt } = activity
    ? activityColumns(activity, timestamp)
    : {}
  const heard = await tx.execution.updateMany({
    where: { tenantId, id, finishedAt: null, sessionOutcome: null },
    data: {
      lastServerActivityAt: timestamp,
      lastSessionUpdateAt: timestamp,
      sessionActivityAt,
    },
  })
  return heard.count > 0
}

/** One entry of a new list; the machine also names the tool's id of it. */
type PlanEntry = NonNullable<UpdateAgentSessionInput['tasks']>[number] & {
  nativeKey?: string
}

/**
 * The stored task that each entry of a new list continues: the one with the
 * tool's id, else one with the same title. A stored task with another id of the
 * tool is another entry, whatever its title.
 */
function continuedTasks(
  stored: SessionRow['assignedTasks'],
  tasks: readonly PlanEntry[]
) {
  const remaining = new Set(stored)
  const take = (
    matches: (old: SessionRow['assignedTasks'][number]) => boolean
  ) => {
    const found = [...remaining].find(matches)
    if (found) remaining.delete(found)
    return found
  }
  const byKey = tasks.map((task) =>
    task.nativeKey === undefined
      ? undefined
      : take((old) => old.nativeKey === task.nativeKey)
  )
  return tasks.map(
    (task, position) =>
      byKey[position] ??
      take(
        (old) =>
          (task.nativeKey === undefined || !old.nativeKey) &&
          normalized(old.title) === normalized(task.title)
      )
  )
}

/** A finished list that the tool cleared is kept until it writes a new one. */
const allFinished = (stored: SessionRow['assignedTasks']) =>
  stored.every((task) => ['done', 'skipped'].includes(taskStatus(task.status)))

/**
 * Replaces the to-do list of a session with the one sent, each status as sent.
 * A list by hand on a session whose tool reports its own list changes only the
 * links of the entries it names.
 */
async function replaceTasks(
  tx: Prisma.TransactionClient,
  row: SessionRow,
  tasks: readonly PlanEntry[],
  timestamp: bigint,
  resolvedIssues?: ReadonlyMap<
    string,
    Awaited<ReturnType<typeof resolveIssue>>
  >,
  source: 'tool' | 'hand' = 'hand'
) {
  if (source === 'tool' && !tasks.length && allFinished(row.assignedTasks))
    return
  const linksOnly = source === 'hand' && row.todoSource === 'tool'
  const workerIds = tasks.flatMap((task) => task.workerExecutionIds ?? [])
  if (new Set(workerIds).size !== workerIds.length)
    fail('projects/invalid-request', {
      param: 'tasks.workerExecutionIds',
      message:
        'Invalid tasks.workerExecutionIds: A worker may be linked to only one task.',
      description: 'A worker may be linked to only one task.',
    })
  const canLinkWorkers =
    row.role === 'orchestrator' ||
    (!row.parentExecutionId && (!row.role || row.role === 'agent'))
  if (
    tasks.some((task) => task.workerExecutionIds !== undefined) &&
    !canLinkWorkers
  )
    fail('projects/invalid-request', {
      param: 'tasks.workerExecutionIds',
      message:
        'Invalid tasks.workerExecutionIds: Only an orchestrator can link workers.',
      description: 'Only an orchestrator can link workers.',
    })
  const continued = continuedTasks(row.assignedTasks, tasks)
  const kept: string[] = []
  for (const [position, inputTask] of tasks.entries()) {
    let task = inputTask
    if (task.issueId) {
      const issue = resolvedIssues
        ? resolvedIssues.get(task.issueId)
        : await resolveIssue(row.tenantId, task.issueId)
      if (
        !issue ||
        // The session's own Issue may be its phase's, from another Project.
        (issue.projectId !== row.run.projectId &&
          issue.id !== row.assignedIssueId) ||
        issue.deletedAt ||
        issue.archivedAt
      ) {
        const param = `tasks.${position}.issueId`
        const description =
          "Issue must be active and belong to this session's project."
        return fail('projects/invalid-request', {
          param,
          message: `Invalid ${param}: ${description}`,
          description,
        })
      }
      task = { ...task, issueId: issue.id }
    }
    const old = continued[position]
    const status =
      task.status === 'done'
        ? 'completed'
        : task.status === 'in_progress'
          ? 'in-progress'
          : task.status
    const startedAt =
      status === 'in-progress' || status === 'completed'
        ? (old?.startedAt ?? timestamp)
        : null
    const completedAt = status === 'completed' ? timestamp : null
    const canceledAt = null
    let taskId: string
    if (linksOnly) {
      if (!old) continue
      taskId = old.id
      if (task.issueId && task.issueId !== old.issueId)
        await tx.runTask.update({
          where: { id: old.id },
          data: {
            issueId: task.issueId,
            updatedAt: timestamp,
            revision: { increment: 1 },
          },
        })
    } else if (
      old &&
      task.workerExecutionIds === undefined &&
      (task.nativeKey === undefined || task.nativeKey === old.nativeKey) &&
      isSameTask(old, { ...task, status, position })
    ) {
      // Its clocks and revision move only when the task does.
      kept.push(old.id)
      continue
    } else if (old) {
      taskId = old.id
      await tx.runTask.update({
        where: { id: old.id },
        data: {
          title: task.title,
          ...(task.issueId ? { issueId: task.issueId } : {}),
          ...(task.nativeKey === undefined
            ? {}
            : { nativeKey: task.nativeKey }),
          status,
          position,
          startedAt,
          completedAt,
          canceledAt,
          updatedAt: timestamp,
          revision: { increment: 1 },
        },
      })
      await tx.runTaskAttempt.updateMany({
        where: {
          tenantId: row.tenantId,
          runId: row.runId,
          taskId: old.id,
          executionId: row.id,
        },
        data: { status, startedAt, completedAt, updatedAt: timestamp },
      })
    } else {
      taskId = generateId('runTask')
      const created = await createRunTaskInTransaction(
        {
          id: taskId,
          tenantId: row.tenantId,
          projectId: row.run.projectId,
          issueId: task.issueId ?? row.assignedIssueId ?? row.run.issueId,
          planId: null,
          goalKey: null,
          parentTaskId: null,
          key: null,
          title: task.title,
          description: '',
          status,
          position,
          priority: 'none',
          origin: 'projects',
          sourceRef: null,
          createdByUserId: null,
          createdByExecutionId: row.id,
          assignedExecutionId: row.id,
          nativeKey: task.nativeKey ?? null,
          blockingReason: null,
          startedAt,
          completedAt,
          canceledAt,
          revision: 1,
          createdAt: timestamp,
          updatedAt: timestamp,
          runId: row.runId,
          executionId: row.id,
          sessionList: true,
        },
        tx
      )
      if (!created) fail('agent-sessions/ended', { param: 'sessionId' })
    }
    kept.push(taskId)
    if (
      task.workerExecutionIds !== undefined &&
      !(await repository.replaceTaskWorkers(
        tx,
        row.tenantId,
        row.runId,
        row.id,
        taskId,
        task.workerExecutionIds,
        timestamp
      ))
    ) {
      const detail = Object.hasOwn(repository, 'diagnoseInvalidTaskWorkers')
        ? ((await repository.diagnoseInvalidTaskWorkers?.(
            tx,
            row.tenantId,
            row.id,
            taskId,
            task.workerExecutionIds
          )) ?? null)
        : null
      const description =
        detail ??
        'Each worker must be a direct child of this session and not linked to another task.'
      fail('projects/invalid-request', {
        param: 'tasks.workerExecutionIds',
        message: `Invalid tasks.workerExecutionIds: ${description}`,
        description,
      })
    }
  }
  const session = {
    ...(row.role !== 'orchestrator' &&
    tasks.some((task) => (task.workerExecutionIds?.length ?? 0) > 0)
      ? { role: 'orchestrator' }
      : {}),
    ...(source === 'hand' && !row.todoSource ? { todoSource: 'hand' } : {}),
  }
  if (Object.keys(session).length)
    await tx.execution.update({
      where: { id: row.id },
      data: { ...session, updatedAt: timestamp },
    })
  if (linksOnly || row.assignedTasks.every((old) => continued.includes(old)))
    return
  await tx.runTask.deleteMany({
    where: {
      tenantId: row.tenantId,
      assignedExecutionId: row.id,
      id: { notIn: kept },
    },
  })
}

/**
 * Stores the list that the machine read from the tool, in a transaction of its
 * own. The tool is the source of the list from then on.
 */
export function replaceToolTasks(
  organizationId: string,
  sessionId: string,
  list: {
    tasks: readonly PlanEntry[]
    /** Of the entries as the machine sent them, before secrets were removed. */
    fingerprint: string
    timestamp: bigint
  },
  tenant: Awaited<ReturnType<typeof resolveEnabledTenant>>
) {
  return execute(
    organizationId,
    async (tx, tenantId) => {
      const row = await lockedSession(tx, tenantId, sessionId)
      const { timestamp } = list
      await replaceTasks(tx, row, list.tasks, timestamp, undefined, 'tool')
      await tx.execution.update({
        where: { id: sessionId },
        data: {
          todoSource: 'tool',
          todosFingerprint: list.fingerprint,
          todosConfirmedAt: timestamp,
          lastServerActivityAt: timestamp,
          lastSessionUpdateAt: timestamp,
          updatedAt: timestamp,
        },
      })
    },
    tenant
  )
}
function findSession(
  roots: AgentSession[],
  id: string
): AgentSession | undefined {
  for (const root of roots) {
    if (root.id === id) return root
    const child = findSession(root.children ?? [], id)
    if (child) return child
  }
}
/**
 * Five minutes without an observer heartbeat is lost harness telemetry. An
 * execution is "Telemetry lost" only when it has at least one live binding
 * whose observer promised expected capabilities and every such observer went
 * silent; harnesses that never report telemetry are never "lost".
 */
export const TELEMETRY_LOST_MS = 5 * 60_000
/** Runtime inputs for a session that is only dated and filtered. */
const mcpActivityOnly = (lastMcpActivityAt: bigint | null): RuntimeInputs => ({
  projection: { lastMcpActivityAt } as RuntimeInputs['projection'],
  items: [],
  events: [],
})

export async function listActiveAgentSessions(input: {
  tenantId: string
  projectIds?: readonly string[]
  createdByUserId?: string
  now: number
}) {
  return repository.transaction(async (tx) => {
    const rows = await repository.listOpenForMetrics(
      tx,
      input.tenantId,
      input.projectIds,
      input.createdByUserId
    )
    const mcpActivity = await repository.lastMcpActivity(
      tx,
      input.tenantId,
      rows.map((row) => row.id)
    )
    return rows.filter((row) =>
      isActiveAgentSession(
        mapSession(
          row,
          row.id,
          input.now * 1000,
          null,
          [],
          null,
          mcpActivityOnly(mcpActivity.get(row.id) ?? null)
        ),
        input.now * 1000
      )
    )
  })
}

export async function countActiveAgentSessions(
  input: Parameters<typeof listActiveAgentSessions>[0]
): Promise<number> {
  return (await listActiveAgentSessions(input)).length
}

/**
 * Titles the launcher of each top-level session that has one. A launcher may be
 * outside the loaded tree; one on another project keeps its title to itself,
 * since the reader may not have that project.
 */
async function nameLaunchers(
  tx: Prisma.TransactionClient,
  tenantId: string,
  tree: AgentSession[],
  rows: SessionRow[]
) {
  const launched = tree.filter((session) => session.launchedBy)
  if (!launched.length) return
  const ids = [
    ...new Set(launched.map((session) => session.launchedBy!.sessionId)),
  ]
  const loaded = new Map(rows.map((row) => [row.id, row]))
  const missing = ids.filter((id) => !loaded.has(id))
  const found = missing.length
    ? await tx.execution.findMany({
        where: { tenantId, id: { in: missing } },
        select: {
          id: true,
          sessionTitle: true,
          run: { select: { projectId: true } },
        },
      })
    : []
  const launchers = new Map(
    [...found, ...ids.flatMap((id) => loaded.get(id) ?? [])].map((row) => [
      row.id,
      row,
    ])
  )
  for (const session of launched) {
    const launcher = launchers.get(session.launchedBy!.sessionId)
    if (launcher?.run.projectId === session.projectId)
      session.launchedBy!.title = launcher.sessionTitle
  }
}

/**
 * Puts the catalog model on each session's identity beside the reported id,
 * which stays as it is. The key stored at launch wins while it still shows.
 */
export async function nameModels(
  tx: Prisma.TransactionClient,
  tree: AgentSession[],
  rows: SessionRow[]
) {
  const named = flatten(tree).filter((session) => session.identity.model.value)
  if (!named.length) return
  let models: Awaited<ReturnType<typeof listModelIdentities>>
  try {
    models = await listModelIdentities(tx)
  } catch (error) {
    // Without the catalog the sessions show their reported ids.
    log.warn({ err: error }, 'agent_session_model_lookup_failed')
    return
  }
  const recorded = new Map(rows.map((row) => [row.id, row]))
  for (const session of named) {
    const value = session.identity.model.value!
    const row = recorded.get(session.id)
    const stored =
      row && value === (row.rawModelIdentifier ?? row.modelKey)
        ? row.canonicalModelKey
        : null
    const model =
      models.find((candidate) => candidate.key === stored) ??
      findShownModel(value, models)
    session.identity.catalogModel = model
      ? { key: model.key, name: model.name }
      : null
  }
}

/** What a tree shows beyond its rows, already read by the caller. */
type LoadedTreeInputs = Omit<treeRepository.SessionDetails, 'rows'> & {
  milestones: ReturnType<typeof deriveRunMilestones>
  attempts: ReturnType<typeof deriveRunAttempts>
  /** The moment every session of the tree is judged at, in milliseconds. */
  at: number
}

/** The trees of the given rows, with the work each session shows. */
export function treeWithReports(
  rows: SessionRow[],
  loaded: LoadedTreeInputs
): AgentSession[] {
  if (!rows.length) return []
  const {
    telemetryLost,
    reports,
    accessRequests,
    stageEvents: events,
    runtimeInputs,
    milestones,
    attempts,
  } = loaded
  const histories = new Map<string, NonNullable<AgentSession['stageHistory']>>()
  const ids = new Set(rows.map((row) => row.id))
  for (const event of events) {
    const metadata = event.metadata
    if (
      !event.executionId ||
      !ids.has(event.executionId) ||
      !metadata ||
      typeof metadata !== 'object' ||
      Array.isArray(metadata) ||
      !AGENT_SESSION_STAGES.some((stage) => stage === metadata.stage)
    )
      continue
    const history = histories.get(event.executionId) ?? []
    history.push({
      stage: metadata.stage as NonNullable<
        AgentSession['stageHistory']
      >[number]['stage'],
      at: new Date(Number(event.occurredAt) * 1000).toISOString(),
    })
    histories.set(event.executionId, history)
  }
  const preferred = new Map<string, (typeof reports)[number]>()
  for (const report of reports) {
    if (!preferred.has(report.executionId))
      preferred.set(report.executionId, report)
  }
  const tree = sessionTree(
    rows,
    loaded.at,
    new Map(
      [...preferred].map(([id, report]) => [
        id,
        {
          id: report.id,
          status: report.status,
          result: report.result,
          title: report.title,
          // A synthetic recovery report speaks for 876, not the worker: its
          // summary is never the session's subtitle (PROJ-214).
          summary: report.kind === 'recovery' ? null : (report.summary ?? null),
          ...(report.kind === 'recovery' ? { synthetic: true } : {}),
          submittedAt: new Date(
            Number(report.submittedAt) * 1000
          ).toISOString(),
        },
      ])
    ),
    histories,
    runtimeInputs
  )
  const terminalExecutionIds = new Set<string>()
  for (const row of rows) {
    if (
      row.finishedAt !== null ||
      row.sessionOutcome !== null ||
      isTerminalExecutionStatus(row.status)
    ) {
      terminalExecutionIds.add(row.id)
    }
  }
  const collectEndedSessions = (sessions: AgentSession[]) => {
    for (const session of sessions) {
      if (session.state === 'ended') terminalExecutionIds.add(session.id)
      collectEndedSessions(session.children ?? [])
    }
  }
  collectEndedSessions(tree)
  const isStalePendingRequest = (request: (typeof accessRequests)[number]) =>
    request.status === 'pending' &&
    (terminalExecutionIds.has(request.executionId) ||
      request.executionTerminal === true ||
      request.tokenExpired === true)
  const attach = (sessions: AgentSession[]) => {
    for (const session of sessions) {
      session.accessRequests = accessRequests
        .filter(
          (request) =>
            !isStalePendingRequest(request) &&
            (request.executionId === session.id ||
              (request.parentExecutionId === session.id &&
                request.status === 'pending'))
        )
        .map(
          ({
            parentExecutionId: _parentExecutionId,
            tokenExpired: _tokenExpired,
            executionTerminal: _executionTerminal,
            ...request
          }) => request
        )
      // The root shows what the whole Run earned, a worker only its own.
      session.milestones =
        milestones.get(
          session.parentId === null ? session.runId : session.id
        ) ?? []
      const runAttempts = attempts.get(session.runId) ?? []
      session.attempts = executionAttempts(session, runAttempts)
      // The Run's attempts across Executions (which relaunch replaced which)
      // stay on the root, apart from any one session's own attempts.
      if (session.parentId === null) session.runAttempts = runAttempts
      // Progress is only a live signal: ended sessions have outcome, and a
      // quiet execution needs fresh server activity to tell "No progress
      // reported" apart from "No recent activity".
      if (session.state === 'ended') session.progressStatus = 'unknown'
      else if (telemetryLost.has(session.id))
        session.progressStatus = 'telemetry_lost'
      else if (session.state !== 'active') session.progressStatus = 'unknown'
      attach(session.children ?? [])
    }
  }
  attach(tree)
  return tree
}

/** Every session of a tree, parents before their children. */
const flatten = (sessions: readonly AgentSession[]): AgentSession[] =>
  sessions.flatMap((session) => [session, ...flatten(session.children ?? [])])

/** The tree of outlines alone: who is under whom, and who is live. */
export const outlineTree = (
  outlines: readonly treeRepository.SessionOutline[],
  at: number
) =>
  sessionTree(
    outlines.map(({ row }) => row),
    at,
    undefined,
    undefined,
    new Map(
      outlines.map(({ row, lastMcpActivityAt }) => [
        row.id,
        mcpActivityOnly(lastMcpActivityAt),
      ])
    )
  )

/** Attempt numbers of Executions on their Briefs, as `sessionTree` counts them. */
function briefAttemptNumbers(
  rows: readonly treeRepository.BriefAttemptRow[]
): Map<string, number> {
  const counts = new Map<string, number>()
  const numbers = new Map<string, number>()
  for (const { id, briefId } of sortBriefAttempts([...rows])) {
    if (!briefId) continue
    const number = (counts.get(briefId) ?? 0) + 1
    counts.set(briefId, number)
    numbers.set(id, number)
  }
  return numbers
}

type ChosenSessions = {
  /** Place the sessions in their trees. */
  outlines: readonly treeRepository.SessionOutline[]
  /** The sessions that will be returned. */
  shownIds: ReadonlySet<string>
  /** The sessions whose names decide theirs. */
  contextIds: readonly string[]
  attempts: readonly treeRepository.BriefAttemptRow[]
  /** The moment every session is judged at, in milliseconds. */
  at: number
}

/** What the trees of chosen sessions show, in two statements. */
async function readShown(
  tx: Prisma.TransactionClient,
  tenantId: string,
  { outlines, shownIds, contextIds, at }: ChosenSessions,
  /** Reads in place of `readSections`, to digest what is read. */
  digesting?: SectionReader
) {
  const details = await treeRepository.sessionDetails(
    tx,
    tenantId,
    {
      ids: [...shownIds],
      contextIds,
      timestamp: BigInt(Math.floor(at / 1000)),
      telemetryLostSeconds: TELEMETRY_LOST_MS / 1000,
      ...(digesting ? { quietSeconds: NO_PROGRESS_MS / 1000 } : {}),
    },
    digesting
  )
  const shown = outlines.filter(({ row }) => shownIds.has(row.id))
  const runIds = [...new Set(shown.map(({ row }) => row.runId))]
  const evidence = await listRunEvidence(
    tx,
    tenantId,
    { runIds, executionIds: [...shownIds] },
    digesting
  )
  return { details, evidence, runIds }
}

/**
 * The full trees of chosen sessions. Costs two statements however large the
 * Run or the tenant is, and two more to name models from the catalog.
 */
async function treesOf(
  tx: Prisma.TransactionClient,
  tenantId: string,
  organizationId: string,
  chosen: ChosenSessions,
  digesting?: SectionReader
): Promise<AgentSession[]> {
  if (chosen.shownIds.size === 0) return []
  const { details, evidence, runIds } = await readShown(
    tx,
    tenantId,
    chosen,
    digesting
  )
  const rows = chosen.outlines.map(({ row }) => details.rows.get(row.id) ?? row)
  const tree = treeWithReports(rows, {
    ...details,
    milestones: deriveRunMilestones(
      organizationId,
      runIds,
      evidence.milestones
    ),
    attempts: deriveRunAttempts(runIds, evidence.attempts),
    at: chosen.at,
  })
  await nameLaunchers(tx, tenantId, tree, rows)
  await nameModels(tx, tree, rows)
  const numbers = briefAttemptNumbers(chosen.attempts)
  for (const session of flatten(tree))
    session.attempt = numbers.get(session.id) ?? null
  return tree
}

/** Chooses one session with everything under it, in one statement. */
async function chooseSession(
  tx: Prisma.TransactionClient,
  tenantId: string,
  id: string
): Promise<ChosenSessions & { shown: AgentSession[] }> {
  const at = Date.now()
  const { outlines, attempts } = await treeRepository.lineageOutlines(
    tx,
    tenantId,
    id
  )
  const placed = flatten(outlineTree(outlines, at))
  const target = placed.find((session) => session.id === id)
  if (!target) return fail('agent-sessions/not-found', { param: 'sessionId' })
  const shown = flatten([target])
  return {
    outlines,
    attempts,
    at,
    shown,
    shownIds: new Set(shown.map((session) => session.id)),
    contextIds: target.parentId
      ? placed.flatMap((session) =>
          session.id === target.parentId || session.parentId === target.parentId
            ? [session.id]
            : []
        )
      : [],
  }
}

/**
 * One session with everything under it. Reads that session, its ancestors and
 * its siblings' names, never the rest of its Run.
 */
async function sessionById(
  tx: Prisma.TransactionClient,
  tenantId: string,
  organizationId: string,
  id: string
): Promise<AgentSession> {
  const chosen = await chooseSession(tx, tenantId, id)
  return findSession(await treesOf(tx, tenantId, organizationId, chosen), id)!
}

const revisionOf = (value: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(value))
    .digest('base64url')
    .slice(0, 22)

type SessionAttempt = NonNullable<AgentSession['attempts']>[number]

/**
 * A session's attempts: one per start of its own Execution, numbered from 1
 * by its runtime binding's restart count. Run attempts of other Executions
 * (siblings on the same Brief, workers under a root) never appear here.
 */
export function executionAttempts(
  session: Pick<AgentSession, 'id' | 'issueId' | 'briefId' | 'runtime'>,
  runAttempts: readonly SessionAttempt[]
): SessionAttempt[] {
  const own = runAttempts.find((attempt) => attempt.executionId === session.id)
  const restarts = session.runtime?.attemptNumber
  const count =
    typeof restarts === 'number' && restarts >= 1
      ? Math.floor(restarts)
      : own
        ? 1
        : 0
  return Array.from({ length: count }, (_, index) => {
    const number = index + 1
    const latest = number === count
    return {
      issueId: own?.issueId ?? session.issueId,
      executionId: session.id,
      number,
      outcome: latest ? (own?.outcome ?? null) : null,
      briefId: own?.briefId ?? session.briefId ?? null,
      briefRevision: own?.briefRevision ?? null,
    }
  })
}

function workerBrief(id: string, parentId: string): string {
  return `876 tracking — your session: ${id} (parent ${parentId}).
Use projects_session update. Save the report with the execution.report workflow (execution="${id}", bodyMarkdown, status="final", result), then projects_session end (session="${id}", outcome, summary, changedPaths). No new Issue or session. Docs if assigned.
Without Projects access, return report for orchestrator to save, then:
876: OUTCOME=<completed|failed> CHANGED=<comma-separated paths> SUMMARY=<one line>`
}
type StartContext = {
  project: { id: string }
  issue: { id: string; creatorActorId?: string | null } | null
  state: { id: string; key: string } | null
  type: { id: string; key: string } | null
  /** The resolved Goal (input is a key or id); only ever fills an Issue with none. */
  goalId?: string
}
/** Fill an existing Issue's empty Goal; a Goal already set is never replaced. */
async function adoptGoalForExistingIssue(
  tx: Prisma.TransactionClient,
  tenantId: string,
  context: StartContext
): Promise<void> {
  if (!context.issue || !context.goalId) return
  await setIssueGoalIfMissing(tx, {
    tenantId,
    issueId: context.issue.id,
    goalId: context.goalId,
  })
}
/** Catalogue and parent-less lookups need no atomicity; keep them off the transaction clock. */
async function startContext(
  tenantId: string,
  input: StartAgentSessionInput
): Promise<StartContext> {
  if (!input.projectId && !input.projectKey && !input.issueKey)
    return fail('agent-sessions/project-required', { param: 'projectKey' })
  const found = await repository.startLookups(tenantId, input)
  if (
    input.issueKey &&
    !found.issue &&
    (found.project || (!input.projectId && !input.projectKey))
  )
    return fail('agent-sessions/issue-not-found', { param: 'issueKey' })
  if (!found.project)
    return fail('projects/project-not-found', {
      param: input.projectId ? 'projectId' : 'projectKey',
    })
  if (input.goalId && !found.goal)
    return fail('projects/invalid-request', {
      param: 'goalId',
      message: 'Invalid goalId: Goal not found in this project.',
      description: 'Goal not found in this project.',
    })
  if (input.issueKey && !found.issue)
    return fail('agent-sessions/issue-not-found', { param: 'issueKey' })
  const { project, issue, state, type } = found
  const goalId = found.goal?.id
  if (issue) return { project, issue, state: null, type: null, goalId }
  if (!state || !type)
    return fail('projects/invalid-request', {
      param: !state ? 'workflowState' : 'workItemType',
      message: !state
        ? 'Invalid workflowState: Project has no default workflow state.'
        : 'Invalid workItemType: Project has no default work item type.',
      description: !state
        ? 'Project has no default workflow state.'
        : 'Project has no default work item type.',
    })
  return { project, issue: null, state, type, goalId }
}
function sessionWebUrl(id: string): string {
  return `${projectsWebOrigin(process.env)}/agents?session=${encodeURIComponent(id)}`
}

/**
 * A session that starts on a Brief is an attempt on it. The attempt rules
 * (conflicts, closed Briefs, superseded roots, continuation chains) live only
 * in joinBriefAttempt, so this adapter maps its result to a session.
 */
function hasRuntimeAttachment(input: StartAgentSessionInput): boolean {
  return (
    Boolean(input.t3Thread) ||
    input.threadRef !== undefined ||
    input.runRef !== undefined ||
    input.pid !== undefined
  )
}

async function attachSessionRuntime(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionId: string,
  input: StartAgentSessionInput,
  timestamp: bigint
): Promise<void> {
  if (!hasRuntimeAttachment(input)) return
  const isT3 = Boolean(input.t3Thread) || input.threadRef !== undefined
  let validMachineId = input.machineId
  if (validMachineId !== undefined) {
    const machineDelegate = (
      tx as Prisma.TransactionClient & {
        machine?: {
          findUnique: (args: {
            where: { tenantId_id: { tenantId: string; id: string } }
            select: { id: true }
          }) => Promise<{ id: string } | null>
        }
      }
    ).machine
    if (machineDelegate) {
      const enrolled = await machineDelegate.findUnique({
        where: { tenantId_id: { tenantId, id: validMachineId } },
        select: { id: true },
      })
      if (!enrolled) validMachineId = undefined
    }
  }
  if (!isT3 && input.runRef === undefined && input.pid === undefined) return
  const existing = await tx.executionRuntimeBinding.findUnique({
    where: { executionId },
  })
  if (existing) {
    const canRefreshHeartbeat =
      existing.authority !== 'projects' &&
      ['starting', 'connected', 'running'].includes(existing.runtimeStatus)
    await tx.executionRuntimeBinding.update({
      where: { executionId },
      data: {
        ...(input.threadRef !== undefined
          ? { threadRef: input.threadRef }
          : {}),
        ...(input.runRef !== undefined ? { runRef: input.runRef } : {}),
        ...(validMachineId !== undefined ? { machineId: validMachineId } : {}),
        ...(input.pid !== undefined ? { pid: input.pid } : {}),
        ...(input.pidStartTime !== undefined
          ? { pidStartTime: input.pidStartTime }
          : {}),
        ...(isT3 && existing.provider === 'local' ? { provider: 't3' } : {}),
        ...(input.identity?.harness !== undefined &&
        (!existing.harness || input.identity.source === 'observed')
          ? { harness: input.identity.harness }
          : {}),
        ...(input.identity?.model !== undefined &&
        (!existing.model || input.identity.source === 'observed')
          ? { model: input.identity.model }
          : {}),
        ...(canRefreshHeartbeat
          ? { heartbeatAt: timestamp, runtimeUpdatedAt: timestamp }
          : {}),
      },
    })
  } else {
    await tx.executionRuntimeBinding.create({
      data: {
        executionId,
        tenantId,
        provider: isT3 ? 't3' : 'local',
        authority: 'observed',
        harness: input.identity?.harness ?? null,
        model: input.identity?.model ?? null,
        machineId: validMachineId ?? null,
        ...(input.pid !== undefined ? { pid: input.pid } : {}),
        ...(input.pidStartTime !== undefined
          ? { pidStartTime: input.pidStartTime }
          : {}),
        threadRef: input.threadRef ?? null,
        runRef: input.runRef ?? null,
        runtimeStatus: 'running',
        runtimeUpdatedAt: timestamp,
        heartbeatAt: timestamp,
      },
    })
  }
}

async function startOnBrief(
  organizationId: string,
  briefId: string,
  input: StartAgentSessionInput,
  createdByUserId?: string | null,
  /** Asked when the call changes its own session or names a parent. */
  ask?: {
    parent: (id: string) => Promise<SessionAnswer>
    session: (id: string) => Promise<SessionAnswer>
  },
  proof: PersonProof = NO_PERSON_PROOF
): Promise<ServiceResult<AgentSessionStartResult>> {
  // Dynamic import: the delivery service imports this module for parents.
  const { joinBriefAttempt } =
    await import('../delivery/delivery.execution-service.js')
  const joined = await joinBriefAttempt(organizationId, briefId, {
    requireBriefRun: true,
    proof,
    ...(input.nativeRef ? { nativeRef: input.nativeRef } : {}),
    ...(input.parent ? { parent: input.parent } : {}),
    ...(input.identity ? { identity: input.identity } : {}),
    ...(input.accountLabel ? { accountLabel: input.accountLabel } : {}),
    ...(input.machineId ? { machineId: input.machineId } : {}),
    ...(input.repository ? { repository: input.repository } : {}),
    ...(input.branch ? { branch: input.branch } : {}),
    ...(input.join !== undefined ? { join: input.join } : {}),
    ...(ask ? { askParent: ask.parent, askSession: ask.session } : {}),
    writesSession: hasRuntimeAttachment(input),
  })
  if (joined.error) return { data: null, error: joined.error }
  const { id, runId } = joined.data.execution
  const attachRuntime = hasRuntimeAttachment(input)
  if (attachRuntime || createdByUserId) {
    const attached = await execute(organizationId, async (tx, tenantId) => {
      if (createdByUserId)
        await setOpenRunCreatorIfMissing(tx, tenantId, runId, createdByUserId)
      if (attachRuntime)
        await attachSessionRuntime(tx, tenantId, id, input, now())
      return true
    })
    if (attached.error) return { data: null, error: attached.error }
  }
  const session = await execute(organizationId, (tx, tenantId) =>
    sessionById(tx, tenantId, organizationId, id)
  )
  if (session.error) return { data: null, error: session.error }
  return {
    data: {
      session: session.data,
      url: sessionWebUrl(id),
      workerBrief: workerBrief(id, session.data.parentId ?? id),
    },
    error: null,
  }
}

async function findOpenByNativeRef(
  tx: Prisma.TransactionClient,
  tenantId: string,
  nativeRef: string
): Promise<repository.OpenSessionRow | null> {
  return repository.findOpenByNativeRef(tx, tenantId, nativeRef)
}

async function ensureActiveRunForSession(
  tx: Prisma.TransactionClient,
  tenantId: string,
  options: {
    projectId: string
    issueId: string
    existingIssue: boolean
    title: string
    timestamp: bigint
    /** The person who started the session; the Run's launcher ceiling. */
    createdByUserId?: string | null
  }
): Promise<string> {
  if (options.existingIssue) {
    const openRun =
      (await repository.findOpenRunByIssue?.(tx, tenantId, options.issueId)) ??
      null
    if (openRun) {
      if (options.createdByUserId)
        await setOpenRunCreatorIfMissing(
          tx,
          tenantId,
          openRun.id,
          options.createdByUserId
        )
      if (openRun.status === 'proposed' || openRun.startedAt == null) {
        await tx.run.update({
          where: { id: openRun.id },
          data: {
            ...(openRun.status === 'proposed'
              ? { status: 'implementing' }
              : {}),
            ...(openRun.startedAt == null
              ? { startedAt: options.timestamp }
              : {}),
          },
        })
      }
      return openRun.id
    }
  }
  const run = await createRunInTransaction(
    {
      id: generateId('run'),
      tenantId,
      issueId: options.issueId,
      projectId: options.projectId,
      title: options.title,
      strategy: 'direct',
      baseBranch: null,
      workingBranch: null,
      targets: [],
      sourceRef: null,
      createdByUserId: options.createdByUserId ?? null,
      planId: null,
      planRevisionId: null,
      harnessSessionId: null,
      executionPattern: null,
      baseRevision: null,
      result: null,
      completionSummary: null,
      createdAt: options.timestamp,
      updatedAt: options.timestamp,
    },
    tx
  )
  await tx.run.update({
    where: { id: run.id },
    data: { status: 'implementing', startedAt: options.timestamp },
  })
  return run.id
}

async function createRootSessionFromContext(
  tx: Prisma.TransactionClient,
  tenantId: string,
  context: StartContext,
  options: {
    title: string
    summary?: string
    goalId?: string
    stage?: StartAgentSessionInput['stage']
    identity?: StartAgentSessionInput['identity']
    nativeRef?: string
    role?: string
    timestamp: bigint
    createdByUserId?: string | null
    proof: PersonProof
  }
): Promise<{
  executionId: string
  runId: string
  projectId: string
  issueId: string
}> {
  const personUserId = await personOfNewSession({
    ...options.proof,
    hasParent: false,
    parentPersonUserId: null,
  })
  const { runId, projectId, issueId } = await resolveRootRun(
    tx,
    tenantId,
    context,
    { title: options.title, summary: options.summary },
    options.timestamp,
    options.createdByUserId ?? personUserId
  )
  const executionId = generateId('execution')
  const created = await createExecutionInTransaction(
    {
      id: executionId,
      tenantId,
      runId,
      personUserId,
      parentExecutionId: null,
      delegationDepth: 0,
      stepId: null,
      briefId: null,
      sourceRef: null,
      harnessSessionId: null,
      role: options.role ?? '',
      harnessKey: null,
      harnessVersion: null,
      routeKey: null,
      modelKey: null,
      rawModelIdentifier: null,
      reasoningEffort: null,
      rawReasoningEffort: null,
      status: 'running',
      startedAt: options.timestamp,
      createdAt: options.timestamp,
      updatedAt: options.timestamp,
    },
    tx
  )
  if (!created) fail('agent-sessions/ended')
  await tx.execution.update({
    where: { id: executionId },
    data: {
      sessionTitle: options.title,
      sessionStage: options.stage ?? 'implementing',
      lastServerActivityAt: options.timestamp,
      ...(options.nativeRef ? { nativeRef: options.nativeRef } : {}),
      ...identityPatch(options.identity),
    },
  })
  await recordStage(tx, {
    tenantId,
    projectId,
    issueId,
    runId,
    executionId,
    stage: options.stage ?? 'implementing',
    timestamp: options.timestamp,
  })
  return {
    executionId,
    runId,
    projectId,
    issueId,
  }
}

const UNPLANNED_ISSUE_TITLE = 'Agent sessions without an Issue'

/** Finds or creates the project's standing Issue, serialized per project. */
async function standingIssue(
  tx: Prisma.TransactionClient,
  tenantId: string,
  context: StartContext,
  timestamp: bigint
): Promise<{ id: string; created: boolean }> {
  const { project, state, type } = context
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`standing-issue:${tenantId}:${project.id}`}, 0))`
  const found = await tx.issue.findFirst({
    where: {
      tenantId,
      projectId: project.id,
      creatorActorType: 'agent',
      creatorActorId: UNPLANNED_ACTOR_ID,
      deletedAt: null,
    },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  })
  if (found) return { id: found.id, created: false }
  const issue = await createIssueInTransaction(
    tx,
    {
      id: generateId('issue'),
      tenantId,
      projectId: project.id,
      title: UNPLANNED_ISSUE_TITLE,
      description:
        'Standing Issue for agent sessions that started without an Issue. Sessions move to their own Issue when the agent names one.',
      goalId: null,
      status: state!.key,
      workflowStateId: state!.id,
      typeKey: type!.key,
      workItemTypeId: type!.id,
      priority: 'none',
      position: 0,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    { type: 'agent', id: UNPLANNED_ACTOR_ID }
  )
  return { id: issue.id, created: true }
}

/**
 * The Run a new root session joins. A start naming neither an Issue nor a Goal
 * joins the standing Issue's Run, as does every unplanned (hook) start: a
 * session is never a reason to add an Issue to the backlog.
 */
async function resolveRootRun(
  tx: Prisma.TransactionClient,
  tenantId: string,
  context: StartContext,
  input: StartAgentSessionInput,
  timestamp: bigint,
  createdByUserId?: string | null
): Promise<{ runId: string; projectId: string; issueId: string }> {
  const { project } = context
  if (!context.issue && (input.unplanned || !context.goalId)) {
    const standing = await standingIssue(tx, tenantId, context, timestamp)
    const runId = await ensureActiveRunForSession(tx, tenantId, {
      projectId: project.id,
      issueId: standing.id,
      existingIssue: !standing.created,
      title: UNPLANNED_ISSUE_TITLE,
      timestamp,
      createdByUserId,
    })
    return { runId, projectId: project.id, issueId: standing.id }
  }
  let issue = context.issue
  if (!issue) {
    issue = await createIssueInTransaction(
      tx,
      {
        id: generateId('issue'),
        tenantId,
        projectId: project.id,
        title: input.title,
        description: input.summary ?? null,
        goalId: context.goalId ?? null,
        status: context.state!.key,
        workflowStateId: context.state!.id,
        typeKey: context.type!.key,
        workItemTypeId: context.type!.id,
        priority: 'none',
        position: 0,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      { type: 'agent' }
    )
  }
  await adoptGoalForExistingIssue(tx, tenantId, context)
  const runId = await ensureActiveRunForSession(tx, tenantId, {
    projectId: project.id,
    issueId: issue.id,
    existingIssue: Boolean(context.issue),
    title: input.title,
    timestamp,
    createdByUserId,
  })
  return { runId, projectId: project.id, issueId: issue.id }
}

/** True when the session's Run belongs to the project's standing Issue. */
async function onStandingIssue(
  tx: Prisma.TransactionClient,
  tenantId: string,
  row: { run: { issueId: string; issue: unknown } }
): Promise<boolean> {
  const issueRecord = row.run.issue as
    { creatorActorId?: string | null } | undefined
  if (issueRecord && 'creatorActorId' in issueRecord)
    return issueRecord.creatorActorId === UNPLANNED_ACTOR_ID
  return Boolean(
    await tx.issue.findFirst({
      where: {
        tenantId,
        id: row.run.issueId,
        creatorActorId: UNPLANNED_ACTOR_ID,
      },
      select: { id: true },
    })
  )
}

/**
 * A session moved to another project takes its open runtime bindings and
 * their observers along; the observer remembers the old project so that
 * events sent before the move are still accepted.
 */
async function moveRuntimeProject(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionId: string,
  fromProjectId: string,
  toProjectId: string
) {
  if (fromProjectId === toProjectId) return
  const bindings = await tx.runtimeSessionBinding.findMany({
    where: { tenantId, executionId, endedAt: null },
    select: { observerInstanceId: true },
  })
  if (!bindings.length) return
  await tx.runtimeSessionBinding.updateMany({
    where: { tenantId, executionId, endedAt: null },
    data: { projectId: toProjectId },
  })
  await tx.runtimeObserverInstance.updateMany({
    where: {
      tenantId,
      id: { in: [...new Set(bindings.map((row) => row.observerInstanceId))] },
    },
    data: { projectId: toProjectId, movedFromProjectId: fromProjectId },
  })
}

/** Moves ad-hoc session tasks and attempts created on the old Run/Issue to the new Run/Issue. */
async function moveSessionTasks(
  tx: Prisma.TransactionClient,
  row: Pick<repository.OpenSessionRow, 'id' | 'tenantId' | 'assignedTasks'>,
  previous: { runId: string; issueId: string },
  moved: { runId: string; projectId: string; issueId: string },
  timestamp: bigint
): Promise<void> {
  if (row.assignedTasks.length === 0) return
  await tx.runTask.updateMany({
    where: {
      tenantId: row.tenantId,
      assignedExecutionId: row.id,
      issueId: previous.issueId,
      planId: null,
      key: null,
    },
    data: {
      projectId: moved.projectId,
      issueId: moved.issueId,
      updatedAt: timestamp,
    },
  })
  await tx.runTaskAttempt.updateMany({
    where: {
      tenantId: row.tenantId,
      executionId: row.id,
      runId: previous.runId,
    },
    data: {
      runId: moved.runId,
      updatedAt: timestamp,
    },
  })
}

/**
 * Moves open in-process sub-agents, and theirs, along with their parent when it
 * moves off the standing bucket. One with a Brief or an Issue of its own stays,
 * with everything under it.
 */
async function moveInProcessSubagents(
  tx: Prisma.TransactionClient,
  tenantId: string,
  parentId: string,
  previous: { runId: string; issueId: string },
  moved: { runId: string; projectId: string; issueId: string },
  timestamp: bigint
): Promise<string[]> {
  if (typeof tx.execution?.findMany !== 'function') return []
  const childIds: string[] = []
  const seen = new Set([parentId])
  let parents = [parentId]
  while (parents.length) {
    const children = await tx.execution.findMany({
      where: {
        tenantId,
        parentExecutionId: { in: parents },
        runId: previous.runId,
        briefId: null,
        assignedIssueId: null,
      },
      select: { id: true, finishedAt: true, sessionOutcome: true },
    })
    parents = []
    for (const child of children) {
      if (seen.has(child.id)) continue
      seen.add(child.id)
      // An ended sub-agent can still have open ones under it.
      parents.push(child.id)
      if (child.finishedAt == null && child.sessionOutcome == null)
        childIds.push(child.id)
    }
  }
  if (childIds.length === 0) return []
  if (typeof tx.execution?.updateMany === 'function') {
    await tx.execution.updateMany({
      where: { tenantId, id: { in: childIds } },
      data: { runId: moved.runId, updatedAt: timestamp },
    })
  }
  if (typeof tx.runTask?.updateMany === 'function') {
    await tx.runTask.updateMany({
      where: {
        tenantId,
        assignedExecutionId: { in: childIds },
        issueId: previous.issueId,
        planId: null,
        key: null,
      },
      data: {
        projectId: moved.projectId,
        issueId: moved.issueId,
        updatedAt: timestamp,
      },
    })
  }
  if (typeof tx.runTaskAttempt?.updateMany === 'function') {
    await tx.runTaskAttempt.updateMany({
      where: {
        tenantId,
        executionId: { in: childIds },
        runId: previous.runId,
      },
      data: {
        runId: moved.runId,
        updatedAt: timestamp,
      },
    })
  }
  return childIds
}

/**
 * A session that names its harness ref but no harness takes the harness from
 * the ref, so no hook-started or calling session is stored without one.
 */
export function withHarnessFromNativeRef(
  input: StartAgentSessionInput
): StartAgentSessionInput {
  if (input.identity?.harness || !input.nativeRef) return input
  const harness = parseNativeRef(input.nativeRef)?.harness
  if (!harness) return input
  return {
    ...input,
    identity: { ...input.identity, harness, source: 'observed' },
  }
}

export async function start(
  organizationId: string,
  requested: StartAgentSessionInput,
  actorUserId?: string | null,
  canWriteExistingProject?: (projectId: string) => Promise<boolean>,
  createdByUserId = actorUserId,
  /** Whether the caller may change a session that is already there. */
  askSession?: (sessionId: string, param: string) => Promise<SessionAnswer>,
  proof: PersonProof = NO_PERSON_PROOF
): Promise<ServiceResult<AgentSessionStartResult>> {
  const input = withoutSecrets(withHarnessFromNativeRef(requested))
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error)
    return {
      data: null,
      error: withErrorField(tenant.error, 'organizationId'),
    }
  let context: StartContext | null = null
  // Rights may reach Core, so they are asked before a transaction holds locks.
  const answers = new Map<string, SessionAnswer>()
  const askExisting = async (): Promise<boolean> => {
    if (!input.nativeRef || (!canWriteExistingProject && !askSession))
      return false
    const open = await repository.placeOfOpenNativeRef(
      tenant.data.id,
      input.nativeRef
    )
    if (!open) return false
    answers.set(
      `${open.id} ${open.projectId}`,
      await askNamedSession(open.id, open.projectId, 'nativeRef')
    )
    return true
  }
  /** Whether the caller may change a session, or put one under it. */
  const askNamedSession = async (
    id: string,
    projectId: string,
    param: 'nativeRef' | 'parent'
  ): Promise<SessionAnswer> => {
    // Without access to its Project it reads as one that does not exist.
    if (
      canWriteExistingProject &&
      projectId !== context?.project.id &&
      !(await canWriteExistingProject(projectId))
    )
      return { error: getError('agent-sessions/not-found', { param }) }
    return (await askSession?.(id, param)) ?? ALLOWED
  }
  const askParent = async () => {
    // A Brief attempt may be there already, which then keeps its parent.
    if (!input.parent || input.briefId) return
    if (!canWriteExistingProject && !askSession) return
    let place: { id: string; projectId: string } | null
    if ('sessionId' in input.parent) {
      const id = input.parent.sessionId
      const projectId = await repository.projectOfSession(tenant.data!.id, id)
      place = projectId ? { id, projectId } : null
    } else
      place = await repository.placeOfOpenNativeRef(
        tenant.data!.id,
        input.parent.nativeRef
      )
    if (place)
      answers.set(
        `${place.id} ${place.projectId}`,
        await askNamedSession(place.id, place.projectId, 'parent')
      )
  }
  // The same chat keeps its session, and a parent is read for a new one only.
  const askRights = async () => {
    if (!(await askExisting())) await askParent()
  }
  /** Fails unless the caller may change this session. */
  const checkRights = (open: {
    id: string
    run: { projectId: string }
  }): SessionGrant => {
    if (!canWriteExistingProject && !askSession) return ALLOWED
    const answer = answers.get(`${open.id} ${open.run.projectId}`)
    if (!answer) throw new RightsNotAskedError()
    return answer.error ? fail(answer.error.code, answer.error) : answer
  }
  const withRights = async <T>(run: () => Promise<T>) => {
    await askRights()
    try {
      return await run()
    } catch (error) {
      // A hook of the same chat registered the session in between.
      if (!(error instanceof RightsNotAskedError)) throw error
      await askRights()
      return lastTry(run)
    }
  }
  // One implementation of the Brief attempt rules: joinBriefAttempt (D08).
  if (input.briefId) {
    // A Brief attempt is a new Execution: retire the unplanned one it replaces.
    if (input.nativeRef && !input.unplanned) {
      const retired = await withRights(() =>
        execute(organizationId, async (tx, tenantId) => {
          const open = await findOpenByNativeRef(tx, tenantId, input.nativeRef!)
          if (!open || !(await onStandingIssue(tx, tenantId, open))) return null
          await checkRights(open).confirm(tx, tenantId)
          const timestamp = now()
          await tx.execution.update({
            where: { id: open.id },
            data: {
              status: 'completed',
              finishedAt: timestamp,
              sessionOutcome: 'handed_off',
              reportSummary: 'Moved to a Brief attempt',
              updatedAt: timestamp,
            },
          })
          await skipOpenTodos(tx, tenantId, [open.id], timestamp)
          return null
        })
      )
      if (retired.error) return { data: null, error: retired.error }
    }
    const askById = (param: 'nativeRef' | 'parent') => async (id: string) => {
      const projectId = await repository.projectOfSession(tenant.data.id, id)
      return projectId ? askNamedSession(id, projectId, param) : ALLOWED
    }
    return startOnBrief(
      organizationId,
      input.briefId,
      input,
      createdByUserId,
      { parent: askById('parent'), session: askById('nativeRef') },
      proof
    )
  }
  const hasExplicitParentSessionId = Boolean(
    input.parent && 'sessionId' in input.parent
  )
  // A child of a named session takes its Project from that session, so only
  // an Issue of its own needs a lookup.
  if (
    hasExplicitParentSessionId
      ? Boolean(input.issueKey)
      : Boolean(input.projectId || input.projectKey || input.issueKey) ||
        (!input.parent && !input.briefId && !input.nativeRef)
  ) {
    try {
      context = await startContext(tenant.data.id, input)
    } catch (error) {
      if (error instanceof SessionError)
        return { data: null, error: getError(error.code, error.options) }
      throw error
    }
  }
  const startInTransaction = async (
    tx: Prisma.TransactionClient,
    tenantId: string
  ) => {
    const timestamp = now()
    let takeover = NO_TAKEOVER
    const takeOver = async (
      successorId: string,
      runId: string,
      role: string | null | undefined
    ) => {
      if (input.unplanned || normalizeExecutionRole(role) !== 'orchestrator')
        return
      takeover = await takeOverIdleSessions(tx, tenantId, {
        successorId,
        runId,
        actorUserId,
        timestamp,
      })
    }
    if (input.nativeRef)
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`native-session:${tenantId}:${input.nativeRef}`}, 0))`
    const existingByRef = input.nativeRef
      ? await findOpenByNativeRef(tx, tenantId, input.nativeRef)
      : null

    if (existingByRef) {
      checkRights(existingByRef)
      // An unplanned session moves to the real Issue's Run when the agent
      // names its work; the Execution (and its live card) stays the same.
      // PROJ-220: a session wrongly registered as another orchestrator's
      // worker re-registers itself as an orchestrator on the Issue it names.
      // It leaves that parent and keeps its own children, which reference it.
      const reroot = Boolean(
        context &&
        !input.unplanned &&
        !input.parent &&
        input.identity?.role === 'orchestrator' &&
        existingByRef.parentExecutionId &&
        // A worker delegated on a Brief stays under its orchestrator.
        !existingByRef.briefId
      )
      // A session that starts again naming an Issue other than its own moves
      // to it (an orchestrator the hook registered before it knew its Issue).
      // A worker delegated on a Brief or under a parent keeps its place.
      const assignsRoot = Boolean(
        context &&
        !input.unplanned &&
        !input.parent &&
        !existingByRef.briefId &&
        (!existingByRef.parentExecutionId || reroot)
      )
      const namesOtherWork = Boolean(
        context &&
        assignsRoot &&
        (context.issue
          ? context.issue.id !== existingByRef.run.issueId
          : context.project.id !== existingByRef.run.projectId)
      )
      const moved =
        context &&
        !input.unplanned &&
        (reroot ||
          namesOtherWork ||
          (assignsRoot && (await onStandingIssue(tx, tenantId, existingByRef))))
          ? await resolveRootRun(
              tx,
              tenantId,
              context,
              input,
              timestamp,
              existingByRef.personUserId ?? createdByUserId
            )
          : null
      const previousRunId = existingByRef.runId
      const previousIssueId = existingByRef.run.issueId
      await tx.execution.update({
        where: { id: existingByRef.id },
        data: {
          lastServerActivityAt: timestamp,
          updatedAt: timestamp,
          ...(reroot ? { parentExecutionId: null } : {}),
          ...(moved ? { runId: moved.runId, assignedIssueId: null } : {}),
          ...(assignsRoot ? { sessionTitle: input.title } : {}),
          ...(assignsRoot && input.stage ? { sessionStage: input.stage } : {}),
          ...identityPatch(input.identity, existingByRef),
        },
      })
      if (moved)
        await moveRuntimeProject(
          tx,
          tenantId,
          existingByRef.id,
          existingByRef.run.projectId,
          moved.projectId
        )
      if (moved && moved.issueId !== previousIssueId) {
        await moveSessionTasks(
          tx,
          existingByRef,
          { runId: previousRunId, issueId: previousIssueId },
          moved,
          timestamp
        )
        const movedChildIds = await moveInProcessSubagents(
          tx,
          tenantId,
          existingByRef.id,
          { runId: previousRunId, issueId: previousIssueId },
          moved,
          timestamp
        )
        // Claims follow the session: the old Issue is released here, and the
        // new one is claimed under the claim rules when the start completes.
        await releaseForExecutions(
          tx,
          tenantId,
          [existingByRef.id, ...movedChildIds],
          'moved',
          timestamp
        )
      }
      if (
        moved ||
        (assignsRoot &&
          input.stage &&
          input.stage !== existingByRef.sessionStage)
      ) {
        await recordStage(tx, {
          tenantId,
          projectId: moved?.projectId ?? existingByRef.run.projectId,
          issueId: moved?.issueId ?? existingByRef.run.issueId,
          runId: moved?.runId ?? existingByRef.runId,
          executionId: existingByRef.id,
          stage:
            input.stage ??
            (existingByRef.sessionStage as AgentSession['stage'] | null) ??
            'implementing',
          timestamp,
        })
      }
      const plan =
        input.tasks ??
        input.plan?.map((title) => ({
          title,
          status: 'pending' as const,
        }))
      let todosIgnored = false
      if (assignsRoot && plan) {
        const row = await repository.retrieve(tx, tenantId, existingByRef.id)
        if (row) {
          await replaceTasks(tx, row, plan, timestamp)
          todosIgnored = row.todoSource === 'tool'
        }
      }
      await attachSessionRuntime(
        tx,
        tenantId,
        existingByRef.id,
        input,
        timestamp
      )
      // Only an arrival: starting again on its own Run takes nothing over.
      if (moved && (reroot || moved.runId !== previousRunId))
        await takeOver(
          existingByRef.id,
          moved.runId,
          input.identity?.role ?? existingByRef.role
        )
      const session = await sessionById(
        tx,
        tenantId,
        organizationId,
        existingByRef.id
      )
      return {
        session: {
          ...withTakeoverWarning(session, takeover),
          ...(todosIgnored ? { todosIgnored } : {}),
        },
        url: sessionWebUrl(existingByRef.id),
        workerBrief: workerBrief(
          existingByRef.parentExecutionId ? existingByRef.id : '{sessionId}',
          existingByRef.parentExecutionId ?? session.id
        ),
      }
    }

    let parent: repository.SessionParentRow | null = null
    if (input.parent) {
      if ('sessionId' in input.parent) {
        parent = await lockedRow(
          tx,
          tenantId,
          input.parent.sessionId,
          'parent.sessionId',
          repository.retrieveParent,
          repository.retrieveParent
        )
        await checkRights(parent).confirm(tx, tenantId)
      } else {
        const openParent = await findOpenByNativeRef(
          tx,
          tenantId,
          input.parent.nativeRef
        )
        if (openParent) {
          parent = await lockedRow(
            tx,
            tenantId,
            openParent.id,
            'parent.nativeRef',
            repository.retrieveParent,
            repository.retrieveParent
          )
          await checkRights(parent).confirm(tx, tenantId)
        } else {
          if (!context)
            return fail('agent-sessions/project-required', {
              param: 'projectKey',
            })
          const refHarness = harnessCatalogKey(
            input.parent.nativeRef.slice(0, input.parent.nativeRef.indexOf(':'))
          )
          const createdParent = await createRootSessionFromContext(
            tx,
            tenantId,
            context,
            {
              title: 'Agent session',
              identity: { harness: refHarness, source: 'observed' },
              nativeRef: input.parent.nativeRef,
              role: 'orchestrator',
              timestamp,
              createdByUserId,
              proof,
            }
          )
          await takeOver(
            createdParent.executionId,
            createdParent.runId,
            'orchestrator'
          )
          parent = (await repository.retrieveParent(
            tx,
            tenantId,
            createdParent.executionId
          ))!
        }
      }
    }

    if (
      parent &&
      parent.delegationDepth + 1 > (parent.run.delegationMaxDepth ?? 2)
    )
      fail('agent-sessions/depth-exceeded', { param: 'parent' })

    const personUserId = await personOfNewSession({
      ...proof,
      hasParent: Boolean(parent),
      parentPersonUserId: parent?.personUserId ?? null,
    })
    // A Run this start opens is the launching person's.
    const runCreatorUserId = parent?.personUserId ?? createdByUserId
    let runId = parent?.runId
    let projectId = parent?.run.projectId
    let issueId = parent?.run.issueId
    // A child stays in the Run of its parent and carries the Issue it names.
    // Without one it shares its parent's, also when that is the parent's own.
    const namedIssueId = input.unplanned ? undefined : context?.issue?.id
    const assignedIssueId = parent
      ? (namedIssueId ?? (parent.briefId ? null : parent.assignedIssueId))
      : null
    // In another Project it joins the Run of its Issue, so that only readers of
    // that Project see it.
    const ownRun =
      parent && namedIssueId && context!.project.id !== parent.run.projectId
    if (!runId || ownRun) {
      if (!context) return fail('agent-sessions/project-required')
      const root = await resolveRootRun(
        tx,
        tenantId,
        context,
        input,
        timestamp,
        runCreatorUserId ?? personUserId
      )
      runId = root.runId
      projectId = root.projectId
      issueId = root.issueId
    } else if (namedIssueId) {
      await adoptGoalForExistingIssue(tx, tenantId, context!)
    }
    issueId = assignedIssueId ?? issueId
    if (parent) {
      if (runCreatorUserId && parent.run.createdByUserId === null)
        await setOpenRunCreatorIfMissing(
          tx,
          tenantId,
          parent.runId,
          runCreatorUserId
        )
      const { outlines } = await treeRepository.lineageOutlines(
        tx,
        tenantId,
        parent.id
      )
      const roots = outlineTree(outlines, Date.now())
      const foundParent = findSession(roots, parent.id)
      const root = foundParent ? findSession(roots, foundParent.rootId) : null
      if (root && root.identity.role === null)
        await tx.execution.update({
          where: { id: root.id },
          data: { role: 'orchestrator' },
        })
    }
    const id = generateId('execution')

    const execution = await createExecutionInTransaction(
      {
        id,
        tenantId,
        runId: runId!,
        personUserId,
        parentExecutionId: parent?.id ?? null,
        delegationDepth: parent ? parent.delegationDepth + 1 : 0,
        stepId: null,
        briefId: null,
        sourceRef: null,
        harnessSessionId: null,
        // Execution.role is non-nullable; an empty role maps to null in the API.
        // Store the canonical role so report summaries can parse it.
        role: input.identity?.role
          ? (normalizeExecutionRole(input.identity.role) ?? input.identity.role)
          : parent
            ? 'implementer'
            : '',
        harnessKey: null,
        harnessVersion: null,
        routeKey: null,
        modelKey: null,
        rawModelIdentifier: null,
        reasoningEffort: null,
        rawReasoningEffort: null,
        status: 'running',
        startedAt: timestamp,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      tx
    )
    if (!execution) return fail('agent-sessions/ended')
    await tx.execution.update({
      where: { id },
      data: {
        sessionTitle: input.title,
        sessionStage: input.stage ?? 'implementing',
        ...(assignedIssueId ? { assignedIssueId } : {}),
        lastServerActivityAt: timestamp,
        ...(input.tasks?.length || input.plan?.length
          ? { todoSource: 'hand' }
          : {}),
        ...(input.nativeRef ? { nativeRef: input.nativeRef } : {}),
        ...identityPatch(input.identity),
      },
    })
    await recordStage(tx, {
      tenantId,
      projectId: projectId!,
      issueId: issueId!,
      runId: runId!,
      executionId: id,
      stage: input.stage ?? 'implementing',
      timestamp,
    })
    // A fresh execution has no prior tasks: insert the plan in two batches
    // (the Run is already locked by the execution insert above).
    const plan = input.tasks?.length
      ? input.tasks
      : (input.plan ?? []).map((title) => ({
          title,
          status: 'pending' as const,
        }))
    if (plan.length) {
      const taskIds = plan.map(() => generateId('runTask'))
      const states = plan.map((entry) => {
        const status =
          entry.status === 'done'
            ? 'completed'
            : entry.status === 'in_progress'
              ? 'in-progress'
              : entry.status
        return {
          status,
          startedAt:
            status === 'in-progress' || status === 'completed'
              ? timestamp
              : null,
          completedAt: status === 'completed' ? timestamp : null,
        }
      })
      await tx.runTask.createMany({
        data: plan.map(({ title }, position) => ({
          id: taskIds[position],
          tenantId,
          projectId: projectId!,
          issueId: issueId!,
          planId: null,
          goalKey: null,
          parentTaskId: null,
          key: null,
          title,
          description: '',
          status: states[position]!.status,
          position,
          priority: 'none',
          origin: 'projects',
          sourceRef: null,
          createdByUserId: null,
          createdByExecutionId: id,
          assignedExecutionId: id,
          blockingReason: null,
          startedAt: states[position]!.startedAt,
          completedAt: states[position]!.completedAt,
          canceledAt: null,
          revision: 1,
          createdAt: timestamp,
          updatedAt: timestamp,
        })),
      })
      await tx.runTaskAttempt.createMany({
        data: taskIds.map((taskId, position) => ({
          id: generateId('runTaskAttempt'),
          tenantId,
          taskId,
          runId: runId!,
          executionId: id,
          status: states[position]!.status,
          startedAt: states[position]!.startedAt,
          completedAt: states[position]!.completedAt,
          failureReason: null,
          sourceRef: null,
          attemptNumber: 1,
          createdAt: timestamp,
          updatedAt: timestamp,
        })),
      })
    }
    await attachSessionRuntime(tx, tenantId, id, input, timestamp)
    if (!parent) await takeOver(id, runId!, input.identity?.role)
    const session = await sessionById(tx, tenantId, organizationId, id)
    return {
      session: withTakeoverWarning(session, takeover),
      url: sessionWebUrl(id),
      workerBrief: workerBrief(
        parent ? id : '{sessionId}',
        parent?.id ?? session.id
      ),
    }
  }
  return withRights(() =>
    execute(
      organizationId,
      async (tx, tenantId) => {
        const started = await startInTransaction(tx, tenantId)
        // A session that names an existing Issue claims it in the same transaction.
        if (input.issueKey && !input.unplanned && !started.session.unplanned)
          await claimIssue(tx, {
            organizationId,
            tenantId,
            projectId: started.session.projectId,
            issueId: started.session.issueId,
            runId: started.session.runId,
            executionId: started.session.id,
            parentExecutionId: started.session.parentId,
            harnessKey: input.identity?.harness ?? null,
            accountLabel: input.accountLabel ?? null,
            ownerUserId: actorUserId ?? null,
            ownerName: input.holderName ?? null,
            machineId: input.machineId ?? null,
            scopePaths: input.scope ?? [],
            repository: input.repository ?? null,
            branch: input.branch ?? null,
            join: input.join ?? false,
            timestamp: now(),
          })
        return started
      },
      tenant
    )
  )
}
/**
 * One session and its revision. The revision covers the rows the answer is
 * built from and what time alone changes in it (`state`, `progressStatus`).
 * With `isKnown`, the database first digests those rows without sending them,
 * and a known revision comes back with no session.
 */
export async function retrieve(
  organizationId: string,
  id: string,
  isKnown?: (revision: string) => boolean
): Promise<ServiceResult<{ session: AgentSession | null; revision: string }>> {
  return execute(organizationId, async (tx, tenantId) => {
    const chosen = await chooseSession(tx, tenantId, id)
    const numbers = briefAttemptNumbers(chosen.attempts)
    const revise = (digests: readonly string[]) =>
      revisionOf([
        chosen.shown.map((session) => [
          session.id,
          session.parentId,
          session.rootId,
          session.state,
          numbers.get(session.id),
        ]),
        digests,
      ])
    if (isKnown) {
      const { unread, digests } = digestedSections()
      await readShown(tx, tenantId, chosen, unread)
      const revision = revise(digests)
      if (isKnown(revision)) return { session: null, revision }
    }
    const { whole, digests } = digestedSections()
    const tree = await treesOf(tx, tenantId, organizationId, chosen, whole)
    return { session: findSession(tree, id)!, revision: revise(digests) }
  })
}

/**
 * The state of one session, for callers that poll it: the values the whole
 * session shows, read in one statement without its tree. The revision digests
 * the answer itself, so it changes exactly when the answer does.
 */
export async function status(
  organizationId: string,
  id: string
): Promise<ServiceResult<AgentSessionStatus>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error)
    return {
      data: null,
      error: withErrorField(tenant.error, 'organizationId'),
    }
  const row = await treeRepository.sessionStatus(tenant.data.id, id)
  if (!row)
    return {
      data: null,
      error: getError('agent-sessions/not-found', { param: 'sessionId' }),
    }
  const answer = mapSessionStatus(row, Date.now())
  return { data: { ...answer, revision: revisionOf(answer) }, error: null }
}

/**
 * Moves a live session (and its subtree's depth) under another live session
 * of the organization, or with `null` to the top level, where the session it
 * left is recorded as its launcher. Lineage only: Run membership stays as it
 * is (D09). Its open Issue claims and execution request follow it. A parent on
 * another project needs `canWrite` for that project.
 */
async function reparent(
  tx: Prisma.TransactionClient,
  tenantId: string,
  row: SessionRow,
  parentId: string | null,
  canWrite: (projectId: string) => boolean,
  rights: SessionAnswer
) {
  if (parentId === null) {
    await moveLineage(tx, tenantId, row, null, 0)
    return
  }
  const invalid = () =>
    fail('agent-sessions/invalid-parent', { param: 'parentId' })
  if (parentId === row.id) return invalid()
  const parent = await repository.retrieve(tx, tenantId, parentId)
  // Without access to its project a parent reads as one that does not exist.
  if (
    !parent ||
    (parent.run.projectId !== row.run.projectId &&
      !canWrite(parent.run.projectId))
  )
    return fail('agent-sessions/not-found', { param: 'parentId' })
  if (rights.error) return fail(rights.error.code, rights.error)
  await rights.confirm(tx, tenantId)
  if (parent.finishedAt || parent.sessionOutcome)
    return fail('agent-sessions/ended', { param: 'parentId' })
  // Walk the new parent's ancestors: reaching this session would be a cycle.
  const seen = new Set<string>()
  let cursor: string | null = parent.parentExecutionId
  while (cursor && !seen.has(cursor)) {
    if (cursor === row.id) return invalid()
    seen.add(cursor)
    cursor =
      (
        await tx.execution.findFirst({
          where: { tenantId, id: cursor },
          select: { parentExecutionId: true },
        })
      )?.parentExecutionId ?? null
  }
  const depth = parent.delegationDepth + 1
  if (depth > (parent.run.delegationMaxDepth ?? 2))
    fail('agent-sessions/depth-exceeded', { param: 'parentId' })
  await moveLineage(tx, tenantId, row, parent.id, depth)
}

export async function update(
  organizationId: string,
  id: string,
  requested: UpdateAgentSessionInput,
  options?: {
    actorUserId?: string | null
    createdByUserId?: string | null
    canWriteProject?: (projectId: string) => Promise<boolean>
    /** Whether the caller may put the session under this one. */
    askSession?: (sessionId: string, param: string) => Promise<SessionAnswer>
  },
  rights?: SessionRights
) {
  const input = withoutSecrets(requested)
  const createdByUserId =
    options?.createdByUserId === undefined
      ? options?.actorUserId
      : options.createdByUserId
  const hasPlacement =
    input.issueKey !== undefined ||
    input.projectId !== undefined ||
    input.projectKey !== undefined ||
    input.goalId !== undefined
  let targetContext: StartContext | null = null
  const taskIssues = new Map<string, Awaited<ReturnType<typeof resolveIssue>>>()
  const taskIssueRefs = [
    ...new Set(
      input.tasks?.flatMap((task) => (task.issueId ? [task.issueId] : [])) ?? []
    ),
  ]
  const newParentId = options?.canWriteProject ? input.parentId : null
  let parentProjectId: string | null = null
  if (hasPlacement || taskIssueRefs.length || newParentId) {
    const tenant = await resolveEnabledTenant(organizationId)
    if (tenant.error)
      return {
        data: null,
        error: withErrorField(tenant.error, 'organizationId'),
      }
    try {
      if (hasPlacement) {
        targetContext = await startContext(tenant.data.id, {
          title: input.title ?? 'Agent session',
          issueKey: input.issueKey,
          projectId: input.projectId,
          projectKey: input.projectKey,
          goalId: input.goalId,
        })
      }
      for (const ref of taskIssueRefs)
        taskIssues.set(ref, await resolveIssue(tenant.data.id, ref))
      if (newParentId)
        parentProjectId = await repository.projectOfSession(
          tenant.data.id,
          newParentId
        )
    } catch (error) {
      if (error instanceof SessionError)
        return { data: null, error: getError(error.code, error.options) }
      throw error
    }
  }
  // Authorization may reach Core. Resolve every candidate before acquiring the
  // session transaction; the locked row still determines which grant matters.
  const candidateProjects = new Set([
    ...(targetContext ? [targetContext.project.id] : []),
    ...(parentProjectId ? [parentProjectId] : []),
    ...[...taskIssues.values()].flatMap((issue) =>
      issue?.projectId ? [issue.projectId] : []
    ),
  ])
  const grants = new Map<string, { allowed: boolean; error?: unknown }>()
  if (options?.canWriteProject) {
    for (const projectId of candidateProjects) {
      try {
        grants.set(projectId, {
          allowed: await options.canWriteProject(projectId),
        })
      } catch (error) {
        grants.set(projectId, { allowed: false, error })
      }
    }
  }
  let parentRights: SessionAnswer = ALLOWED
  const askParent = async () => {
    if (newParentId && parentProjectId)
      parentRights =
        (await options?.askSession?.(newParentId, 'parentId')) ?? ALLOWED
  }
  await askParent()
  const canWrite = (projectId: string): boolean => {
    const grant = grants.get(projectId)
    if (grant && 'error' in grant) throw grant.error
    return grant?.allowed ?? false
  }
  return asOwner(
    organizationId,
    rights,
    async (tx, tenantId) => {
      const timestamp = now()
      // Most updates repeat what is recorded. Those need no lock on the Run: the
      // clocks they write hold whatever another update changes meanwhile.
      const answer = async (ignored: boolean) => ({
        ...(await sessionById(tx, tenantId, organizationId, id)),
        ...(input.tasks && ignored ? { todosIgnored: true } : {}),
      })
      if (!targetContext) {
        const current = await repository.retrieveUpdated(tx, tenantId, id)
        if (current && !current.finishedAt && !current.sessionOutcome) {
          checkIdentityOwner(current, input)
          if (
            changesNothing(current, input, timestamp) &&
            (await recordSessionHeard(
              tx,
              tenantId,
              id,
              input.activity,
              timestamp
            ))
          )
            return answer(current.todoSource === 'tool')
        }
      }
      const row = await lockedSession(tx, tenantId, id)
      await checkOwner(tx, tenantId, id, rights)
      checkIdentityOwner(row, input)

      let moved: { runId: string; projectId: string; issueId: string } | null =
        null
      let reboundFromTaskIssue = false
      if (targetContext) {
        const placementParam =
          input.issueKey !== undefined
            ? 'issueKey'
            : input.projectId !== undefined
              ? 'projectId'
              : input.projectKey !== undefined
                ? 'projectKey'
                : 'goalId'
        if (
          options?.canWriteProject &&
          targetContext.project.id !== row.run.projectId &&
          !canWrite(targetContext.project.id)
        ) {
          fail(
            input.issueKey
              ? 'agent-sessions/issue-not-found'
              : 'projects/project-not-found',
            { param: placementParam }
          )
        }
        const alreadyOnTargetIssue = Boolean(
          targetContext.issue &&
          targetContext.issue.id === (row.assignedIssueId ?? row.run.issueId)
        )
        if (alreadyOnTargetIssue) {
          await adoptGoalForExistingIssue(tx, tenantId, targetContext)
        } else {
          if (targetContext.issue?.creatorActorId === UNPLANNED_ACTOR_ID) {
            const description =
              'Target Issue must be a real Issue, not the standing no-Issue bucket.'
            fail('projects/invalid-request', {
              param: placementParam,
              message: `Invalid ${placementParam}: ${description}`,
              description,
            })
          }
          if (row.briefId) {
            const description =
              'A session delegated on a Brief cannot move to another Issue.'
            fail('projects/invalid-request', {
              param: placementParam,
              message: `Invalid ${placementParam}: ${description}`,
              description,
            })
          }
          if (input.parentId !== undefined || row.parentExecutionId) {
            const description = 'A child session cannot move to another Issue.'
            fail('projects/invalid-request', {
              param: placementParam,
              message: `Invalid ${placementParam}: ${description}`,
              description,
            })
          }
          if (!(await onStandingIssue(tx, tenantId, row))) {
            const description =
              'Only a session on the standing no-Issue bucket can move to another Issue.'
            fail('projects/invalid-request', {
              param: placementParam,
              message: `Invalid ${placementParam}: ${description}`,
              description,
            })
          }
          moved = await resolveRootRun(
            tx,
            tenantId,
            targetContext,
            {
              title: input.title ?? row.sessionTitle ?? 'Agent session',
              issueKey: input.issueKey,
              projectId: input.projectId,
              projectKey: input.projectKey,
              goalId: input.goalId,
            },
            timestamp,
            createdByUserId
          )
        }
      } else if (
        input.tasks?.length &&
        !row.parentExecutionId &&
        !row.briefId &&
        input.parentId === undefined &&
        (await onStandingIssue(tx, tenantId, row))
      ) {
        for (const task of input.tasks) {
          if (!task.issueId) continue
          const taskIssue = taskIssues.get(task.issueId)
          if (
            !taskIssue ||
            !taskIssue.projectId ||
            taskIssue.deletedAt ||
            taskIssue.archivedAt ||
            taskIssue.creatorActorId === UNPLANNED_ACTOR_ID
          )
            continue
          if (
            taskIssue.projectId !== row.run.projectId &&
            (!options?.canWriteProject || !canWrite(taskIssue.projectId))
          )
            continue
          moved = await resolveRootRun(
            tx,
            tenantId,
            {
              project: { id: taskIssue.projectId },
              issue: taskIssue,
              state: null,
              type: null,
            },
            {
              title: input.title ?? row.sessionTitle ?? 'Agent session',
            },
            timestamp,
            createdByUserId
          )
          reboundFromTaskIssue = true
          break
        }
      }
      if (
        input.parentId !== undefined &&
        input.parentId !== row.parentExecutionId
      )
        await reparent(
          tx,
          tenantId,
          row,
          input.parentId,
          canWrite,
          parentRights
        )
      const stageChanged =
        input.stage && input.stage !== (row.sessionStage ?? 'implementing')
      const previousRunId = row.runId
      const previousIssueId = row.run.issueId
      await tx.execution.update({
        where: { id },
        data: {
          ...(moved ? { runId: moved.runId, assignedIssueId: null } : {}),
          ...reportedColumns(row, input, timestamp),
          lastServerActivityAt: timestamp,
          lastSessionUpdateAt: timestamp,
          updatedAt: timestamp,
        },
      })
      if (moved) {
        await moveRuntimeProject(
          tx,
          tenantId,
          id,
          row.run.projectId,
          moved.projectId
        )
        await moveSessionTasks(
          tx,
          row,
          { runId: previousRunId, issueId: previousIssueId },
          moved,
          timestamp
        )
        const movedChildIds = await moveInProcessSubagents(
          tx,
          tenantId,
          id,
          { runId: previousRunId, issueId: previousIssueId },
          moved,
          timestamp
        )
        if (moved.issueId !== previousIssueId) {
          await releaseForExecutions(
            tx,
            tenantId,
            [id, ...movedChildIds],
            'moved',
            timestamp,
            moved.issueId
          )
          // A claim the session already holds on the target (a defect it just
          // claimed or created) stays, with its scope, on the target's Run.
          if (typeof tx.issueClaim?.updateMany === 'function')
            await tx.issueClaim.updateMany({
              where: {
                tenantId,
                executionId: { in: [id, ...movedChildIds] },
                issueId: moved.issueId,
                releasedAt: null,
              },
              data: { runId: moved.runId, updatedAt: timestamp },
            })
        }
        if (input.issueKey || reboundFromTaskIssue) {
          await claimIssue(tx, {
            organizationId,
            tenantId,
            projectId: moved.projectId,
            issueId: moved.issueId,
            runId: moved.runId,
            executionId: id,
            parentExecutionId: null,
            harnessKey: input.identity?.harness ?? row.harnessKey ?? null,
            accountLabel: null,
            ownerUserId: options?.actorUserId ?? null,
            ownerName: null,
            machineId: row.runtimeBinding?.machineId ?? null,
            scopePaths: [],
            repository: null,
            branch: null,
            join: reboundFromTaskIssue
              ? (input.join ?? true)
              : (input.join ?? false),
            timestamp,
          })
        }
      }
      if (moved || (input.stage && stageChanged))
        await recordStage(tx, {
          tenantId,
          projectId: moved?.projectId ?? row.run.projectId,
          issueId: moved?.issueId ?? row.assignedIssueId ?? row.run.issueId,
          runId: moved?.runId ?? row.runId,
          executionId: id,
          stage:
            input.stage ??
            (row.sessionStage as AgentSession['stage'] | null) ??
            'implementing',
          timestamp,
        })
      if (input.tasks) {
        const taskRow = moved
          ? {
              ...row,
              runId: moved.runId,
              assignedIssueId: null,
              run: {
                ...row.run,
                id: moved.runId,
                projectId: moved.projectId,
                issueId: moved.issueId,
              },
              role: input.identity?.role ?? row.role,
            }
          : { ...row, role: input.identity?.role ?? row.role }
        await replaceTasks(tx, taskRow, input.tasks, timestamp, taskIssues)
      }
      const arrived =
        moved &&
        moved.runId !== previousRunId &&
        !row.parentExecutionId &&
        !input.parentId &&
        normalizeExecutionRole(input.identity?.role ?? row.role) ===
          'orchestrator'
      const takeover = arrived
        ? await takeOverIdleSessions(tx, tenantId, {
            successorId: id,
            runId: moved!.runId,
            actorUserId: options?.actorUserId,
            timestamp,
          })
        : NO_TAKEOVER
      return withTakeoverWarning(
        await answer(row.todoSource === 'tool'),
        takeover
      )
    },
    askParent
  )
}
/**
 * Gives a session without a person the one this call proves, after its start or
 * update was accepted. A stored person is never changed, and a session that a
 * claim, its orchestrator or its private machine gives to somebody else is not
 * handed over.
 */
export async function keepPerson(
  organizationId: string,
  sessionId: string,
  /** Asked only for a session without a person, because it can reach Core. */
  prove: () => Promise<PersonProof>
): Promise<void> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return
  // One row first: most sessions have their person, and updates are frequent.
  const [stored] = await repository.listOwnershipFacts(tenant.data.id, [
    sessionId,
  ])
  if (!stored || stored.personUserId) return
  const line = await repository.sessionLine(tenant.data.id, sessionId)
  const session = line[0]
  if (!session) return
  const launcherId =
    session.parentExecutionId ?? session.launchedByExecutionId ?? null
  const [launcher] = launcherId
    ? await repository.listOwnershipFacts(tenant.data.id, [launcherId])
    : []
  const personUserId = await personOfNewSession({
    ...(await prove()),
    hasParent: Boolean(launcherId),
    parentPersonUserId: launcher?.personUserId ?? null,
  })
  const owner = ownerOfLine(line)
  if (!personUserId || (owner && owner !== personUserId)) return
  await execute(
    organizationId,
    (tx, tenantId) =>
      tx.execution.updateMany({
        where: { tenantId, id: sessionId, personUserId: null },
        data: { personUserId, updatedAt: now() },
      }),
    tenant
  )
}

/**
 * A top-level session still on the standing no-Issue bucket moves to the real
 * Issue it just claimed or created. Any other session is left as it is.
 */
export async function moveBucketSessionToIssue(
  organizationId: string,
  sessionId: string,
  issueKey: string,
  actorUserId?: string | null,
  createdByUserId = actorUserId
): Promise<boolean> {
  const candidate = await execute(organizationId, async (tx, tenantId) => {
    const row = await lockedSession(tx, tenantId, sessionId)
    return (
      !row.parentExecutionId &&
      !row.briefId &&
      !row.finishedAt &&
      (await onStandingIssue(tx, tenantId, row))
    )
  })
  if (candidate.error !== null || !candidate.data) return false
  const result = await update(
    organizationId,
    sessionId,
    { issueKey, join: true },
    { actorUserId, createdByUserId }
  )
  return result.error === null
}

export async function end(
  organizationId: string,
  id: string,
  input: EndAgentSessionInput & { onlyUnowned?: true },
  rights?: SessionRights
) {
  let ownerTenantId = ''
  let closedRunExecutions: string[] = []
  let skippedTodos = 0
  const result = await asOwner(organizationId, rights, async (tx, tenantId) => {
    ownerTenantId = tenantId
    const row = await lockedSession(tx, tenantId, id)
    await checkOwner(tx, tenantId, id, rights)
    const timestamp = now()
    if (input.onlyUnowned) {
      if (input.outcome !== 'canceled')
        fail('projects/invalid-request', { param: 'outcome' })
      const cutoff = timestamp - ORPHAN_SILENCE_SECONDS
      const owner = await tx.executionRuntimeBinding.findFirst({
        where: {
          tenantId,
          executionId: id,
          AND: [
            {
              OR: [
                { provider: { not: 'local' } },
                { authority: 'projects' },
                { pid: { not: null } },
              ],
            },
          ],
          ...liveRuntimeBinding(cutoff),
        },
        select: { executionId: true },
      })
      if (
        owner ||
        (await liveObservedExecutionIds(tx, tenantId, cutoff)).has(id)
      )
        fail('agent-sessions/runtime-owned', { param: 'sessionId' })
    }
    if (input.outcome === 'completed' && row.role === 'orchestrator') {
      const unfinished = unfinishedChildren(
        await sessionById(tx, tenantId, organizationId, id)
      )
      const acknowledgements = input.acknowledgements ?? []
      if (
        unfinished.some(
          (child) =>
            !acknowledgements.some(
              (ack) => ack.childId === child.id && ack.reason.trim()
            )
        )
      )
        fail('agent-sessions/unfinished-children', {
          param: 'acknowledgements',
          details: {
            children: unfinished.map((child) => ({
              id: child.id,
              issueId: child.issueId,
              outcome: child.outcome,
              report: child.report ?? null,
            })),
          },
        })
    }
    let outcome = input.outcome
    let summary = redactSecretShapes(input.summary)
    if (row.parentExecutionId && outcome === 'completed') {
      const reports = await repository.reports(tx, tenantId, [id])
      const report = reports.find((item) => item.kind !== 'recovery')
      if (!report) summary = `No report was filed. ${summary}`
      if (report?.status === 'final' && report.result === 'failed')
        outcome = 'failed'
      else if (report?.status === 'partial' || report?.result === 'partial')
        outcome = 'handed_off'
    }
    const status = outcome === 'handed_off' ? 'completed' : outcome
    await tx.execution.update({
      where: { id },
      data: {
        status,
        finishedAt: timestamp,
        sessionOutcome: outcome,
        reportSummary: summary,
        ...(input.endReason
          ? {
              terminationReason: formatEndReason(
                input.endReason,
                input.endDetail
              ),
            }
          : {}),
        ...(input.changedPaths !== undefined ||
        input.acknowledgements !== undefined
          ? {
              runtimeConfiguration: {
                ...(row.runtimeConfiguration &&
                typeof row.runtimeConfiguration === 'object' &&
                !Array.isArray(row.runtimeConfiguration)
                  ? row.runtimeConfiguration
                  : {}),
                ...(input.changedPaths !== undefined
                  ? { changedPaths: [...new Set(input.changedPaths)] }
                  : {}),
                ...(input.acknowledgements !== undefined
                  ? {
                      acknowledgements: redactSecretsIn(input.acknowledgements),
                    }
                  : {}),
              },
            }
          : {}),
        updatedAt: timestamp,
      },
    })
    await expirePendingAccessRequests(tx, tenantId, [id], timestamp)
    // The claim ends with the session; the Issue status follows the report.
    await releaseForExecutions(tx, tenantId, [id], 'ended', timestamp)
    skippedTodos = await skipOpenTodos(tx, tenantId, [id], timestamp)
    if (!row.parentExecutionId && !input.onlyUnowned) {
      const handingOff = outcome === 'handed_off'
      const standing = !handingOff && (await onStandingIssue(tx, tenantId, row))
      const otherLiveRoot =
        !handingOff &&
        !standing &&
        typeof tx.execution?.findFirst === 'function'
          ? await tx.execution.findFirst({
              where: {
                tenantId,
                runId: row.runId,
                id: { not: id },
                parentExecutionId: null,
                finishedAt: null,
                sessionOutcome: null,
                status: { in: ['queued', 'running'] },
              },
              select: { id: true },
            })
          : null
      // PROJ-266: open Briefs keep the Run, or nobody could launch them.
      const openBrief =
        !handingOff &&
        !standing &&
        !otherLiveRoot &&
        typeof tx.brief?.findFirst === 'function'
          ? await tx.brief.findFirst({
              where: {
                tenantId,
                runId: row.runId,
                status: { in: OPEN_COMPLETION_BRIEF_STATUSES },
              },
              select: { id: true },
            })
          : null
      if (handingOff || standing || otherLiveRoot || openBrief) {
        // A handoff ends this execution, not the Run that owns the plan. The
        // next orchestrator can join that existing Run without losing lineage.
        const endedChildren = await repository.endSessionDescendants(
          tx,
          tenantId,
          timestamp,
          id
        )
        await releaseForExecutions(
          tx,
          tenantId,
          endedChildren,
          'ended',
          timestamp
        )
        closedRunExecutions = endedChildren
      } else {
        await tx.run.update({
          where: { id: row.runId },
          data: {
            status: 'completed',
            completedAt: timestamp,
            updatedAt: timestamp,
          },
        })
        closedRunExecutions = await repository.endClosedRunExecutions(
          tx,
          tenantId,
          timestamp,
          row.runId
        )
        await releaseForExecutions(
          tx,
          tenantId,
          closedRunExecutions,
          'ended',
          timestamp
        )
      }
    }
    return sessionById(tx, tenantId, organizationId, id)
  })
  if (result.error === null) {
    await checkpointEnded(ownerTenantId, [id, ...closedRunExecutions])
    const warnings: NonNullable<AgentSession['warnings']> = []
    let releaseNotices: AgentSession['releaseNotices']
    if (skippedTodos > 0)
      warnings.push({
        code: 'TODOS_SKIPPED',
        message: `${skippedTodos} open to-do${skippedTodos === 1 ? ' was' : 's were'} skipped.`,
        required: false,
      })
    const changedPaths = result.data.changedPaths ?? input.changedPaths ?? []
    if (changedPaths.length > 0 && ownerTenantId) {
      const { notices, required } = await missingChangesetNotices({
        organizationId,
        tenantId: ownerTenantId,
        projectId: result.data.projectId,
        executionId: id,
        changedPaths,
      })
      if (notices.length > 0) releaseNotices = notices
      if (required)
        warnings.push(
          ...notices.map((notice) => ({
            code: 'RELEASE_CHANGESET_MISSING',
            message: notice.message,
            required: true,
            unit: notice.unit,
            fileCount: notice.fileCount,
          }))
        )
    }
    if (warnings.length > 0 || releaseNotices)
      return {
        error: null,
        data: {
          ...result.data,
          ...(releaseNotices ? { releaseNotices } : {}),
          ...(warnings.length > 0 ? { warnings } : {}),
        },
      }
  }
  return result
}
/**
 * Drops sessions on Projects outside `readableIds`, at every depth of the tree.
 * The readable sessions under a dropped one take its place and keep its id as
 * their parent, so their reader sees that a parent exists and nothing else.
 */
export function sessionsInScope(
  sessions: AgentSession[],
  readableIds: ReadonlySet<string>
): AgentSession[] {
  return sessions.flatMap((session) => {
    const children = sessionsInScope(session.children ?? [], readableIds)
    if (session.projectId && !readableIds.has(session.projectId))
      return children
    return [session.children?.length ? { ...session, children } : session]
  })
}

/**
 * An idle session (no recent activity, whatever its process says) leaves the
 * active list after this long unless one of its workers is still open. A
 * shared host process can keep a heartbeat fresh long after its work ended.
 */
/** Ended sessions stay in the live tree this long, so a parent outlives its last child. */
export const ENDED_SESSION_WINDOW_SECONDS = 24n * 60n * 60n
export const IDLE_DROP_MS = 60 * 60_000
export function idleExpired(session: AgentSession, at = Date.now()): boolean {
  const last = Date.parse(session.lastActivityAt ?? session.startedAt)
  if (!Number.isFinite(last) || at - last < IDLE_DROP_MS) return false
  const open = (nodes: AgentSession[] | undefined): boolean =>
    (nodes ?? []).some(
      (node) =>
        (node.state !== 'ended' && !idleExpired(node, at)) ||
        open(node.children)
    )
  return !open(session.children)
}

async function reconcileSessions(
  tx: Prisma.TransactionClient,
  tenantId: string,
  timestamp: bigint
) {
  const observed = await liveObservedExecutionIds(
    tx,
    tenantId,
    timestamp - ORPHAN_SILENCE_SECONDS
  )
  const orphaned = await repository.reconcileOrphans(
    tx,
    tenantId,
    timestamp,
    observed
  )
  const reconciled = await repository.reconcile(
    tx,
    tenantId,
    timestamp,
    observed
  )
  await releaseLapsed(tx, tenantId, timestamp)
  return [...orphaned, ...reconciled]
}

/** Reconciliation runs at most once per tenant per interval, per isolate. */
const RECONCILE_INTERVAL_MS = 30_000
const lastReconcileAt = new Map<string, number>()

/** Test hook: forgets the per-isolate reconcile throttle. */
export function resetReconcileThrottle() {
  lastReconcileAt.clear()
}

/**
 * Ends orphaned and stale sessions for a tenant, in its own short transaction
 * and never from a read. Skips when this isolate ran it within the interval
 * or another run holds the tenant's advisory lock. Failures are logged and
 * swallowed: the next cron run retries.
 */
const log = getLogger('agent-sessions')

export async function reconcileTenantIfDue(tenantId: string) {
  const at = Date.now()
  const last = lastReconcileAt.get(tenantId)
  if (last !== undefined && at - last < RECONCILE_INTERVAL_MS) return []
  lastReconcileAt.set(tenantId, at)
  try {
    const expiredCommands = await reconcileExpiredDelegateCommands(
      tenantId,
      now()
    )
    const endedIds = await repository.transaction(async (tx) => {
      const [{ locked }] = await tx.$queryRaw<
        { locked: boolean }[]
      >`SELECT pg_try_advisory_xact_lock(hashtextextended(${`agent-session-reconcile:${tenantId}`}, 0)) AS locked`
      if (!locked) return []
      return reconcileSessions(tx, tenantId, now())
    })
    const allEnded = [...expiredCommands, ...endedIds]
    await checkpointEnded(tenantId, allEnded)
    return allEnded
  } catch (error) {
    lastReconcileAt.delete(tenantId)
    // Name and message only: a stack or the error object could carry query data.
    log.error(
      {
        tenantId,
        error_name: error instanceof Error ? error.name : typeof error,
        error_message: error instanceof Error ? error.message : String(error),
      },
      'agent-session-reconcile-failed'
    )
    return []
  }
}

/** Most tenants one cron run reconciles, so its query stays bounded. */
const OPEN_TENANT_LIMIT = 500

/**
 * Reconciles every tenant with an open execution, one at a time (the
 * one-minute cron). A tenant's failure is logged by reconcileTenantIfDue and
 * never stops the others; a failure to list the tenants fails the run.
 */
export async function reconcileOpenTenants(): Promise<void> {
  const tenantIds = await repository.listOpenTenantIds(OPEN_TENANT_LIMIT)
  if (tenantIds.length === OPEN_TENANT_LIMIT)
    log.warn(
      { limit: OPEN_TENANT_LIMIT },
      'agent-session-reconcile-tenant-limit-reached'
    )
  for (const tenantId of tenantIds) await reconcileTenantIfDue(tenantId)
}

/**
 * A session list leaves Run steps out: they belong to the single session and
 * the Run, and on a list of many sessions they made the answer large.
 */
export function withoutRunSteps(sessions: AgentSession[]): AgentSession[] {
  return sessions.map(({ runSteps: _runSteps, children, ...session }) => ({
    ...session,
    ...(children ? { children: withoutRunSteps(children) } : {}),
  }))
}

/**
 * Lists the agent session tree. `readableProjectIds`, when set, limits it to
 * the caller's readable Projects before the limit is applied.
 */
export async function list(
  organizationId: string,
  query: ListAgentSessionsQuery = {},
  readableProjectIds?: ReadonlySet<string>
) {
  const result = await execute(organizationId, async (tx, tenantId) => {
    const at = Date.now()
    const isLiveList = query.state !== 'all' && query.state !== 'ended'
    const candidates = await treeRepository.listOutlines(tx, tenantId, {
      endedSince: isLiveList ? now() - ENDED_SESSION_WINDOW_SECONDS : undefined,
      projectIds: readableProjectIds ? [...readableProjectIds] : undefined,
    })
    // The live view shows a cloud agent's work as a handoff, never as a
    // session 876 can observe.
    const outlines = isLiveList
      ? candidates.filter(({ row }) => !isHandoffSession(row))
      : candidates
    const matches = (session: AgentSession): boolean =>
      (!query.projectId || session.projectId === query.projectId) &&
      (!query.harness || session.identity.harness.value === query.harness) &&
      (query.state === 'all' ||
        (query.state === 'ended'
          ? session.state === 'ended'
          : isActiveAgentSession(session, at) ||
            (session.children ?? []).some((child) => matchesLiveTree(child))))
    const matchesLiveTree = (session: AgentSession): boolean =>
      isActiveAgentSession(session, at) ||
      (session.children ?? []).some(matchesLiveTree)
    const limit = Math.min(query.limit ?? 50, 200)
    // Runs on the outlines to choose the sessions, then on their full trees.
    const select = (tree: AgentSession[]): AgentSession[] => {
      const scopedRoots = (
        readableProjectIds ? sessionsInScope(tree, readableProjectIds) : tree
      ).filter((root) => !query.rootId || root.id === query.rootId)
      const sessions = query.parentId
        ? flatten(scopedRoots).filter(
            (session) => session.parentId === query.parentId && matches(session)
          )
        : scopedRoots.filter(matches)
      return sessions.slice(0, limit)
    }
    const outlined = outlineTree(outlines, at)
    const chosen = new Set(select(outlined).map((session) => session.rootId))
    const roots = outlined.filter((root) => chosen.has(root.id))
    const placed = flatten(roots)
    const inTree = new Set(placed.map((session) => session.id))
    // A parent's workers are asked for alone: its other relatives only place it.
    const parent = query.parentId
      ? placed.find((session) => session.id === query.parentId)
      : undefined
    const shownIds = new Set(
      (parent ? flatten(parent.children ?? []) : placed).map(({ id }) => id)
    )
    const trees = await treesOf(tx, tenantId, organizationId, {
      outlines: outlines.filter(({ row }) => inTree.has(row.id)),
      shownIds,
      contextIds: parent ? [parent.id] : [],
      attempts: outlines.map(({ row }) => row),
      at,
    })
    return { sessions: withoutRunSteps(select(trees)) }
  })
  void pruneUsageHistoryIfDue(now())
  return result
}
