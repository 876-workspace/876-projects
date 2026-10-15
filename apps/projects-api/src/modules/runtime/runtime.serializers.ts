import type {
  ExecutionItemRow,
  ExecutionItemWithCallRow,
  ExecutionRuntimeProjectionRow,
  ExecutionTurnRow,
  ModelCallRow,
  RuntimeEventRow,
  RuntimeObserverRow,
  RuntimeSessionBindingRow,
  TaskRuntimeRollupRow,
} from './runtime.repository.js'
import type { TimelineEntry } from './runtime.timeline.service.js'

function unix(value: bigint | null): number | null {
  return value === null ? null : Number(value)
}

export type SerializedRuntimeObserver = {
  object: 'projects.runtime-observer'
  id: string
  projectId: string | null
  externalSessionId: string
  harnessKey: string
  harnessVersion: string | null
  health: string
  lastHeartbeatAt: number | null
  lastRecognizedEventAt: number | null
  recognizedEventCount: number
  malformedEventCount: number
  startedAt: number
  stoppedAt: number | null
}

export type SerializedObserverStatus = {
  object: 'projects.observer-status'
  executionId: string
  observer: SerializedRuntimeObserver | null
  bindingGeneration: number | null
  capabilities: { kind: string; expected: boolean; source: string }[]
  recognizedByClass: Record<string, number>
  projection: SerializedRuntimeProjection | null
}

export function serializeRuntimeObserver(
  row: RuntimeObserverRow
): SerializedRuntimeObserver {
  return {
    object: 'projects.runtime-observer',
    id: row.id,
    projectId: row.projectId,
    externalSessionId: row.externalSessionId,
    harnessKey: row.harnessKey,
    harnessVersion: row.harnessVersion,
    health: row.health,
    lastHeartbeatAt: unix(row.lastHeartbeatAt),
    lastRecognizedEventAt: unix(row.lastRecognizedEventAt),
    recognizedEventCount: row.recognizedEventCount,
    malformedEventCount: row.malformedEventCount,
    startedAt: Number(row.startedAt),
    stoppedAt: unix(row.stoppedAt),
  }
}

export function serializeObserverStatus(
  executionId: string,
  observer: RuntimeObserverRow | null,
  bindingGeneration: number | null,
  projection: ExecutionRuntimeProjectionRow | null = null
): SerializedObserverStatus {
  const capabilities = Array.isArray(observer?.capabilitiesJson)
    ? (
        observer?.capabilitiesJson as {
          kind?: unknown
          expected?: unknown
          source?: unknown
        }[]
      )
        .filter(
          (capability) =>
            typeof capability.kind === 'string' &&
            typeof capability.expected === 'boolean' &&
            typeof capability.source === 'string'
        )
        .map((capability) => ({
          kind: capability.kind as string,
          expected: capability.expected as boolean,
          source: capability.source as string,
        }))
    : []
  const counts = observer?.recognizedClassCounts
  const recognizedByClass: Record<string, number> =
    counts !== null && typeof counts === 'object' && !Array.isArray(counts)
      ? Object.fromEntries(
          Object.entries(counts as Record<string, unknown>)
            .filter(([, value]) => typeof value === 'number')
            .map(([key, value]) => [key, value as number])
        )
      : {}
  return {
    object: 'projects.observer-status',
    executionId,
    observer: observer ? serializeRuntimeObserver(observer) : null,
    bindingGeneration,
    capabilities,
    recognizedByClass,
    projection: projection ? serializeRuntimeProjection(projection) : null,
  }
}

export type SerializedRuntimeBinding = {
  object: 'projects.runtime-binding'
  id: string
  projectId: string | null
  externalSessionId: string
  harnessSessionId: string | null
  executionId: string | null
  bindingGeneration: number
  observerInstanceId: string
  boundAt: number
  endedAt: number | null
}

