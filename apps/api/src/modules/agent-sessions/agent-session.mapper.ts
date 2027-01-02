import {
  AGENT_TYPE_KEYS,
  AGENT_TYPES,
  type AgentTypeKey,
} from '@876/projects/agent-types'
import {
  AGENT_SESSION_IDLE_MS,
  agentSessionState,
  isFailedLaunch,
  type AgentActivityKind,
  type AgentActivitySource,
  runStepSchema,
  type AgentSession,
  type AgentSessionRuntime,
  type AgentSessionStage,
  type AgentSessionStatus,
  type AgentSessionOutcome,
  type AgentIdentitySource,
  type AgentSessionTaskStatus,
  type AgentSessionReport,
  type RuntimeAuthority,
  type RuntimeStatus,
  workNameCandidates,
} from '@876/projects/contracts'
import {
  parseEndReason,
  type StoredEndReason,
} from '@876/projects/agent-end-reason'
import { parseNativeRef } from '@876/projects/agent-lineage'
import {
  observerHealthSchema,
  type ObserverHealth,
} from '@876/projects/runtime/display-state'
import {
  isWorkEvidenceKind,
  type RuntimeEventKind,
} from '@876/projects/runtime/envelope'
import { END_CLASSES, type EndClass } from '@876/projects/runtime/tap'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { serializeRunStep } from '../delivery/index.js'
import { serializeTaskWorkers } from '../run-tasks/index.js'
import { sortBriefAttempts } from '../delivery/brief-attempts.js'
import {
  endedWithRun,
  UNPLANNED_ACTOR_ID,
} from '../delivery/delivery.lifecycle.js'
export { UNPLANNED_ACTOR_ID }

export const sessionInclude = {
  run: {
    include: {
      issue: { include: { goal: { select: { name: true } } } },
      steps: { orderBy: { position: 'asc' as const } },
    },
  },
  assignedIssue: { include: { goal: { select: { name: true } } } },
  task: { select: { id: true, title: true } },
  brief: { select: { id: true, key: true, title: true, stepId: true } },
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
      pidStartTime: true,
      runtimeStatus: true,
      heartbeatAt: true,
      runtimeUpdatedAt: true,
      attemptNumber: true,
      previousRuntimeBindingId: true,
      restartReason: true,
      metadata: true,
    },
  },
  assignedTasks: { orderBy: { position: 'asc' as const } },
} satisfies Prisma.ExecutionInclude
export type SessionRow = Prisma.ExecutionGetPayload<{
  include: typeof sessionInclude
}>
const iso = (value: bigint | number | null | undefined) =>
  value == null ? null : new Date(Number(value) * 1000).toISOString()

export interface RuntimeProjectionInput {
  observerHealth: string | null
  nativeSessionState: string | null
  currentActivity: string | null
  currentActivityAt: bigint | null
  lastRuntimeEventAt: bigint | null
  lastMcpActivityAt?: bigint | null
  quotaStateJson: unknown
  openTurnStartedAt: bigint | null
  approvalRequestedAt: bigint | null
  approvalDecidedAt: bigint | null
  quotaExhaustedAt: bigint | null
}

export interface RuntimeModelCallInput {
  tokensIn: number | null
  tokensOut: number | null
  tokensCached: number | null
}

export interface RuntimeItemInput {
  id: string
  kind: string
  title: string
  status: string
  startedAt: bigint
  endedAt: bigint | null
  safeAttributesJson: unknown
  modelCall?: RuntimeModelCallInput | null
}

export interface RuntimeEventInput {
  id?: string
  kind: string
  occurredAt: bigint
  receivedAt?: bigint | null
  source: string
  safeAttributesJson: unknown
}

export interface RuntimeInputs {
  projection: RuntimeProjectionInput | null
  items: readonly RuntimeItemInput[]
  events: readonly RuntimeEventInput[]
}

const EMPTY_RUNTIME_INPUTS: RuntimeInputs = {
  projection: null,
  items: [],
  events: [],
}

const TAP_SOURCES = new Set<AgentSessionRuntime['source']>([
  'stream',
  'transcript',
  'hook',
  'process',
  'rex',
])

const EVENT_SOURCE_MAP: Record<string, AgentSessionRuntime['source']> = {
  hook: 'hook',
  process: 'process',
  'native-log': 'transcript',
  otlp: 'stream',
  plugin: 'stream',
  rex: 'rex',
}

export const TOOL_ITEM_KINDS = new Set([
  'tool_call',
  'command',
  'mcp_call',
  'edit',
])
const MAX_RECENT_FILES = 10

const END_REASON_TO_END_CLASS: Partial<Record<StoredEndReason, EndClass>> = {
  completed: 'ok',
  'usage-limit': 'quota',
  auth: 'auth',
  'permission-denied': 'auth',
  oom: 'oom',
  canceled: 'killed',
  crashed: 'crash',
  'startup-timeout': 'crash',
  'command-not-accepted': 'crash',
  'startup-failed': 'crash',
  'timed-out': 'crash',
  'max-runtime': 'crash',
  lost: 'crash',
  'exited-without-report': 'crash',
  'no-work': 'crash',
}

function asAttributesRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function readStringAttr(json: unknown, ...keys: string[]): string | null {
  const attrs = asAttributesRecord(json)
  if (!attrs) return null
  for (const key of keys) {
    const raw = attrs[key]
    if (typeof raw === 'string' && raw.length > 0) return raw
  }
  return null
}

function readNumberAttr(json: unknown, ...keys: string[]): number | null {
  const attrs = asAttributesRecord(json)
  if (!attrs) return null
  for (const key of keys) {
    const raw = attrs[key]
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw
  }
  return null
}

function readFilePathsAttr(json: unknown): string[] {
  const attrs = asAttributesRecord(json)
  if (!attrs) return []
  const raw = attrs.filePaths ?? attrs.file_paths
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (entry): entry is string => typeof entry === 'string' && entry.length > 0
  )
}

function isT3Binding(row: SessionRow): boolean {
  const provider = row.runtimeBinding?.provider
  return provider === 't3' || provider === 't3-code'
}

function resolveRuntimeSource(
  row: SessionRow,
  sortedEvents: readonly RuntimeEventInput[]
): AgentSessionRuntime['source'] {
  const newest = sortedEvents[0]
  if (newest) {
    const provenance = readStringAttr(newest.safeAttributesJson, 'provenance')
    if (
      provenance &&
      TAP_SOURCES.has(provenance as AgentSessionRuntime['source'])
    )
      return provenance as AgentSessionRuntime['source']
    const mapped = EVENT_SOURCE_MAP[newest.source]
    if (mapped) return mapped
  }
  if (isT3Binding(row)) return 't3'
  return row.runtimeBinding?.provider === 'rex' ? 'rex' : 'none'
}

function resolveObserverHealth(
  projection: RuntimeProjectionInput | null
): ObserverHealth | null {
  const raw = projection?.observerHealth
  if (!raw) return null
  const parsed = observerHealthSchema.safeParse(raw)
  return parsed.success ? parsed.data : null
}

export function resolveCurrentTool(
  sortedItems: readonly RuntimeItemInput[]
): AgentSessionRuntime['currentTool'] {
  const open = sortedItems.find(
    (item) =>
      TOOL_ITEM_KINDS.has(item.kind) &&
      item.endedAt == null &&
      item.status !== 'completed' &&
      item.status !== 'failed'
  )
  if (!open) return null
  const startedAt = iso(open.startedAt)
  if (!startedAt) return null
  return {
    name:
      readStringAttr(open.safeAttributesJson, 'toolName', 'tool_name') ??
      open.title,
    category: readStringAttr(
      open.safeAttributesJson,
      'commandCategory',
      'command_category'
    ),
    startedAt,
  }
}

function resolveFilesTouched(
  items: readonly RuntimeItemInput[],
  events: readonly RuntimeEventInput[],
  observed: boolean
): AgentSessionRuntime['filesTouched'] {
  if (!observed) return { count: null, recent: [] }
  const batches: { at: number; paths: string[] }[] = []
  for (const item of items) {
    const paths = readFilePathsAttr(item.safeAttributesJson)
    if (paths.length > 0)
      batches.push({ at: Number(item.endedAt ?? item.startedAt), paths })
  }
  for (const event of events) {
    const paths = readFilePathsAttr(event.safeAttributesJson)
    if (paths.length > 0) batches.push({ at: Number(event.occurredAt), paths })
  }
  batches.sort((a, b) => b.at - a.at)
  const distinct = new Set<string>()
  const recent: string[] = []
  for (const batch of batches) {
    for (const path of batch.paths) {
      if (distinct.has(path)) continue
      distinct.add(path)
      if (recent.length < MAX_RECENT_FILES) recent.push(path)
    }
  }
  return { count: distinct.size, recent }
}

function resolveTokens(
  items: readonly RuntimeItemInput[],
  events: readonly RuntimeEventInput[]
): AgentSessionRuntime['tokens'] {
  let totalIn = 0
  let totalOut = 0
  let totalCached = 0
  let hasUsage = false
  const hasModelCalls = items.some((item) => item.modelCall != null)
  if (hasModelCalls) {
    for (const item of items) {
      const call = item.modelCall
      if (!call) continue
      if (
        call.tokensIn == null &&
        call.tokensOut == null &&
        call.tokensCached == null
      )
        continue
      hasUsage = true
      totalIn += call.tokensIn ?? 0
      totalOut += call.tokensOut ?? 0
      totalCached += call.tokensCached ?? 0
    }
    return hasUsage ? { in: totalIn, out: totalOut, cached: totalCached } : null
  }
  for (const event of events) {
    if (event.kind !== 'model.completed' && event.kind !== 'model.failed')
      continue
    const tokensIn = readNumberAttr(
      event.safeAttributesJson,
      'tokensIn',
      'inputTokens'
    )
    const tokensOut = readNumberAttr(
      event.safeAttributesJson,
      'tokensOut',
      'outputTokens'
    )
    const tokensCached = readNumberAttr(
      event.safeAttributesJson,
      'tokensCached',
      'cachedTokens',
      'cacheReadTokens'
    )
    if (tokensIn == null && tokensOut == null && tokensCached == null) continue
    hasUsage = true
    totalIn += tokensIn ?? 0
    totalOut += tokensOut ?? 0
    totalCached += tokensCached ?? 0
  }
  return hasUsage ? { in: totalIn, out: totalOut, cached: totalCached } : null
}