export function serializeRuntimeBinding(
  row: RuntimeSessionBindingRow
): SerializedRuntimeBinding {
  return {
    object: 'projects.runtime-binding',
    id: row.id,
    projectId: row.projectId,
    externalSessionId: row.externalSessionId,
    harnessSessionId: row.harnessSessionId,
    executionId: row.executionId,
    bindingGeneration: row.bindingGeneration,
    observerInstanceId: row.observerInstanceId,
    boundAt: Number(row.boundAt),
    endedAt: unix(row.endedAt),
  }
}

export type SerializedRuntimeEvent = {
  object: 'projects.runtime-event'
  id: string
  sourceEventId: string
  executionId: string | null
  externalSessionId: string
  bindingGeneration: number
  kind: string
  occurredAt: number
  receivedAt: number
  source: string
  turnId: string | null
  omittedAttributes: unknown
}

export function serializeRuntimeEvent(
  row: RuntimeEventRow
): SerializedRuntimeEvent {
  return {
    object: 'projects.runtime-event',
    id: row.id,
    sourceEventId: row.sourceEventId,
    executionId: row.executionId,
    externalSessionId: row.externalSessionId,
    bindingGeneration: row.bindingGeneration,
    kind: row.kind,
    occurredAt: Number(row.occurredAt),
    receivedAt: Number(row.receivedAt),
    source: row.source,
    turnId: row.turnId,
    omittedAttributes: row.omittedAttributes,
  }
}

export type SerializedExecutionTurn = {
  object: 'projects.execution-turn'
  id: string
  executionId: string | null
  nativeTurnId: string | null
  startedAt: number
  endedAt: number | null
  stopReason: string | null
  provenance: string
}

export function serializeExecutionTurn(
  row: ExecutionTurnRow
): SerializedExecutionTurn {
  return {
    object: 'projects.execution-turn',
    id: row.id,
    executionId: row.executionId,
    nativeTurnId: row.nativeTurnId,
    startedAt: Number(row.startedAt),
    endedAt: unix(row.endedAt),
    stopReason: row.stopReason,
    provenance: row.provenance,
  }
}

export type SerializedExecutionItem = {
  object: 'projects.execution-item'
  id: string
  executionId: string | null
  turnId: string | null
  kind: string
  title: string
  status: string
  startedAt: number
  endedAt: number | null
  durationMs: number | null
  safeAttributes: Record<string, unknown>
  contentRef: string | null
  provenance: string
  modelCall: SerializedModelCall | null
}

export function serializeExecutionItem(
  row: ExecutionItemRow | ExecutionItemWithCallRow
): SerializedExecutionItem {
  const call =
    'modelCall' in row && row.modelCall !== null
      ? serializeModelCall(row.modelCall)
      : null
  return {
    object: 'projects.execution-item',
    id: row.id,
    executionId: row.executionId,
    turnId: row.turnId,
    kind: row.kind,
    title: row.title,
    status: row.status,
    startedAt: Number(row.startedAt),
    endedAt: unix(row.endedAt),
    durationMs: row.durationMs,
    safeAttributes:
      (row.safeAttributesJson as Record<string, unknown> | null) ?? {},
    contentRef: row.contentRef,
    provenance: row.provenance,
    modelCall: call,
  }
}

export type SerializedModelCall = {
  object: 'projects.model-call'
  itemId: string
  model: string | null
  tokensIn: number | null
  tokensOut: number | null
  tokensCached: number | null
  latencyMs: number | null
  costUsd: number | null
  statusCode: string | null
}

export function serializeModelCall(row: ModelCallRow): SerializedModelCall {
  return {
    object: 'projects.model-call',
    itemId: row.itemId,
    model: row.model,
    tokensIn: row.tokensIn,
    tokensOut: row.tokensOut,
    tokensCached: row.tokensCached,
    latencyMs: row.latencyMs,
    costUsd: row.costUsd === null ? null : Number(row.costUsd),
    statusCode: row.statusCode,
  }
}

export type SerializedTimelineEntry =
  | { entry: 'turn'; turn: SerializedExecutionTurn }
  | { entry: 'item'; item: SerializedExecutionItem }
  | {
      entry: 'semantic'
      id: string
      occurredAt: number
      title: string
      status: string
      source: 'verification' | 'report' | 'run'
      executionId: string | null
    }