function resolveRuntimeLastActivityAt(
  row: SessionRow,
  projection: RuntimeProjectionInput | null
): string | null {
  const candidates = [
    projection?.lastRuntimeEventAt ?? null,
    projection?.lastMcpActivityAt ?? null,
    row.lastServerActivityAt ?? null,
    row.runtimeBinding?.heartbeatAt ??
      row.runtimeBinding?.runtimeUpdatedAt ??
      null,
  ].filter((value): value is bigint => value != null)
  if (candidates.length === 0) return null
  const latest = candidates.reduce((max, value) => (value > max ? value : max))
  return iso(latest)
}

function isHostBusyActivity(text: string | null | undefined): boolean {
  if (!text) return false
  const lower = text.trim().toLowerCase()
  return (
    lower.startsWith('host busy:') || lower.startsWith('waiting for capacity')
  )
}

function waitSince(
  row: SessionRow,
  ...preferred: (bigint | null | undefined)[]
): string {
  for (const candidate of preferred) {
    const formatted = iso(candidate)
    if (formatted) return formatted
  }
  return (
    iso(
      row.sessionActivityAt ??
        row.lastServerActivityAt ??
        row.startedAt ??
        row.createdAt
    ) ?? iso(row.createdAt)!
  )
}

/** The usage limit a session waits on: hit, with no work seen since. */
function resolveQuotaWait(input: {
  quotaExhaustedAt: bigint | null
  quotaStateJson: unknown
  workedSinceQuota: boolean
}): AgentSessionStatus['quotaWait'] {
  if (input.quotaExhaustedAt === null || input.workedSinceQuota) return null
  return {
    since: iso(input.quotaExhaustedAt)!,
    detail: readStringAttr(input.quotaStateJson, 'detail', 'reason'),
  }
}

function resolveWaiting(
  row: SessionRow,
  state: AgentSession['state'],
  executions: readonly SessionRow[],
  projection: RuntimeProjectionInput | null,
  sortedItems: readonly RuntimeItemInput[],
  sortedEvents: readonly RuntimeEventInput[]
): AgentSessionRuntime['waiting'] {
  if (state === 'ended' || row.finishedAt != null) return null

  const quotaAt = projection?.quotaExhaustedAt ?? null
  const quota =
    quotaAt === null
      ? null
      : resolveQuotaWait({
          quotaExhaustedAt: quotaAt,
          quotaStateJson: projection?.quotaStateJson,
          workedSinceQuota: sortedEvents.some(
            (event) =>
              isWorkEvidenceKind(event.kind as RuntimeEventKind) &&
              event.occurredAt > quotaAt
          ),
        })
  if (quota) return { reason: 'quota', ...quota }

  const openApproval = sortedItems.find(
    (item) =>
      item.kind === 'approval' &&
      item.endedAt == null &&
      item.status !== 'completed' &&
      item.status !== 'failed'
  )
  const approvalOpenInProjection =
    projection?.approvalRequestedAt != null &&
    (projection.approvalDecidedAt == null ||
      projection.approvalRequestedAt > projection.approvalDecidedAt)
  if (openApproval || approvalOpenInProjection) {
    return {
      reason: 'approval',
      since: waitSince(
        row,
        openApproval?.startedAt,
        projection?.approvalRequestedAt
      ),
      detail:
        openApproval?.title ??
        (row.sessionActivityKind === 'waiting'
          ? (row.sessionActivityText ?? null)
          : null),
    }
  }

  if (isHostBusyActivity(row.sessionActivityText)) {
    return {
      reason: 'host-busy',
      since: waitSince(row),
      detail: row.sessionActivityText?.trim() ?? null,
    }
  }

  if (row.sessionActivityKind === 'delegating') {
    const hasOpenChild = executions.some(
      (child) =>
        child.parentExecutionId === row.id &&
        child.finishedAt == null &&
        child.sessionOutcome == null
    )
    if (hasOpenChild) {
      return {
        reason: 'delegating',
        since: waitSince(row),
        detail: row.sessionActivityText ?? null,
      }
    }
  }

  if (projection?.nativeSessionState === 'awaiting-input') {
    return {
      reason: 'input',
      since: waitSince(
        row,
        projection.lastRuntimeEventAt,
        projection.currentActivityAt
      ),
      detail:
        projection.currentActivity ??
        (row.sessionActivityKind === 'waiting'
          ? (row.sessionActivityText ?? null)
          : null),
    }
  }

  return null
}

function resolveEndClass(
  row: SessionRow,
  endReason: ReturnType<typeof parseEndReason>,
  sortedEvents: readonly RuntimeEventInput[],
  lastRuntimeEventAt: bigint | null,
  latestServerActivity: bigint | null
): EndClass | null {
  const endedEvent = sortedEvents.find(
    (event) => event.kind === 'session.ended'
  )
  // A sign of life after the end clears what that end stored.
  const revived =
    endedEvent !== undefined &&
    ((lastRuntimeEventAt !== null &&
      lastRuntimeEventAt > endedEvent.occurredAt) ||
      (latestServerActivity !== null &&
        latestServerActivity > endedEvent.occurredAt + END_WRITES_SECONDS))
  if (endedEvent && !revived) {
    const raw = readStringAttr(endedEvent.safeAttributesJson, 'endClass')
    if (raw && (END_CLASSES as readonly string[]).includes(raw))
      return raw as EndClass
  }
  if (endReason) {
    const mapped = END_REASON_TO_END_CLASS[endReason.reason]
    if (mapped) return mapped
  }
  if (row.sessionOutcome === 'completed') return 'ok'
  if (row.sessionOutcome === 'failed') return 'crash'
  return null
}

function buildRuntimeSummary(
  row: SessionRow,
  state: AgentSession['state'],
  endReason: ReturnType<typeof parseEndReason>,
  executions: readonly SessionRow[],
  inputs: RuntimeInputs,
  latestServerActivity: bigint | null
): AgentSessionRuntime {
  const sortedItems = [...inputs.items].sort(
    (a, b) => Number(b.startedAt - a.startedAt) || b.id.localeCompare(a.id)
  )
  const sortedEvents = [...inputs.events].sort(
    (a, b) =>
      Number(b.occurredAt - a.occurredAt) ||
      Number((b.receivedAt ?? 0n) - (a.receivedAt ?? 0n))
  )
  const filesTouched = resolveFilesTouched(
    sortedItems,
    sortedEvents,
    isObserved(inputs)
  )
  const ended = state === 'ended'
  return {
    source: resolveRuntimeSource(row, sortedEvents),
    observerHealth: resolveObserverHealth(inputs.projection),
    openTurnStartedAt: iso(inputs.projection?.openTurnStartedAt ?? null),
    currentTool: ended ? null : resolveCurrentTool(sortedItems),
    // The count is history; the list is what the agent is on now.
    filesTouched: ended ? { ...filesTouched, recent: [] } : filesTouched,
    tokens: resolveTokens(sortedItems, sortedEvents),
    lastActivityAt: resolveRuntimeLastActivityAt(row, inputs.projection),
    waiting: resolveWaiting(
      row,
      state,
      executions,
      inputs.projection,
      sortedItems,
      sortedEvents
    ),
    endClass: resolveEndClass(
      row,
      endReason,
      sortedEvents,
      inputs.projection?.lastRuntimeEventAt ?? null,
      latestServerActivity
    ),
  }
}
/** The columns that decide whether a session is live. */
export type PresenceRow = Pick<
  SessionRow,
  | 'startedAt'
  | 'createdAt'
  | 'finishedAt'
  | 'sessionOutcome'
  | 'lastServerActivityAt'
> & {
  run: { status: string | null }
  runtimeBinding: Pick<
    NonNullable<SessionRow['runtimeBinding']>,
    'runtimeStatus' | 'heartbeatAt' | 'runtimeUpdatedAt' | 'authority'
  > | null
}

/** State, last activity and process liveness of one session. */
export function sessionPresence(
  row: PresenceRow,
  lastMcpActivityAt: bigint | null,
  now: number
) {
  const endedAt = iso(row.finishedAt)
  const startedAt = iso(row.startedAt ?? row.createdAt)!
  const latestServerActivity = [
    row.lastServerActivityAt ?? null,
    lastMcpActivityAt,
  ].reduce<bigint | null>(
    (max, cur) => (cur == null ? max : max == null || cur > max ? cur : max),
    null
  )
  const lastActivityAt = iso(latestServerActivity)
  const processStatus = (row.runtimeBinding?.runtimeStatus ??
    null) as RuntimeStatus | null
  const rawHeartbeat =
    row.runtimeBinding?.heartbeatAt ??
    row.runtimeBinding?.runtimeUpdatedAt ??
    null
  const processAuthority = (row.runtimeBinding?.authority ??
    null) as RuntimeAuthority | null
  // MCP-connected/observed sessions without a daemon process monitor advance
  // liveness from verified server/MCP activity instead of freezing at start.
  const isObservedLiveBinding =
    Boolean(row.runtimeBinding) &&
    processAuthority !== 'projects' &&
    processStatus !== null &&
    ['starting', 'connected', 'running'].includes(processStatus)
  const effectiveHeartbeat =
    isObservedLiveBinding &&
    latestServerActivity !== null &&
    (rawHeartbeat === null || latestServerActivity > rawHeartbeat)
      ? latestServerActivity
      : rawHeartbeat
  const processHeartbeatAt = iso(effectiveHeartbeat)
  const process = processStatus
    ? { status: processStatus, heartbeatAt: processHeartbeatAt }
    : null
  // A closed Run ends its open executions here even before the sweep records
  // it, unless their process is still heard.
  const state: AgentSession['state'] =
    row.sessionOutcome ||
    endedWithRun(row.run.status ?? '', row.runtimeBinding, now)
      ? 'ended'
      : agentSessionState({ endedAt, startedAt, lastActivityAt, process }, now)
  return {
    state,
    lastActivityAt,
    latestServerActivity,
    processStatus,
    processHeartbeatAt,
    processAuthority,
  }
}