export function serializeTimelineEntry(
  entry: TimelineEntry
): SerializedTimelineEntry {
  if (entry.entry === 'turn')
    return { entry: 'turn', turn: serializeExecutionTurn(entry.turn) }
  if (entry.entry === 'item')
    return { entry: 'item', item: serializeExecutionItem(entry.item) }
  return {
    entry: 'semantic',
    id: entry.id,
    occurredAt: entry.occurredAt,
    title: entry.title,
    status: entry.status,
    source: entry.source,
    executionId: entry.executionId,
  }
}

export type SerializedTaskRollup = {
  object: 'projects.task-rollup'
  id: string
  runId: string
  taskId: string
  executionId: string | null
  computedAt: number
  windowStart: number | null
  windowEnd: number | null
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
  costUsd: number | null
  derived: boolean
}

export function serializeTaskRollup(
  row: TaskRuntimeRollupRow
): SerializedTaskRollup {
  return {
    object: 'projects.task-rollup',
    id: row.id,
    runId: row.runId,
    taskId: row.taskId,
    executionId: row.executionId,
    computedAt: Number(row.computedAt),
    windowStart: unix(row.windowStart),
    windowEnd: unix(row.windowEnd),
    elapsedMs: Number(row.elapsedMs),
    modelMs: Number(row.modelMs),
    toolMs: Number(row.toolMs),
    humanWaitMs: Number(row.humanWaitMs),
    quietMs: Number(row.quietMs),
    toolCount: row.toolCount,
    failedTools: row.failedTools,
    editCount: row.editCount,
    filesTouched: row.filesTouched,
    tokensIn: row.tokensIn,
    tokensOut: row.tokensOut,
    costUsd: row.costUsd === null ? null : Number(row.costUsd),
    derived: row.derived,
  }
}

export type SerializedRuntimeProjection = {
  object: 'projects.runtime-projection'
  executionId: string
  observerHealth: string | null
  nativeSessionState: string | null
  runtimeActivity: string
  currentActivity: string | null
  currentActivityAt: number | null
  lastRuntimeEventAt: number | null
  lastMcpActivityAt: number | null
  openTurnId: string | null
  openTurnStartedAt: number | null
  approvalRequestedAt: number | null
  approvalDecidedAt: number | null
  quotaExhaustedAt: number | null
  coverage: { ratio: number | null; missingClasses: string[] } | null
  updatedAt: number
}

export function serializeRuntimeProjection(
  row: ExecutionRuntimeProjectionRow
): SerializedRuntimeProjection {
  return {
    object: 'projects.runtime-projection',
    executionId: row.executionId,
    observerHealth: row.observerHealth,
    nativeSessionState: row.nativeSessionState,
    runtimeActivity: row.runtimeActivity,
    currentActivity: row.currentActivity,
    currentActivityAt: unix(row.currentActivityAt),
    lastRuntimeEventAt: unix(row.lastRuntimeEventAt),
    lastMcpActivityAt: unix(row.lastMcpActivityAt),
    openTurnId: row.openTurnId,
    openTurnStartedAt: unix(row.openTurnStartedAt),
    approvalRequestedAt: unix(row.approvalRequestedAt),
    approvalDecidedAt: unix(row.approvalDecidedAt),
    quotaExhaustedAt: unix(row.quotaExhaustedAt),
    coverage: serializeCoverage(row.coverageJson),
    updatedAt: Number(row.updatedAt),
  }
}

function serializeCoverage(
  coverage: ExecutionRuntimeProjectionRow['coverageJson']
): { ratio: number | null; missingClasses: string[] } | null {
  if (typeof coverage !== 'object' || coverage === null) return null
  const record = coverage as { ratio?: unknown; missingClasses?: unknown }
  return {
    ratio:
      typeof record.ratio === 'number' && Number.isFinite(record.ratio)
        ? record.ratio
        : null,
    missingClasses: Array.isArray(record.missingClasses)
      ? record.missingClasses.filter(
          (value): value is string => typeof value === 'string'
        )
      : [],
  }
}