/** The declared identity of a session: the runtime's own report wins. */
export function sessionIdentity(
  row: Pick<
    SessionRow,
    | 'identitySources'
    | 'harnessKey'
    | 'harnessVersion'
    | 'rawModelIdentifier'
    | 'modelKey'
    | 'rawReasoningEffort'
    | 'reasoningEffort'
    | 'role'
  > & {
    runtimeConfiguration?: unknown
    runtimeBinding: Pick<
      NonNullable<SessionRow['runtimeBinding']>,
      'harness' | 'model' | 'reasoningEffort'
    > | null
  }
): AgentSession['identity'] {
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
  return {
    harness: boundField('harness', row.runtimeBinding?.harness, row.harnessKey),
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
    typeName: agentTypeName(row.role, row.runtimeConfiguration),
  }
}

/** The type name stored at launch, else the built-in name of the role. */
function agentTypeName(role: string, configuration: unknown): string | null {
  const stored = (configuration as { agentType?: { name?: unknown } } | null)
    ?.agentType?.name
  if (typeof stored === 'string' && stored.trim()) return stored
  const known = (AGENT_TYPE_KEYS as readonly string[]).includes(role)
  return known ? AGENT_TYPES[role as AgentTypeKey].name : null
}

/** The runtime binding a session shows: which process or thread runs it. */
function sessionRuntime(
  binding: SessionRow['runtimeBinding']
): NonNullable<AgentSession['runtime']> | null {
  if (!binding) return null
  return {
    provider: binding.provider,
    authority: binding.authority,
    accessMode: binding.accessMode,
    threadRef: binding.threadRef ?? null,
    runRef: binding.runRef ?? null,
    machineId: binding.machineId ?? null,
    pid: binding.pid ?? null,
    pidStartTime: binding.pidStartTime ?? null,
    attemptNumber: binding.attemptNumber ?? 1,
    previousRuntimeBindingId: binding.previousRuntimeBindingId ?? null,
    restartReason: binding.restartReason ?? null,
    metadata:
      binding.metadata &&
      typeof binding.metadata === 'object' &&
      !Array.isArray(binding.metadata)
        ? (binding.metadata as Record<string, unknown>)
        : null,
  }
}

export const taskStatus = (status: string): AgentSessionTaskStatus =>
  status === 'completed'
    ? 'done'
    : status === 'canceled' || status === 'skipped'
      ? 'skipped'
      : status === 'in-progress' || status === 'in_progress'
        ? 'in_progress'
        : 'pending'

/** Present-tense form ("Wiring goals over MCP") when the plan carries one. */
export function currentTaskOf(
  tasks: readonly {
    status: string
    activeForm: string | null
    title: string
  }[]
): string | null {
  const current = tasks.find(
    (task) => taskStatus(task.status) === 'in_progress'
  )
  return current?.activeForm?.trim() || current?.title || null
}

/** One session's own columns, with what its status needs from other tables. */
export type StatusRow = PresenceRow &
  Parameters<typeof sessionIdentity>[0] &
  Pick<
    SessionRow,
    | 'id'
    | 'runId'
    | 'briefId'
    | 'nativeRef'
    | 'status'
    | 'sessionStage'
    | 'terminationReason'
  > & {
    /** Its place in the tree: a worker without a parent hangs under its Run's root. */
    parentId: string | null
    run: { status: string; projectId: string }
    runtimeBinding: SessionRow['runtimeBinding']
    lastMcpActivityAt: bigint | null
    quotaExhaustedAt: bigint | null
    quotaStateJson: unknown
    workedSinceQuota: boolean
    /** The first task in progress. */
    openTask: {
      title: string
      status: string
      activeForm: string | null
    } | null
  }

/** The status answer: the values the whole session shows, and nothing else. */
export function mapSessionStatus(
  row: StatusRow,
  now: number
): Omit<AgentSessionStatus, 'revision'> {
  const presence = sessionPresence(row, row.lastMcpActivityAt, now)
  const runtime = sessionRuntime(row.runtimeBinding)
  if (runtime) delete runtime.metadata
  return {
    object: 'agent_session_status',
    id: row.id,
    runId: row.runId,
    parentId: row.parentId,
    projectId: row.run.projectId,
    briefId: row.briefId,
    nativeRef: row.nativeRef,
    identity: sessionIdentity(row),
    state: presence.state,
    executionStatus: row.status,
    processStatus: presence.processStatus,
    processAuthority: presence.processAuthority,
    runtime,
    outcome: row.sessionOutcome as AgentSessionOutcome | null,
    endReason: parseEndReason(row.terminationReason),
    stage: (row.sessionStage ?? 'implementing') as AgentSessionStage,
    currentTask: currentTaskOf(row.openTask ? [row.openTask] : []),
    quotaWait:
      presence.state === 'ended' || row.finishedAt !== null
        ? null
        : resolveQuotaWait(row),
    lastActivityAt: presence.lastActivityAt,
    endedAt: iso(row.finishedAt),
  }
}

/**
 * Five minutes without a RunTask change, a projects_session update, a runtime
 * event, a tool call or hook activity is "No progress reported". A session
 * whose tool has no observer has no such signals, so it reads `unknown`.
 * Server activity (the execution state) is a separate signal: the two
 * together tell a stuck worker apart from a quiet one.
 */
export const NO_PROGRESS_MS = 5 * 60_000
export function progressStatus(
  row: SessionRow,
  now: number,
  runtime: RuntimeInputs = EMPTY_RUNTIME_INPUTS
): NonNullable<AgentSession['progressStatus']> {
  const started = Number(row.startedAt ?? row.createdAt) * 1000
  const latest = Math.max(
    started,
    Number(row.lastSessionUpdateAt ?? 0) * 1000,
    ...row.assignedTasks.map((task) => Number(task.updatedAt ?? 0) * 1000),
    Number(runtime.projection?.lastRuntimeEventAt ?? 0) * 1000,
    Number(runtime.projection?.lastMcpActivityAt ?? 0) * 1000,
    ...runtime.items.map(
      (item) => Number(item.endedAt ?? item.startedAt) * 1000
    ),
    ...runtime.events.map((event) => Number(event.occurredAt) * 1000)
  )
  if (now - latest < NO_PROGRESS_MS) return 'reported'
  return isObserved(runtime) ? 'no_progress' : 'unknown'
}

/** Whether an observer reports runtime activity for this session's tool. */
function isObserved(runtime: RuntimeInputs): boolean {
  return (
    runtime.projection?.observerHealth != null ||
    runtime.projection?.lastRuntimeEventAt != null ||
    runtime.items.length > 0 ||
    runtime.events.length > 0
  )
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
  if (
    row.parentExecutionId &&
    row.brief?.title &&
    (/ sub-agent$/i.test(row.sessionTitle ?? '') ||
      Boolean(row.nativeRef && parseNativeRef(row.nativeRef)?.agentId))
  )
    return [row.brief.title]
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
/** A server write this soon after a process ended belongs to its ending. */
const END_WRITES_SECONDS = 60n

/** Work this long after a "waiting" line means the line no longer holds. */
const WAITING_CONTRADICTED_AFTER_MS = 60_000

const TOOL_ACTIVITY: [RegExp, AgentActivityKind, string][] = [
  [
    /^(edit|write|multiedit|notebookedit|apply_patch|patch)/i,
    'editing',
    'Editing files',
  ],
  [/^(read|view|cat)/i, 'reading', 'Reading files'],
  [/^(grep|glob|search|find|ls|websearch|webfetch)/i, 'searching', 'Searching'],
  [/^(task|agent|delegate)/i, 'delegating', 'Delegating to a sub-agent'],
]

/**
 * The "doing now" line a session shows. An ended session shows none. A tool the
 * runtime saw start after the stored line wins over it, so stream-json workers
 * that fire no prompt hooks still show their tool. A stored line is judged by
 * when it was last confirmed, or written, whichever is later, and by nothing
 * else: an old one is unknown (no line). A stored "waiting" line older than the
 * runtime's last activity is a contradiction and reads as unknown, never as
 * waiting.
 */
export function liveActivity(
  stored: NonNullable<AgentSession['activity']> | null,
  state: AgentSession['state'],
  runtime: {
    currentTool: AgentSessionRuntime['currentTool']
    /** Newest sign of work: runtime events, MCP calls, server writes (not process heartbeats). */
    workSignalAt: string | null
    /** When the machine last held the stored line equal. */
    confirmedAt: string | null
    /** The moment freshness is judged at, in milliseconds. */
    now: number
  }
): NonNullable<AgentSession['activity']> | null {
  if (state === 'ended') return null
  const storedAt = stored ? Date.parse(stored.at) : Number.NEGATIVE_INFINITY
  const fresh = (at: number) => runtime.now - at < AGENT_SESSION_IDLE_MS
  const tool = runtime.currentTool
  if (tool && Date.parse(tool.startedAt) > storedAt) {
    const signal = runtime.workSignalAt ? Date.parse(runtime.workSignalAt) : 0
    if (!fresh(Math.max(Date.parse(tool.startedAt), signal))) return null
    const match = TOOL_ACTIVITY.find(([pattern]) => pattern.test(tool.name))
    return {
      text: match?.[2] ?? `Running ${tool.name}`.slice(0, 120),
      kind: match?.[1] ?? 'running',
      source: 'tool',
      at: tool.startedAt,
      title: null,
    }
  }
  if (!stored) return null
  const heldAt = runtime.confirmedAt
    ? Math.max(storedAt, Date.parse(runtime.confirmedAt))
    : storedAt
  if (!fresh(heldAt)) return null
  if (
    stored.kind === 'waiting' &&
    runtime.workSignalAt &&
    Date.parse(runtime.workSignalAt) > heldAt + WAITING_CONTRADICTED_AFTER_MS
  )
    return null
  return stored
}

/**
 * The Run steps a session carries: the whole plan on a root, and on a worker
 * only its own step, else its Brief's, with that step's status following the
 * worker (running while it is live, completed once it ended completed).
 */
export function sessionRunSteps(
  row: Pick<
    SessionRow,
    'parentExecutionId' | 'stepId' | 'finishedAt' | 'sessionOutcome' | 'run'
  > & {
    brief?: { stepId: string | null } | null
    runtimeBinding?: SessionRow['runtimeBinding']
  },
  briefId: string | null,
  now = Date.now()
): SessionRow['run']['steps'] {
  if (row.parentExecutionId === null) return row.run.steps
  const stepId = row.stepId ?? row.brief?.stepId ?? null
  if (briefId === null || stepId === null) return []
  // A closed Run ends its open executions, as in `sessionPresence`.
  const live =
    row.finishedAt === null &&
    row.sessionOutcome === null &&
    !endedWithRun(row.run.status ?? '', row.runtimeBinding, now)
  return row.run.steps
    .filter((step) => step.id === stepId)
    .map((step) => {
      if (step.status === 'completed' || step.status === 'canceled') return step
      if (row.sessionOutcome === 'completed')
        return { ...step, status: 'completed' }
      if (live && (step.status === 'planned' || step.status === 'ready'))
        return { ...step, status: 'running' }
      return step
    })
}

export function mapSession(
  row: SessionRow,
  rootId: string,
  now = Date.now(),
  report: AgentSessionReport | null = null,
  executions: readonly SessionRow[] = [],
  attempt: number | null = null,
  runtimeInputs: RuntimeInputs | null = null
): AgentSession {
  const briefId = row.briefId ?? row.brief?.id ?? null
  const runSteps = sessionRunSteps(row, briefId)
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
          worker.parentExecutionId === row.id
      ),
      task.issueId
    ),
  }))
  const endedAt = iso(row.finishedAt)
  const startedAt = iso(row.startedAt ?? row.createdAt)!
  const {
    state,
    lastActivityAt,
    latestServerActivity,
    processStatus,
    processHeartbeatAt,
    processAuthority,
  } = sessionPresence(
    row,
    runtimeInputs?.projection?.lastMcpActivityAt ?? null,
    now
  )
  const endReason = parseEndReason(row.terminationReason)
  const assignedReal =
    row.assignedIssue &&
    (row.assignedIssue as { creatorActorId?: string | null }).creatorActorId !==
      UNPLANNED_ACTOR_ID
      ? row.assignedIssue
      : null
  const runReal =
    (row.run.issue as { creatorActorId?: string | null } | undefined)
      ?.creatorActorId !== UNPLANNED_ACTOR_ID
      ? row.run.issue
      : null
  const issue = assignedReal ?? runReal ?? row.assignedIssue ?? row.run.issue
  const unplanned =
    (issue as { creatorActorId?: string | null } | undefined)
      ?.creatorActorId === UNPLANNED_ACTOR_ID
  const runtimeSummary = buildRuntimeSummary(
    row,
    state,
    endReason,
    executions,
    runtimeInputs ?? EMPTY_RUNTIME_INPUTS,
    latestServerActivity
  )
  return {
    id: row.id,
    rootId,
    parentId: row.parentExecutionId,
    depth: row.delegationDepth,
    ...(row.launchedByExecutionId && !row.parentExecutionId
      ? {
          launchedBy: { sessionId: row.launchedByExecutionId, title: null },
        }
      : {}),
    projectId: row.run.projectId,
    issueId: issue.id,
    issueKey: unplanned ? null : issue.identifier,
    ...(issue.completedAt != null || issue.canceledAt != null
      ? { issueDone: true }
      : {}),
    ...(unplanned ? { unplanned: true } : {}),
    runId: row.runId,
    runSteps: runSteps.map((step) =>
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
    goalName: issue.goal?.name ?? null,
    title: titleCandidates(row, executions)[0]!,
    stage: (row.sessionStage ?? 'implementing') as AgentSessionStage,
    executionStatus: row.status,
    state,
    progressStatus: progressStatus(
      row,
      now,
      runtimeInputs ?? EMPTY_RUNTIME_INPUTS
    ),
    outcome: row.sessionOutcome as AgentSessionOutcome | null,
    endReason,
    launchFailed: isFailedLaunch({
      ended: Boolean(endedAt),
      outcome: row.sessionOutcome as AgentSessionOutcome | null,
      reason: endReason?.reason ?? null,
      hasServerActivity: row.lastServerActivityAt !== null,
      hasWork: Boolean(
        row.sessionActivityText ||
        tasks.length > 0 ||
        (report && !report.synthetic)
      ),
    }),
    summary: row.reportSummary,
    note: row.sessionNote,
    ...(() => {
      const activity = liveActivity(
        row.sessionActivityText &&
          row.sessionActivityKind &&
          row.sessionActivitySource &&
          row.sessionActivityAt !== null
          ? {
              text: row.sessionActivityText,
              kind: row.sessionActivityKind as AgentActivityKind,
              source: row.sessionActivitySource as AgentActivitySource,
              at: iso(row.sessionActivityAt)!,
              title: row.sessionActivityTitle,
            }
          : null,
        state,
        {
          currentTool: runtimeSummary.currentTool,
          now,
          confirmedAt: iso(row.activityConfirmedAt ?? null),
          workSignalAt: iso(
            [
              runtimeInputs?.projection?.lastRuntimeEventAt ?? null,
              latestServerActivity,
            ].reduce<bigint | null>(
              (max, cur) =>
                cur == null ? max : max == null || cur > max ? cur : max,
              null
            )
          ),
        }
      )
      return activity ? { activity } : {}
    })(),
    identity: sessionIdentity(row),
    assignment: {
      task: row.task ? { id: row.task.id, title: row.task.title } : null,
      brief: row.brief
        ? {
            id: row.brief.id,
            ...('key' in row.brief && row.brief.key !== undefined
              ? { key: row.brief.key }
              : {}),
            title: row.brief.title,
          }
        : null,
    },
    runtime: sessionRuntime(row.runtimeBinding),
    runtimeSummary,
    processStatus,
    processHeartbeatAt,
    processAuthority,
    briefId,
    briefKey:
      row.brief && 'key' in row.brief && typeof row.brief.key === 'string'
        ? row.brief.key
        : null,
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
    currentTask: currentTaskOf(row.assignedTasks),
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
  > = new Map(),
  runtimeInputsByExecution: ReadonlyMap<string, RuntimeInputs> = new Map()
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
  const isLiveRow = (row: SessionRow) =>
    row.finishedAt == null && row.sessionOutcome == null
  const rootCandidates = [...ordered].sort(
    (a, b) =>
      Number(isLiveRow(b)) - Number(isLiveRow(a)) ||
      Number((a.startedAt ?? a.createdAt) - (b.startedAt ?? b.createdAt)) ||
      a.id.localeCompare(b.id)
  )
  for (const row of rootCandidates) {
    if (
      !row.parentExecutionId &&
      row.delegationDepth === 0 &&
      !runRoots.has(row.runId)
    )
      runRoots.set(row.runId, row)
  }
  const rootIds = new Set<string>([...runRoots.values()].map((row) => row.id))
  // Every top-level session is its own root, on the standing no-Issue Run and
  // on a real Issue alike: sessions share a Run, never a root. A dead oldest
  // session therefore never hides a live one, and ending one session leaves
  // the others and their workers in place.
  for (const row of ordered) {
    if (
      !row.parentExecutionId &&
      row.delegationDepth === 0 &&
      runRoots.has(row.runId)
    ) {
      rootIds.add(row.id)
    }
  }
  const rootOf = (row: SessionRow): SessionRow | undefined => {
    const seen = new Set<string>()
    let current: SessionRow | undefined = row
    while (current && !seen.has(current.id)) {
      if (rootIds.has(current.id)) return current
      seen.add(current.id)
      if (current.parentExecutionId) {
        current = byId.get(current.parentExecutionId)
      } else {
        return runRoots.get(current.runId)
      }
    }
    return runRoots.get(row.runId)
  }
  const parentOf = (row: SessionRow): string | null => {
    const root = rootOf(row)
    if (!root || root.id === row.id) return null
    if (!row.parentExecutionId) return root.id
    const seen = new Set([row.id])
    let ancestor = row
    while (ancestor.parentExecutionId) {
      const parent = byId.get(ancestor.parentExecutionId)
      if (!parent || seen.has(parent.id)) return root.id
      if (
        parent.id === root.id ||
        rootIds.has(parent.id) ||
        (!parent.parentExecutionId && rootOf(parent)?.id === root.id)
      )
        return row.parentExecutionId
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
          attemptByExecutionId.get(row.id) ?? null,
          runtimeInputsByExecution.get(row.id) ?? null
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
    else if (rootIds.has(session.id)) roots.push(session)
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
