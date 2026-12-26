import {
  totalTokens,
  type Brief,
  type CostBasis,
  type Decision,
  type Execution,
  type ExecutionItemContract,
  type ExecutionReportSummary,
  type ExecutionTimelineContract,
  type Run,
  type RunStep,
  type RunTask,
  type TaskRollupContract,
  type UsageSummary,
  type UsageSummaryQuery,
  type Verification,
} from '@876/projects/contracts'
import { chartTone, type ToneName } from '@/design-system/primitives/tone'
import { resolveExecutionAttribution } from '../../lib/execution-attribution.js'

export type TimelineBarKind =
  | 'thinking'
  | 'work'
  | 'delegation'
  | 'verification'
  | 'approval'
  | 'failed'
  | 'waiting'

export type TimelineBar = {
  id: string
  laneId: string
  sourceType: 'task' | 'step' | 'item' | 'execution' | 'wait'
  sourceId: string
  title: string
  kind: TimelineBarKind
  tone: ToneName
  status: string
  startAt: number
  endAt: number
  durationSeconds: number
  /** Hatched stripes are reserved exclusively for waiting or estimated spans (D03 / Console rule 5). */
  hatched: boolean
  estimated: boolean
  detail: string | null
  tokensIn: number | null
  tokensOut: number | null
  tokensCached: number | null
  totalTokens: number | null
  costUsd: number | null
  stepRowId: string | null
}

export type TimelineLane = {
  id: string
  execution: Execution
  parentExecutionId: string | null
  name: string
  roleLabel: string
  harnessName: string
  harnessIconKey: string | undefined
  modelName: string
  modelIconKey: string | undefined
  reasoningEffort: string | null
  routeName: string | null
  tone: ToneName
  status: string
  isLive: boolean
  startAt: number | null
  endAt: number | null
  durationSeconds: number | null
  bars: TimelineBar[]
  tokensIn: number | null
  tokensOut: number | null
  tokensCached: number | null
  totalTokens: number | null
  costUsd: number | null
}

export type TimelineStepStatusKind =
  | 'passed'
  | 'failed'
  | 'running'
  | 'waiting'
  | 'pending'

export type TimelineStepRow = {
  id: string
  laneId: string | null
  sourceType: 'step' | 'task' | 'item' | 'check' | 'report' | 'decision'
  sourceId: string
  title: string
  status: string
  statusKind: TimelineStepStatusKind
  kindLabel: string
  durationSeconds: number | null
  detail: string | null
  startedAt: number | null
  markdownOutput: string | null
  codeOutput: string | null
  criteria: string[]
  metaBadges: string[]
  href: string | null
  decision?: Decision
}

export type UsageModelGroup = {
  key: string
  inputTokens: number
  cachedInputTokens: number
  cacheWriteTokens: number
  outputTokens: number
  reasoningTokens: number
  cost: number | null
  costBasis: CostBasis
  currency: string | null
  unpricedObservations: number
  cacheHitRate: number | null
  cacheSavings: number | null
}

export type UsageBreakdown = {
  scope: 'execution' | 'run'
  scopeLabel: string
  modelKey?: string | null
  rawModelIdentifier?: string | null
  modelName: string
  modelIconKey: string | undefined
  harnessName: string | null
  harnessIconKey?: string | null
  reasoningEffort: string | null
  routeName: string | null
  statusLabel: string | null
  inputTokens: number
  cachedInputTokens: number
  cacheWriteTokens: number
  outputTokens: number
  reasoningTokens: number
  totalTokens: number
  costUsd: number | null
  currency: string
  costBasis: CostBasis
  unpricedObservations: number
  cacheHitRate: number | null
  cacheSavings: number | null
  hasUsage: boolean
  latencyMs: number | null
  modelGroups: UsageModelGroup[]
}

export type TimelineTick = {
  offsetSeconds: number
  percent: number
  label: string
}

export type AgentTimelineData = {
  isLive: boolean
  now: number
  domainStart: number
  domainEnd: number
  totalDurationSeconds: number
  ticks: TimelineTick[]
  nowPercent: number | null
  lanes: TimelineLane[]
  stepRowsByLane: Record<string, TimelineStepRow[]>
  unassignedRows: TimelineStepRow[]
  openDecisions: Decision[]
  allDecisions: Decision[]
  totalTokens: number | null
  totalCostUsd: number | null
  costCurrency: string
  costBasis: CostBasis
  unpricedObservations: number
  legendKinds: TimelineBarKind[]
  srTableRows: string[][]
}

export type BuildAgentTimelineInput = {
  run: Run | null
  executions: readonly Execution[]
  steps: readonly RunStep[]
  tasks: readonly RunTask[]
  briefs?: readonly Brief[]
  decisions?: readonly Decision[]
  reports?: readonly ExecutionReportSummary[]
  checks?: readonly Verification[]
  taskRollups?: readonly TaskRollupContract[]
  runtimeTimelinesByExecution?: Readonly<
    Record<string, ExecutionTimelineContract>
  >
  usageSummary?: UsageSummary | null
  now: number
}

const TERMINAL_RUN_STATUSES = new Set(['completed', 'failed', 'canceled'])
const LIVE_EXECUTION_STATUSES = new Set([
  'running',
  'in-progress',
  'in_progress',
  'queued',
  'pending',
  'waiting',
  'starting',
  'connected',
])
const WAITING_STATUSES = new Set(['queued', 'pending', 'waiting', 'blocked'])
const FAILED_STATUSES = new Set([
  'failed',
  'error',
  'killed',
  'quota-exhausted',
  'rejected',
  'timed-out',
  'timeout',
])
const PASSED_STATUSES = new Set([
  'completed',
  'passed',
  'succeeded',
  'accepted',
  'waived',
  'done',
])
const RUNNING_STATUSES = new Set([
  'running',
  'in-progress',
  'in_progress',
  'implementing',
  'verifying',
  'planning',
  'active',
  'starting',
  'connected',
])

export const BAR_KIND_META: Record<
  TimelineBarKind,
  { label: string; tone: ToneName; hatched?: boolean }
> = {
  thinking: { label: 'Thinking & planning', tone: 'violet' },
  work: { label: 'Tasks & tools', tone: 'blue' },
  delegation: { label: 'Research & delegation', tone: 'teal' },
  verification: { label: 'Verification & review', tone: 'green' },
  approval: { label: 'Approval & blocked', tone: 'amber' },
  failed: { label: 'Failed', tone: 'negative' },
  waiting: { label: 'Waiting / estimated', tone: 'neutral', hatched: true },
}

export const TIMELINE_SR_COLUMNS = [
  'Agent',
  'Harness & model',
  'Item',
  'Kind',
  'Status',
  'Start offset',
  'Duration',
  'Tokens',
  'Cost',
]

export function statusBadgeTone(status: string): ToneName {
  if (FAILED_STATUSES.has(status)) return 'negative'
  if (PASSED_STATUSES.has(status)) return 'positive'
  if (WAITING_STATUSES.has(status) || status === 'proposed') return 'warning'
  if (RUNNING_STATUSES.has(status)) return 'info'
  return 'neutral'
}

export function stepStatusKind(status: string): TimelineStepStatusKind {
  if (FAILED_STATUSES.has(status)) return 'failed'
  if (PASSED_STATUSES.has(status)) return 'passed'
  if (WAITING_STATUSES.has(status) || status === 'proposed') return 'waiting'
  if (RUNNING_STATUSES.has(status)) return 'running'
  return 'pending'
}

export function formatTimelineDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '—'
  const clamped = Math.max(0, seconds)
  if (clamped < 1) {
    const ms = Math.round(clamped * 1000)
    return ms > 0 ? `${ms}ms` : '0s'
  }
  if (clamped < 60) {
    return clamped < 10 && !Number.isInteger(clamped)
      ? `${clamped.toFixed(1)}s`
      : `${Math.round(clamped)}s`
  }
  const rounded = Math.round(clamped)
  if (rounded < 3600) {
    const m = Math.floor(rounded / 60)
    const s = rounded % 60
    return s > 0 ? `${m}m ${s}s` : `${m}m`
  }
  const h = Math.floor(rounded / 3600)
  const m = Math.floor((rounded % 3600) / 60)
  return m > 0 ? `${h}h ${m}m` : `${h}h`
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0'
  const abs = Math.abs(value)
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (abs >= 10_000) return `${(value / 1_000).toFixed(1)}k`
  if (abs >= 1_000) return value.toLocaleString('en-US')
  return String(Math.round(value))
}

export function formatUsd(
  cost: number | null,
  currency = 'USD'
): string | null {
  if (cost === null || !Number.isFinite(cost)) return null
  const symbol = currency.toUpperCase() === 'USD' ? '$' : `${currency} `
  if (cost === 0) return `${symbol}0.00`
  const amount = Math.abs(cost)
  return `${cost < 0 ? '-' : ''}${symbol}${amount.toFixed(amount < 0.01 ? 4 : 2)}`
}

export function formatTimestampUtc(unixSeconds: number | null): string {
  if (unixSeconds === null || !Number.isFinite(unixSeconds))
    return 'Not recorded'
  const d = new Date(unixSeconds * 1000)
  return `${d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  })} UTC`
}

/** Build a valid `usage.summary` query clamped within the 366-day API limit. */
export function buildUsageSummaryQueryForRun(
  run: Pick<Run, 'id' | 'startedAt' | 'completedAt' | 'createdAt'>,
  now: number
): UsageSummaryQuery {
  const startUnix = run.startedAt ?? run.createdAt
  const endUnix = Math.max(startUnix, run.completedAt ?? now)
  const maxRangeSeconds = 365 * 86_400
  const clampedEnd = Math.min(endUnix, startUnix + maxRangeSeconds)
  const since = new Date(startUnix * 1000).toISOString().slice(0, 10)
  const until = new Date(clampedEnd * 1000).toISOString().slice(0, 10)
  return {
    runId: run.id,
    since,
    until: until >= since ? until : since,
    groupBy: 'model',
  }
}

function capitalizeRole(role: string | null | undefined): string {
  const raw = (role ?? 'agent').replaceAll('-', ' ').replaceAll('_', ' ')
  return raw.replace(/^\w/, (c) => c.toUpperCase())
}

function laneToneForRole(role: string | null | undefined, index: number): ToneName {
  const normalized = (role ?? '').toLowerCase()
  if (normalized === 'orchestrator') return 'blue'
  if (normalized === 'researcher') return 'teal'
  if (normalized === 'reviewer') return 'green'
  if (normalized === 'implementer' || normalized === 'worker') return 'violet'
  return chartTone(index)
}

function barKindForItem(kind: string, status: string): TimelineBarKind {
  if (FAILED_STATUSES.has(status) || kind === 'error') return 'failed'
  if (kind === 'approval') return 'approval'
  if (kind === 'model_call' || kind === 'compaction') return 'thinking'
  if (kind === 'subagent') return 'delegation'
  return 'work'
}

function barKindForTask(task: RunTask, status: string): TimelineBarKind {
  if (FAILED_STATUSES.has(status)) return 'failed'
  if (WAITING_STATUSES.has(status) && task.blockingReason) return 'approval'
  if (task.taskClass === 'verification') return 'verification'
  return 'work'
}

function barKindForStep(step: RunStep): TimelineBarKind {
  if (FAILED_STATUSES.has(step.status)) return 'failed'
  if (step.status === 'blocked') return 'approval'
  if (step.kind === 'group') return 'thinking'
  return 'work'
}

function barKindForExecution(execution: Execution): TimelineBarKind {
  if (FAILED_STATUSES.has(execution.status)) return 'failed'
  if (WAITING_STATUSES.has(execution.status)) return 'waiting'
  if (execution.role === 'orchestrator') return 'thinking'
  if (execution.role === 'researcher') return 'delegation'
  if (execution.role === 'reviewer') return 'verification'
  return 'work'
}

function isExecutionLive(execution: Execution): boolean {
  return (
    execution.finishedAt === null && LIVE_EXECUTION_STATUSES.has(execution.status)
  )
}

function orderExecutionsForLanes(executions: readonly Execution[]): Execution[] {
  return [...executions].sort((a, b) => {
    const aOrch = a.role === 'orchestrator' ? 0 : a.parentExecutionId === null ? 1 : 2
    const bOrch = b.role === 'orchestrator' ? 0 : b.parentExecutionId === null ? 1 : 2
    if (aOrch !== bOrch) return aOrch - bOrch
    const aStart = a.startedAt ?? a.createdAt
    const bStart = b.startedAt ?? b.createdAt
    if (aStart !== bStart) return aStart - bStart
    return a.id.localeCompare(b.id)
  })
}

function formatSafeAttributes(attrs: Record<string, unknown>): string | null {
  const entries = Object.entries(attrs).filter(
    ([, value]) => value !== null && value !== undefined && value !== ''
  )
  if (entries.length === 0) return null
  if (typeof attrs.command === 'string' && attrs.command.trim().length > 0) {
    const rest = entries.filter(([k]) => k !== 'command')
    if (rest.length === 0) return attrs.command.trim()
  }
  try {
    return JSON.stringify(Object.fromEntries(entries), null, 2)
  } catch {
    return null
  }
}

function computeTicks(totalSeconds: number): TimelineTick[] {
  const safeTotal = Math.max(1, totalSeconds)
  const count = 5
  const ticks: TimelineTick[] = []
  for (let i = 0; i <= count; i++) {
    const ratio = i / count
    const offsetSeconds = safeTotal * ratio
    ticks.push({
      offsetSeconds,
      percent: ratio * 100,
      label: i === 0 ? '0s' : formatTimelineDuration(offsetSeconds),
    })
  }
  return ticks
}

function timelineItemsForExecution(
  timeline: ExecutionTimelineContract | undefined
): ExecutionItemContract[] {
  if (!timeline) return []
  return timeline.entries
    .filter(
      (entry): entry is Extract<typeof entry, { entry: 'item' }> =>
        entry.entry === 'item'
    )
    .map((entry) => entry.item)
    .sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id))
}

function sumRuntimeUsage(items: readonly ExecutionItemContract[]) {
  let tokensIn = 0
  let tokensOut = 0
  let tokensCached = 0
  let costUsd = 0
  let hasCost = false
  let hasUsage = false
  let latencyMsSum = 0
  let latencyCount = 0

  for (const item of items) {
    if (!item.modelCall) continue
    const mc = item.modelCall
    if (
      mc.tokensIn !== null ||
      mc.tokensOut !== null ||
      mc.tokensCached !== null
    ) {
      hasUsage = true
      tokensIn += mc.tokensIn ?? 0
      tokensOut += mc.tokensOut ?? 0
      tokensCached += mc.tokensCached ?? 0
    }
    if (mc.costUsd !== null) {
      hasCost = true
      costUsd += mc.costUsd
    }
    if (mc.latencyMs !== null) {
      latencyMsSum += mc.latencyMs
      latencyCount += 1
    }
  }

  return {
    hasUsage,
    tokensIn,
    tokensOut,
    tokensCached,
    costUsd: hasCost ? costUsd : null,
    latencyMs: latencyCount > 0 ? Math.round(latencyMsSum / latencyCount) : null,
  }
}

function sumRollupUsage(rollups: readonly TaskRollupContract[]) {
  let tokensIn = 0
  let tokensOut = 0
  let costUsd = 0
  let hasUsage = false
  let hasCost = false

  for (const rollup of rollups) {
    if (rollup.tokensIn !== null || rollup.tokensOut !== null) {
      hasUsage = true
      tokensIn += rollup.tokensIn ?? 0
      tokensOut += rollup.tokensOut ?? 0
    }
    if (rollup.costUsd !== null) {
      hasCost = true
      costUsd += rollup.costUsd
    }
  }

  return {
    hasUsage,
    tokensIn,
    tokensOut,
    costUsd: hasCost ? costUsd : null,
  }
}

export function costBasisLabel(basis: CostBasis): string {
  switch (basis) {
    case 'api-equivalent':
      return 'API-equivalent'
    case 'reported':
      return 'Reported'
    case 'mixed':
      return 'Mixed'
    case 'unknown':
      return 'Unknown'
  }
}

export function formatCacheHitRate(rate: number | null | undefined): string | null {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return null
  const percent = Math.max(0, Math.min(100, rate * 100))
  return `${Number(percent.toFixed(1))}%`
}

/** The amount the cache saved, or cost when its writes were dearer than its reads were cheaper. */
export function formatCacheSavings(
  savings: number | null,
  currency: string
): { isCost: boolean; amount: string } | null {
  const amount = formatUsd(savings === null ? null : Math.abs(savings), currency)
  if (savings === null || amount === null) return null
  return { isCost: savings < 0, amount }
}

function combineGroupCostBasis(
  groups: readonly Pick<UsageSummary['groups'][number], 'cost' | 'costBasis' | 'currency'>[],
  hasSingleCurrency: boolean
): CostBasis {
  if (!hasSingleCurrency) return 'unknown'
  let hasApiEquivalent = false
  let hasReported = false
  let hasMixed = false
  for (const group of groups) {
    if (group.cost === null || !group.currency) continue
    if (group.costBasis === 'mixed') hasMixed = true
    else if (group.costBasis === 'reported') hasReported = true
    else if (group.costBasis === 'api-equivalent') hasApiEquivalent = true
  }
  if (hasMixed || (hasApiEquivalent && hasReported)) return 'mixed'
  if (hasReported) return 'reported'
  if (hasApiEquivalent) return 'api-equivalent'
  return 'unknown'
}

/**
 * Summarize Run-level token and cost totals from `usage.summary`, falling back
 * to `taskRollups` when the usage summary has no groups. Never invents values.
 */
export function summarizeUsageTotals(
  usageSummary: UsageSummary | null | undefined,
  taskRollups: readonly TaskRollupContract[] = []
): {
  totalTokens: number | null
  totalCostUsd: number | null
  costCurrency: string
  costBasis: CostBasis
  unpricedObservations: number
  cacheHitRate: number | null
  cacheSavings: number | null
} {
  if (usageSummary && usageSummary.groups.length > 0) {
    let input = 0
    let cachedInput = 0
    let tok = 0
    let cost = 0
    let hasPriced = false
    let unpricedObservations = 0
    let cacheSavings = 0
    let hasCacheSavings = false
    const currencies = new Set<string>()
    for (const group of usageSummary.groups) {
      input += group.inputTokens
      cachedInput += group.cachedInputTokens
      tok += totalTokens(group)
      unpricedObservations += group.unpricedObservations
      if (group.cost !== null && group.currency) {
        cost += group.cost
        currencies.add(group.currency)
        hasPriced = true
      }
      if (group.cacheSavings !== null) {
        cacheSavings += group.cacheSavings
        hasCacheSavings = true
      }
    }
    const singleCurrency = currencies.size === 1
    const costBasis = combineGroupCostBasis(
      usageSummary.groups,
      hasPriced && singleCurrency
    )
    return {
      totalTokens: tok > 0 ? tok : null,
      totalCostUsd:
        hasPriced && singleCurrency && costBasis !== 'unknown' ? cost : null,
      costCurrency: singleCurrency ? [...currencies][0]! : 'USD',
      costBasis,
      unpricedObservations,
      cacheHitRate: input > 0 ? cachedInput / input : null,
      cacheSavings: hasCacheSavings && singleCurrency ? cacheSavings : null,
    }
  }

  const rollupUsage = sumRollupUsage(taskRollups)
  const rollupTokens = rollupUsage.tokensIn + rollupUsage.tokensOut
  return {
    totalTokens: rollupUsage.hasUsage && rollupTokens > 0 ? rollupTokens : null,
    totalCostUsd: rollupUsage.costUsd,
    costCurrency: 'USD',
    costBasis: rollupUsage.costUsd !== null ? 'reported' : 'unknown',
    unpricedObservations: 0,
    cacheHitRate: null,
    cacheSavings: null,
  }
}

/**
 * Pure builder for the Run / Execution agent timeline workspace.
 * Never fabricates metrics or timestamps: every duration, token count and cost
 * comes directly from Projects API fields, and open or fallback spans are
 * explicitly flagged `hatched` / `estimated`.
 */
export function buildAgentTimelineData(
  input: BuildAgentTimelineInput
): AgentTimelineData {
  const {
    run,
    executions,
    steps,
    tasks,
    briefs = [],
    decisions = [],
    reports = [],
    checks = [],
    taskRollups = [],
    runtimeTimelinesByExecution = {},
    usageSummary = null,
    now,
  } = input

  const orderedExecutions = orderExecutionsForLanes(executions)
  const briefsById = new Map(briefs.map((brief) => [brief.id, brief]))
  const stepsById = new Map(steps.map((step) => [step.id, step]))
  const rollupsByTaskId = new Map(
    taskRollups.map((rollup) => [rollup.taskId, rollup])
  )

  const briefAttemptCount = new Map<string, number>()
  const briefAttemptIndex = new Map<string, number>()
  for (const execution of orderedExecutions) {
    if (!execution.briefId) continue
    briefAttemptCount.set(
      execution.briefId,
      (briefAttemptCount.get(execution.briefId) ?? 0) + 1
    )
  }

  const isLive = Boolean(
    (run && !TERMINAL_RUN_STATUSES.has(run.status)) ||
      orderedExecutions.some(isExecutionLive)
  )

  const stepRowsByLane: Record<string, TimelineStepRow[]> = {}
  const unassignedRows: TimelineStepRow[] = []
  const lanes: TimelineLane[] = []

  const matchedTaskIds = new Set<string>()
  const matchedStepIds = new Set<string>()
  const matchedCheckIds = new Set<string>()

  // First pass: build lanes, bars, and step rows for every execution.
  for (const [laneIndex, execution] of orderedExecutions.entries()) {
    const attribution = resolveExecutionAttribution(execution)
    const brief = execution.briefId ? briefsById.get(execution.briefId) : undefined
    const roleLabel = capitalizeRole(execution.role)

    let attemptSuffix = ''
    if (execution.briefId) {
      const nextAttempt = (briefAttemptIndex.get(execution.briefId) ?? 0) + 1
      briefAttemptIndex.set(execution.briefId, nextAttempt)
      if ((briefAttemptCount.get(execution.briefId) ?? 0) > 1) {
        attemptSuffix = ` #${nextAttempt}`
      }
    }

    const baseName =
      execution.role === 'orchestrator'
        ? 'Orchestrator'
        : brief?.title ?? roleLabel
    const name = `${baseName}${attemptSuffix}`
    const laneIsLive = isExecutionLive(execution)
    const laneRows: TimelineStepRow[] = []
    const bars: TimelineBar[] = []

    const laneRuntimeItems = timelineItemsForExecution(
      runtimeTimelinesByExecution[execution.id]
    )

    // Match tasks assigned to this execution.
    const laneTasks = tasks.filter((task) => {
      const matches =
        task.runAttempt?.executionId === execution.id ||
        task.assignedExecutionId === execution.id ||
        execution.taskId === task.id ||
        Boolean(task.workerExecutions?.some((w) => w.id === execution.id))
      if (matches) matchedTaskIds.add(task.id)
      return matches
    })

    // Match steps linked to this execution directly or via its brief.
    const laneSteps: RunStep[] = []
    const stepIdCandidates = new Set<string>()
    if (execution.stepId) stepIdCandidates.add(execution.stepId)
    if (brief?.stepId) stepIdCandidates.add(brief.stepId)
    for (const candidateId of stepIdCandidates) {
      const step = stepsById.get(candidateId)
      if (step) {
        matchedStepIds.add(step.id)
        laneSteps.push(step)
      }
    }

    // Build step rows & bars from runtime items first (highest granularity).
    for (const item of laneRuntimeItems) {
      const itemEnd = item.endedAt ?? (laneIsLive ? now : item.startedAt)
      const durationSec =
        item.durationMs !== null
          ? item.durationMs / 1000
          : item.endedAt !== null
            ? Math.max(0, item.endedAt - item.startedAt)
            : laneIsLive
              ? Math.max(0, now - item.startedAt)
              : null
      const kind = barKindForItem(item.kind, item.status)
      const isOpen = item.endedAt === null
      const rowId = `item:${item.id}`
      const mc = item.modelCall
      const totalTokens =
        mc && (mc.tokensIn !== null || mc.tokensOut !== null)
          ? (mc.tokensIn ?? 0) + (mc.tokensOut ?? 0)
          : null

      const metaBadges: string[] = []
      if (totalTokens !== null)
        metaBadges.push(`${formatCompactNumber(totalTokens)} tokens`)
      const formattedCost = formatUsd(mc?.costUsd ?? null)
      if (formattedCost) metaBadges.push(formattedCost)
      if (mc?.latencyMs !== null && mc?.latencyMs !== undefined)
        metaBadges.push(`${mc.latencyMs}ms`)

      const codeParts: string[] = []
      const attrsText = formatSafeAttributes(item.safeAttributes)
      if (attrsText) codeParts.push(attrsText)
      if (mc) {
        const mcLine = [
          mc.model ? `model: ${mc.model}` : null,
          mc.tokensIn !== null ? `in: ${mc.tokensIn}` : null,
          mc.tokensCached !== null ? `cached: ${mc.tokensCached}` : null,
          mc.tokensOut !== null ? `out: ${mc.tokensOut}` : null,
          mc.costUsd !== null ? `cost: $${mc.costUsd.toFixed(4)}` : null,
          mc.statusCode ? `status: ${mc.statusCode}` : null,
        ]
          .filter(Boolean)
          .join(' · ')
        if (mcLine) codeParts.push(mcLine)
      }

      laneRows.push({
        id: rowId,
        laneId: execution.id,
        sourceType: 'item',
        sourceId: item.id,
        title: item.title,
        status: item.status,
        statusKind: stepStatusKind(item.status),
        kindLabel: item.kind.replaceAll('_', ' '),
        durationSeconds: durationSec,
        detail: mc?.model ?? item.kind.replaceAll('_', ' '),
        startedAt: item.startedAt,
        markdownOutput: null,
        codeOutput: codeParts.length > 0 ? codeParts.join('\n') : null,
        criteria: [],
        metaBadges,
        href: null,
      })

      bars.push({
        id: `bar:item:${item.id}`,
        laneId: execution.id,
        sourceType: 'item',
        sourceId: item.id,
        title: item.title,
        kind,
        tone: BAR_KIND_META[kind].tone,
        status: item.status,
        startAt: item.startedAt,
        endAt: Math.max(item.startedAt, itemEnd),
        durationSeconds: durationSec ?? 0,
        hatched:
          isOpen ||
          kind === 'waiting' ||
          (kind === 'approval' && WAITING_STATUSES.has(item.status)),
        estimated: isOpen,
        detail: mc?.model ?? item.kind.replaceAll('_', ' '),
        tokensIn: mc?.tokensIn ?? null,
        tokensOut: mc?.tokensOut ?? null,
        tokensCached: mc?.tokensCached ?? null,
        totalTokens,
        costUsd: mc?.costUsd ?? null,
        stepRowId: rowId,
      })
    }

    // Build step rows & bars from matched RunTasks.
    for (const task of laneTasks) {
      const effectiveStatus = task.runAttempt?.status ?? task.status
      const rollup = rollupsByTaskId.get(task.id)
      const startAt =
        task.runAttempt?.startedAt ??
        task.startedAt ??
        rollup?.windowStart ??
        null
      const rawEndAt =
        task.runAttempt?.completedAt ??
        task.completedAt ??
        task.canceledAt ??
        rollup?.windowEnd ??
        null
      const isOpen =
        startAt !== null &&
        rawEndAt === null &&
        (RUNNING_STATUSES.has(effectiveStatus) || laneIsLive)
      const endAt = rawEndAt ?? (isOpen ? now : execution.finishedAt)
      const durationSec =
        rollup && rollup.elapsedMs > 0
          ? rollup.elapsedMs / 1000
          : startAt !== null && endAt !== null
            ? Math.max(0, endAt - startAt)
            : null
      const rowId = `task:${task.id}`

      const totalTokens =
        rollup && (rollup.tokensIn !== null || rollup.tokensOut !== null)
          ? (rollup.tokensIn ?? 0) + (rollup.tokensOut ?? 0)
          : null

      const metaBadges: string[] = []
      if (rollup && rollup.toolCount > 0)
        metaBadges.push(
          `${rollup.toolCount} ${rollup.toolCount === 1 ? 'tool' : 'tools'}`
        )
      if (rollup && rollup.editCount > 0)
        metaBadges.push(
          `${rollup.editCount} ${rollup.editCount === 1 ? 'edit' : 'edits'}`
        )
      if (rollup && rollup.filesTouched > 0)
        metaBadges.push(
          `${rollup.filesTouched} ${rollup.filesTouched === 1 ? 'file' : 'files'}`
        )
      if (totalTokens !== null)
        metaBadges.push(`${formatCompactNumber(totalTokens)} tokens`)
      const costText = formatUsd(rollup?.costUsd ?? null)
      if (costText) metaBadges.push(costText)

      const detailParts = [
        task.blockingReason ? `Blocked: ${task.blockingReason}` : null,
        task.runAttempt?.failureReason ?? null,
        rollup && rollup.toolCount > 0 ? `${rollup.toolCount} tools` : null,
      ].filter(Boolean)

      laneRows.push({
        id: rowId,
        laneId: execution.id,
        sourceType: 'task',
        sourceId: task.id,
        title: task.key ? `${task.key} · ${task.title}` : task.title,
        status: effectiveStatus,
        statusKind: stepStatusKind(effectiveStatus),
        kindLabel: task.taskClass ?? 'task',
        durationSeconds: durationSec,
        detail: detailParts[0] ?? effectiveStatus,
        startedAt: startAt,
        markdownOutput: task.content || task.description || null,
        codeOutput:
          task.runAttempt?.failureReason ?? task.blockingReason ?? null,
        criteria: [],
        metaBadges,
        href: null,
      })

      // Add a timeline bar for this task when runtime items are not already filling this lane.
      if (laneRuntimeItems.length === 0) {
        const barStart = startAt ?? execution.startedAt ?? execution.createdAt
        const barEnd =
          endAt ??
          execution.finishedAt ??
          (laneIsLive ? now : barStart)
        const estimated = startAt === null || rawEndAt === null
        const kind = barKindForTask(task, effectiveStatus)
        bars.push({
          id: `bar:task:${task.id}`,
          laneId: execution.id,
          sourceType: 'task',
          sourceId: task.id,
          title: task.title,
          kind,
          tone: BAR_KIND_META[kind].tone,
          status: effectiveStatus,
          startAt: barStart,
          endAt: Math.max(barStart, barEnd),
          durationSeconds:
            durationSec ?? Math.max(0, Math.max(barStart, barEnd) - barStart),
          hatched:
            estimated ||
            kind === 'waiting' ||
            WAITING_STATUSES.has(effectiveStatus),
          estimated,
          detail: detailParts[0] ?? null,
          tokensIn: rollup?.tokensIn ?? null,
          tokensOut: rollup?.tokensOut ?? null,
          tokensCached: null,
          totalTokens,
          costUsd: rollup?.costUsd ?? null,
          stepRowId: rowId,
        })
      }
    }

    // Build step rows & bars from matched RunSteps.
    for (const step of laneSteps) {
      const startAt = step.startedAt
      const endAt = step.finishedAt
      const durationSec =
        startAt !== null && (endAt !== null || laneIsLive)
          ? Math.max(0, (endAt ?? now) - startAt)
          : null
      const rowId = `step:${step.id}`
      laneRows.push({
        id: rowId,
        laneId: execution.id,
        sourceType: 'step',
        sourceId: step.id,
        title: `${step.position + 1}. ${step.title}`,
        status: step.status,
        statusKind: stepStatusKind(step.status),
        kindLabel: step.kind ?? 'step',
        durationSeconds: durationSec,
        detail: step.status,
        startedAt: startAt,
        markdownOutput:
          [step.objectiveMarkdown, step.descriptionMarkdown]
            .filter(Boolean)
            .join('\n\n') || null,
        codeOutput: null,
        criteria: step.completionCriteria ?? [],
        metaBadges: [],
        href: null,
      })

      if (laneRuntimeItems.length === 0 && laneTasks.length === 0) {
        const barStart = startAt ?? execution.startedAt ?? execution.createdAt
        const barEnd =
          endAt ??
          execution.finishedAt ??
          (laneIsLive ? now : barStart)
        const estimated = startAt === null || endAt === null
        const kind = barKindForStep(step)
        bars.push({
          id: `bar:step:${step.id}`,
          laneId: execution.id,
          sourceType: 'step',
          sourceId: step.id,
          title: step.title,
          kind,
          tone: BAR_KIND_META[kind].tone,
          status: step.status,
          startAt: barStart,
          endAt: Math.max(barStart, barEnd),
          durationSeconds:
            durationSec ?? Math.max(0, Math.max(barStart, barEnd) - barStart),
          hatched: estimated || kind === 'waiting' || kind === 'approval',
          estimated,
          detail: step.key,
          tokensIn: null,
          tokensOut: null,
          tokensCached: null,
          totalTokens: null,
          costUsd: null,
          stepRowId: rowId,
        })
      }
    }

    // Add verification checks executed by this execution.
    for (const check of checks) {
      if (check.executionId !== execution.id) continue
      matchedCheckIds.add(check.id)
      laneRows.push({
        id: `check:${check.id}`,
        laneId: execution.id,
        sourceType: 'check',
        sourceId: check.id,
        title: check.name,
        status: check.status,
        statusKind: stepStatusKind(check.status),
        kindLabel: 'verification',
        durationSeconds: null,
        detail: check.status,
        startedAt: check.createdAt,
        markdownOutput: check.summary || null,
        codeOutput: check.command || null,
        criteria: [],
        metaBadges: [],
        href: null,
      })
    }

    // Add reports submitted by this execution.
    for (const report of reports) {
      if (report.executionId !== execution.id) continue
      const reportStatus = report.result ?? report.status
      laneRows.push({
        id: `report:${report.id}`,
        laneId: execution.id,
        sourceType: 'report',
        sourceId: report.id,
        title: report.title,
        status: reportStatus,
        statusKind: stepStatusKind(reportStatus),
        kindLabel: `${report.kind} report`,
        durationSeconds: null,
        detail: `#${report.sequence} · ${report.status}`,
        startedAt: report.submittedAt ?? report.createdAt,
        markdownOutput: report.summary || null,
        codeOutput: null,
        criteria: [],
        metaBadges: [],
        href: `/reports/runs/${encodeURIComponent(report.id)}`,
      })
    }

    // Add execution-level usage from runtime items or task rollups.
    const runtimeUsage = sumRuntimeUsage(laneRuntimeItems)
    const laneRollups = taskRollups.filter(
      (rollup) =>
        rollup.executionId === execution.id ||
        laneTasks.some((task) => task.id === rollup.taskId)
    )
    const rollupUsage = sumRollupUsage(laneRollups)

    const laneTokensIn = runtimeUsage.hasUsage
      ? runtimeUsage.tokensIn
      : rollupUsage.hasUsage
        ? rollupUsage.tokensIn
        : null
    const laneTokensOut = runtimeUsage.hasUsage
      ? runtimeUsage.tokensOut
      : rollupUsage.hasUsage
        ? rollupUsage.tokensOut
        : null
    const laneTokensCached = runtimeUsage.hasUsage
      ? runtimeUsage.tokensCached
      : null
    const laneTotalTokens =
      laneTokensIn !== null || laneTokensOut !== null
        ? (laneTokensIn ?? 0) + (laneTokensOut ?? 0)
        : null
    const laneCostUsd = runtimeUsage.costUsd ?? rollupUsage.costUsd

    // If an execution had a queue wait before starting, show a hatched waiting bar.
    if (
      execution.startedAt !== null &&
      execution.startedAt - execution.createdAt >= 2
    ) {
      bars.unshift({
        id: `bar:wait-queue:${execution.id}`,
        laneId: execution.id,
        sourceType: 'wait',
        sourceId: execution.id,
        title: 'Queued',
        kind: 'waiting',
        tone: 'neutral',
        status: 'queued',
        startAt: execution.createdAt,
        endAt: execution.startedAt,
        durationSeconds: execution.startedAt - execution.createdAt,
        hatched: true,
        estimated: false,
        detail: 'Waiting to start',
        tokensIn: null,
        tokensOut: null,
        tokensCached: null,
        totalTokens: null,
        costUsd: null,
        stepRowId: null,
      })
    }

    // If no task/step/item bars exist for this execution, show the execution's own span.
    const hasWorkBar = bars.some((bar) => bar.sourceType !== 'wait')
    if (!hasWorkBar) {
      const execStart = execution.startedAt ?? execution.createdAt
      const execEnd =
        execution.finishedAt ?? (laneIsLive ? now : execStart)
      const kind = barKindForExecution(execution)
      const isEstimated =
        execution.startedAt === null || execution.finishedAt === null
      const barTitle = brief?.title ?? roleLabel
      bars.push({
        id: `bar:exec:${execution.id}`,
        laneId: execution.id,
        sourceType: 'execution',
        sourceId: execution.id,
        title: barTitle,
        kind,
        tone: BAR_KIND_META[kind].tone,
        status: execution.status,
        startAt: execStart,
        endAt: Math.max(execStart, execEnd),
        durationSeconds: Math.max(0, Math.max(execStart, execEnd) - execStart),
        hatched: isEstimated || kind === 'waiting',
        estimated: isEstimated,
        detail:
          execution.terminationReason ??
          execution.reportSummary ??
          `${attribution.harness.name} · ${attribution.model.name}`,
        tokensIn: laneTokensIn,
        tokensOut: laneTokensOut,
        tokensCached: laneTokensCached,
        totalTokens: laneTotalTokens,
        costUsd: laneCostUsd,
        stepRowId: laneRows[0]?.id ?? null,
      })
    }

    // If this execution has a reportSummary/reportMarkdown and no other rows, include it as an expandable row.
    if (
      laneRows.length === 0 &&
      (execution.reportSummary ||
        execution.reportMarkdown ||
        execution.terminationReason ||
        brief)
    ) {
      laneRows.push({
        id: `exec:${execution.id}`,
        laneId: execution.id,
        sourceType: 'step',
        sourceId: execution.id,
        title: brief?.title ?? `${roleLabel} execution`,
        status: execution.status,
        statusKind: stepStatusKind(execution.status),
        kindLabel: roleLabel.toLowerCase(),
        durationSeconds:
          execution.startedAt !== null
            ? Math.max(
                0,
                (execution.finishedAt ?? (laneIsLive ? now : execution.startedAt)) -
                  execution.startedAt
              )
            : null,
        detail: execution.terminationReason ?? execution.status,
        startedAt: execution.startedAt,
        markdownOutput:
          execution.reportMarkdown ??
          execution.reportSummary ??
          brief?.bodyMarkdown ??
          null,
        codeOutput: execution.terminationReason ?? null,
        criteria: [],
        metaBadges: [],
        href: null,
      })
    }

    const laneStart =
      execution.startedAt ??
      (bars.length > 0 ? Math.min(...bars.map((b) => b.startAt)) : null)
    const laneEnd =
      execution.finishedAt ??
      (laneIsLive
        ? now
        : bars.length > 0
          ? Math.max(...bars.map((b) => b.endAt))
          : null)
    const laneDuration =
      laneStart !== null && laneEnd !== null
        ? Math.max(0, laneEnd - laneStart)
        : null

    stepRowsByLane[execution.id] = laneRows
    lanes.push({
      id: execution.id,
      execution,
      parentExecutionId: execution.parentExecutionId,
      name,
      roleLabel,
      harnessName: attribution.harness.name,
      harnessIconKey: attribution.harness.iconKey,
      modelName: attribution.model.name,
      modelIconKey: attribution.model.iconKey,
      reasoningEffort: attribution.reasoningEffort,
      routeName: attribution.route.name,
      tone: laneToneForRole(execution.role, laneIndex),
      status: execution.status,
      isLive: laneIsLive,
      startAt: laneStart,
      endAt: laneEnd,
      durationSeconds: laneDuration,
      bars: bars.sort((a, b) => a.startAt - b.startAt || a.id.localeCompare(b.id)),
      tokensIn: laneTokensIn,
      tokensOut: laneTokensOut,
      tokensCached: laneTokensCached,
      totalTokens: laneTotalTokens,
      costUsd: laneCostUsd,
    })
  }

  // If the orchestrator/root lane has only a fallback execution span (no runtime
  // items and no directly linked tasks/steps), project unassigned timed RunTasks
  // or RunSteps onto it so orchestrator-level steps appear as real bars and
  // leave natural gaps for delegated worker wait spans.
  if (lanes.length > 0) {
    const rootLane = lanes[0]!
    const hasOnlyFallbackWork =
      rootLane.bars.every(
        (bar) => bar.sourceType === 'wait' || bar.sourceType === 'execution'
      ) && rootLane.bars.some((bar) => bar.sourceType === 'execution')

    if (hasOnlyFallbackWork) {
      const rootBars: TimelineBar[] = []
      const unassignedTimedTasks = [...tasks]
        .filter((task) => !matchedTaskIds.has(task.id))
        .sort((a, b) => a.position - b.position)
        .filter(
          (task) =>
            (task.runAttempt?.startedAt ??
              task.startedAt ??
              rollupsByTaskId.get(task.id)?.windowStart ??
              null) !== null
        )

      if (unassignedTimedTasks.length > 0) {
        for (const task of unassignedTimedTasks) {
          const effectiveStatus = task.runAttempt?.status ?? task.status
          const rollup = rollupsByTaskId.get(task.id)
          const startAt =
            task.runAttempt?.startedAt ??
            task.startedAt ??
            rollup?.windowStart ??
            rootLane.startAt ??
            rootLane.execution.createdAt
          const rawEndAt =
            task.runAttempt?.completedAt ??
            task.completedAt ??
            task.canceledAt ??
            rollup?.windowEnd ??
            null
          const isOpen =
            rawEndAt === null &&
            (RUNNING_STATUSES.has(effectiveStatus) || rootLane.isLive)
          const endAt =
            rawEndAt ??
            (isOpen ? now : rootLane.execution.finishedAt ?? startAt)
          const estimated = rawEndAt === null
          const durationSec =
            rollup && rollup.elapsedMs > 0
              ? rollup.elapsedMs / 1000
              : Math.max(0, Math.max(startAt, endAt) - startAt)
          const totalTokens =
            rollup && (rollup.tokensIn !== null || rollup.tokensOut !== null)
              ? (rollup.tokensIn ?? 0) + (rollup.tokensOut ?? 0)
              : null
          const kind = barKindForTask(task, effectiveStatus)
          rootBars.push({
            id: `bar:task:${task.id}`,
            laneId: rootLane.id,
            sourceType: 'task',
            sourceId: task.id,
            title: task.title,
            kind,
            tone: BAR_KIND_META[kind].tone,
            status: effectiveStatus,
            startAt,
            endAt: Math.max(startAt, endAt),
            durationSeconds: durationSec,
            hatched:
              estimated ||
              kind === 'waiting' ||
              WAITING_STATUSES.has(effectiveStatus),
            estimated,
            detail:
              task.blockingReason ??
              task.runAttempt?.failureReason ??
              (rollup && rollup.toolCount > 0 ? `${rollup.toolCount} tools` : null),
            tokensIn: rollup?.tokensIn ?? null,
            tokensOut: rollup?.tokensOut ?? null,
            tokensCached: null,
            totalTokens,
            costUsd: rollup?.costUsd ?? null,
            stepRowId: `task:${task.id}`,
          })
        }
      } else {
        const unassignedTimedSteps = [...steps]
          .filter(
            (step) => !matchedStepIds.has(step.id) && step.startedAt !== null
          )
          .sort((a, b) => a.position - b.position)

        for (const step of unassignedTimedSteps) {
          const startAt = step.startedAt!
          const rawEndAt = step.finishedAt
          const endAt =
            rawEndAt ??
            (rootLane.isLive ? now : rootLane.execution.finishedAt ?? startAt)
          const estimated = rawEndAt === null
          const kind = barKindForStep(step)
          rootBars.push({
            id: `bar:step:${step.id}`,
            laneId: rootLane.id,
            sourceType: 'step',
            sourceId: step.id,
            title: step.title,
            kind,
            tone: BAR_KIND_META[kind].tone,
            status: step.status,
            startAt,
            endAt: Math.max(startAt, endAt),
            durationSeconds: Math.max(0, Math.max(startAt, endAt) - startAt),
            hatched: estimated || kind === 'waiting' || kind === 'approval',
            estimated,
            detail: step.key,
            tokensIn: null,
            tokensOut: null,
            tokensCached: null,
            totalTokens: null,
            costUsd: null,
            stepRowId: `step:${step.id}`,
          })
        }
      }

      if (rootBars.length > 0) {
        rootLane.bars = [
          ...rootLane.bars.filter((bar) => bar.sourceType !== 'execution'),
          ...rootBars,
        ].sort((a, b) => a.startAt - b.startAt || a.id.localeCompare(b.id))
      }
    }
  }

  // Add Run-level declared wait band on the orchestrator/root lane when present.
  if (run?.declaredWait && lanes.length > 0) {
    const rootLane = lanes[0]!
    const waitStart = Math.min(now, run.declaredWait.expectedUntil)
    const waitEnd = Math.max(now, run.declaredWait.expectedUntil)
    rootLane.bars.push({
      id: `bar:declared-wait:${run.id}`,
      laneId: rootLane.id,
      sourceType: 'wait',
      sourceId: run.id,
      title: 'Waiting',
      kind: 'waiting',
      tone: 'warning',
      status: 'waiting',
      startAt: waitStart,
      endAt: waitEnd,
      durationSeconds: Math.max(0, waitEnd - waitStart),
      hatched: true,
      estimated: true,
      detail: run.declaredWait.reason,
      tokensIn: null,
      tokensOut: null,
      tokensCached: null,
      totalTokens: null,
      costUsd: null,
      stepRowId: null,
    })
  }

  // Add hatched waiting bars on parent lanes when children run in gaps between the parent's own bars.
  for (const lane of lanes) {
    const children = lanes.filter((other) => other.parentExecutionId === lane.id)
    if (children.length === 0) continue
    const childStarts = children
      .map((c) => c.startAt)
      .filter((t): t is number => t !== null)
    const childEnds = children
      .map((c) => c.endAt)
      .filter((t): t is number => t !== null)
    if (childStarts.length === 0 || childEnds.length === 0) continue
    const minChild = Math.min(...childStarts)
    const maxChild = Math.max(...childEnds)
    // Only synthesize a waiting bar if the parent has distinct bars outside [minChild, maxChild]
    // and no active bar covering the child delegation window.
    const coveredByParentBar = lane.bars.some(
      (b) => b.sourceType !== 'wait' && b.startAt <= minChild && b.endAt >= maxChild
    )
    if (!coveredByParentBar && maxChild > minChild) {
      const gapStart = minChild
      const gapEnd = maxChild
      const overlapsParentWork = lane.bars.some(
        (b) => b.sourceType !== 'wait' && b.startAt < gapEnd && b.endAt > gapStart
      )
      if (!overlapsParentWork) {
        lane.bars.push({
          id: `bar:wait-children:${lane.id}`,
          laneId: lane.id,
          sourceType: 'wait',
          sourceId: lane.id,
          title: 'Waiting on workers',
          kind: 'waiting',
          tone: 'neutral',
          status: 'waiting',
          startAt: gapStart,
          endAt: gapEnd,
          durationSeconds: gapEnd - gapStart,
          hatched: true,
          estimated: false,
          detail: `${children.length} delegated ${children.length === 1 ? 'agent' : 'agents'}`,
          tokensIn: null,
          tokensOut: null,
          tokensCached: null,
          totalTokens: null,
          costUsd: null,
          stepRowId: null,
        })
        lane.bars.sort((a, b) => a.startAt - b.startAt || a.id.localeCompare(b.id))
      }
    }
  }

  // Collect unmatched RunSteps, RunTasks, and Verification checks.
  for (const step of [...steps].sort((a, b) => a.position - b.position)) {
    if (matchedStepIds.has(step.id)) continue
    const durationSec =
      step.startedAt !== null && step.finishedAt !== null
        ? Math.max(0, step.finishedAt - step.startedAt)
        : null
    unassignedRows.push({
      id: `step:${step.id}`,
      laneId: null,
      sourceType: 'step',
      sourceId: step.id,
      title: `${step.position + 1}. ${step.title}`,
      status: step.status,
      statusKind: stepStatusKind(step.status),
      kindLabel: step.kind ?? 'step',
      durationSeconds: durationSec,
      detail: step.status,
      startedAt: step.startedAt,
      markdownOutput:
        [step.objectiveMarkdown, step.descriptionMarkdown]
          .filter(Boolean)
          .join('\n\n') || null,
      codeOutput: null,
      criteria: step.completionCriteria ?? [],
      metaBadges: [],
      href: null,
    })
  }

  for (const task of [...tasks].sort((a, b) => a.position - b.position)) {
    if (matchedTaskIds.has(task.id)) continue
    const effectiveStatus = task.runAttempt?.status ?? task.status
    const rollup = rollupsByTaskId.get(task.id)
    const startAt =
      task.runAttempt?.startedAt ?? task.startedAt ?? rollup?.windowStart ?? null
    const endAt =
      task.runAttempt?.completedAt ??
      task.completedAt ??
      task.canceledAt ??
      rollup?.windowEnd ??
      null
    const durationSec =
      rollup && rollup.elapsedMs > 0
        ? rollup.elapsedMs / 1000
        : startAt !== null && endAt !== null
          ? Math.max(0, endAt - startAt)
          : null
    unassignedRows.push({
      id: `task:${task.id}`,
      laneId: null,
      sourceType: 'task',
      sourceId: task.id,
      title: task.key ? `${task.key} · ${task.title}` : task.title,
      status: effectiveStatus,
      statusKind: stepStatusKind(effectiveStatus),
      kindLabel: task.taskClass ?? 'task',
      durationSeconds: durationSec,
      detail: task.blockingReason ?? effectiveStatus,
      startedAt: startAt,
      markdownOutput: task.content || task.description || null,
      codeOutput: task.runAttempt?.failureReason ?? task.blockingReason ?? null,
      criteria: [],
      metaBadges: [],
      href: null,
    })
  }

  for (const check of checks) {
    if (matchedCheckIds.has(check.id)) continue
    unassignedRows.push({
      id: `check:${check.id}`,
      laneId: null,
      sourceType: 'check',
      sourceId: check.id,
      title: check.name,
      status: check.status,
      statusKind: stepStatusKind(check.status),
      kindLabel: 'verification',
      durationSeconds: null,
      detail: check.status,
      startedAt: check.createdAt,
      markdownOutput: check.summary || null,
      codeOutput: check.command || null,
      criteria: [],
      metaBadges: [],
      href: null,
    })
  }

  // Compute global timeline domain [domainStart, domainEnd].
  const startCandidates: number[] = []
  const endCandidates: number[] = []
  if (run?.startedAt !== null && run?.startedAt !== undefined)
    startCandidates.push(run.startedAt)
  if (run?.completedAt !== null && run?.completedAt !== undefined)
    endCandidates.push(run.completedAt)
  for (const lane of lanes) {
    if (lane.startAt !== null) startCandidates.push(lane.startAt)
    if (lane.endAt !== null) endCandidates.push(lane.endAt)
    for (const bar of lane.bars) {
      startCandidates.push(bar.startAt)
      endCandidates.push(bar.endAt)
    }
  }
  const domainStart =
    startCandidates.length > 0
      ? Math.min(...startCandidates)
      : (run?.createdAt ?? now)
  if (isLive) endCandidates.push(now)
  const rawEnd =
    endCandidates.length > 0 ? Math.max(...endCandidates) : domainStart + 1
  const domainEnd = Math.max(domainStart + 1, rawEnd)
  const totalDurationSeconds = Math.max(1, domainEnd - domainStart)
  const ticks = computeTicks(totalDurationSeconds)
  const nowPercent = isLive
    ? Math.min(100, Math.max(0, ((now - domainStart) / totalDurationSeconds) * 100))
    : null

  // Compute Run-level token and cost totals from usageSummary first, falling back to lanes/rollups.
  const summaryTotals = summarizeUsageTotals(usageSummary, [])
  let totalTokens = summaryTotals.totalTokens
  let totalCostUsd = summaryTotals.totalCostUsd
  const costCurrency = summaryTotals.costCurrency
  let costBasis: CostBasis = summaryTotals.costBasis
  const unpricedObservations = summaryTotals.unpricedObservations

  if (totalTokens === null && totalCostUsd === null) {
    const laneTokenSum = lanes.reduce(
      (sum, l) => sum + (l.totalTokens ?? 0),
      0
    )
    const hasAnyLaneTokens = lanes.some((l) => l.totalTokens !== null)
    if (hasAnyLaneTokens) totalTokens = laneTokenSum
    const hasAnyLaneCost = lanes.some((l) => l.costUsd !== null)
    if (hasAnyLaneCost) {
      totalCostUsd = lanes.reduce((sum, l) => sum + (l.costUsd ?? 0), 0)
      costBasis = 'reported'
    }
  }

  // Active legend kinds (ordered cleanly).
  const presentKinds = new Set<TimelineBarKind>()
  let hasHatched = false
  for (const lane of lanes) {
    for (const bar of lane.bars) {
      presentKinds.add(bar.kind)
      if (bar.hatched) hasHatched = true
    }
  }
  const legendOrder: TimelineBarKind[] = [
    'thinking',
    'work',
    'delegation',
    'verification',
    'approval',
    'failed',
    'waiting',
  ]
  const legendKinds = legendOrder.filter(
    (kind) => presentKinds.has(kind) || (kind === 'waiting' && hasHatched)
  )

  // Screen-reader table rows for `<SrTable>`.
  const srTableRows: string[][] = []
  for (const lane of lanes) {
    const harnessModel = `${lane.harnessName} · ${lane.modelName}`
    if (lane.bars.length === 0) {
      srTableRows.push([
        lane.name,
        harnessModel,
        'Execution',
        lane.roleLabel,
        lane.status,
        lane.startAt !== null
          ? formatTimelineDuration(Math.max(0, lane.startAt - domainStart))
          : '—',
        formatTimelineDuration(lane.durationSeconds),
        lane.totalTokens !== null ? formatCompactNumber(lane.totalTokens) : '—',
        formatUsd(lane.costUsd) ?? '—',
      ])
    } else {
      for (const bar of lane.bars) {
        srTableRows.push([
          lane.name,
          harnessModel,
          bar.title,
          BAR_KIND_META[bar.kind].label,
          bar.estimated ? `${bar.status} (estimated)` : bar.status,
          formatTimelineDuration(Math.max(0, bar.startAt - domainStart)),
          formatTimelineDuration(bar.durationSeconds),
          bar.totalTokens !== null ? formatCompactNumber(bar.totalTokens) : '—',
          formatUsd(bar.costUsd) ?? '—',
        ])
      }
    }
  }

  const openDecisions = decisions.filter((d) => d.status === 'proposed')

  return {
    isLive,
    now,
    domainStart,
    domainEnd,
    totalDurationSeconds,
    ticks,
    nowPercent,
    lanes,
    stepRowsByLane,
    unassignedRows,
    openDecisions,
    allDecisions: [...decisions],
    totalTokens,
    totalCostUsd,
    costCurrency,
    costBasis,
    unpricedObservations,
    legendKinds,
    srTableRows,
  }
}

/**
 * Resolve the Usage card breakdown for the currently selected lane (or Run).
 * Uses execution-scoped runtime/rollup usage when available; otherwise displays
 * Run-level `usage.summary` clearly scoped as "Run usage". Never invents numbers.
 */
export function buildUsageBreakdown({
  selectedLane,
  runtimeTimeline,
  taskRollups = [],
  usageSummary = null,
}: {
  selectedLane: TimelineLane | null
  runtimeTimeline?: ExecutionTimelineContract | null
  taskRollups?: readonly TaskRollupContract[]
  usageSummary?: UsageSummary | null
}): UsageBreakdown {
  const modelKey =
    selectedLane?.execution.canonicalModelKey ??
    selectedLane?.execution.modelKey ??
    null
  const rawModelIdentifier = selectedLane?.execution.rawModelIdentifier ?? null
  const modelName = selectedLane?.modelName ?? 'Run models'
  const modelIconKey = selectedLane?.modelIconKey
  const harnessName = selectedLane?.harnessName ?? null
  const harnessIconKey = selectedLane?.harnessIconKey ?? null
  const reasoningEffort = selectedLane?.reasoningEffort ?? null
  const routeName = selectedLane?.routeName ?? null
  const statusLabel = selectedLane?.status ?? null

  // 1. Execution-level runtime model calls (most accurate per-execution breakdown).
  const items = timelineItemsForExecution(runtimeTimeline ?? undefined)
  const runtimeUsage = sumRuntimeUsage(items)
  if (selectedLane && runtimeUsage.hasUsage) {
    const executionTokens = runtimeUsage.tokensIn + runtimeUsage.tokensOut
    return {
      scope: 'execution',
      scopeLabel: 'Execution usage',
      modelKey,
      rawModelIdentifier,
      modelName,
      modelIconKey,
      harnessName,
      harnessIconKey,
      reasoningEffort,
      routeName,
      statusLabel,
      inputTokens: runtimeUsage.tokensIn,
      cachedInputTokens: runtimeUsage.tokensCached,
      cacheWriteTokens: 0,
      outputTokens: runtimeUsage.tokensOut,
      reasoningTokens: 0,
      totalTokens: executionTokens,
      costUsd: runtimeUsage.costUsd,
      currency: 'USD',
      costBasis: runtimeUsage.costUsd !== null ? 'reported' : 'unknown',
      unpricedObservations: 0,
      cacheHitRate:
        runtimeUsage.tokensIn > 0
          ? runtimeUsage.tokensCached / runtimeUsage.tokensIn
          : null,
      cacheSavings: null,
      hasUsage: executionTokens > 0,
      latencyMs: runtimeUsage.latencyMs,
      modelGroups: [],
    }
  }

  // 2. Execution-level task rollups (when runtime timeline was not fetched for this lane).
  if (selectedLane) {
    const laneRollups = taskRollups.filter(
      (rollup) => rollup.executionId === selectedLane.id
    )
    const rollupUsage = sumRollupUsage(laneRollups)
    if (rollupUsage.hasUsage) {
      const rollupTokens = rollupUsage.tokensIn + rollupUsage.tokensOut
      return {
        scope: 'execution',
        scopeLabel: 'Execution usage (task rollups)',
        modelKey,
        rawModelIdentifier,
        modelName,
        modelIconKey,
        harnessName,
        harnessIconKey,
        reasoningEffort,
        routeName,
        statusLabel,
        inputTokens: rollupUsage.tokensIn,
        cachedInputTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: rollupUsage.tokensOut,
        reasoningTokens: 0,
        totalTokens: rollupTokens,
        costUsd: rollupUsage.costUsd,
        currency: 'USD',
        costBasis: rollupUsage.costUsd !== null ? 'reported' : 'unknown',
        unpricedObservations: 0,
        cacheHitRate: null,
        cacheSavings: null,
        hasUsage: rollupTokens > 0,
        latencyMs: null,
        modelGroups: [],
      }
    }
  }

  // 3. Run-level usage summary from `projects.delivery.usage.summary`.
  if (usageSummary && usageSummary.groups.length > 0) {
    let inputTokens = 0
    let cachedInputTokens = 0
    let cacheWriteTokens = 0
    let outputTokens = 0
    let reasoningTokens = 0
    let costSum = 0
    let hasPriced = false
    let unpricedObservations = 0
    let cacheSavingsSum = 0
    let hasCacheSavings = false
    const currencies = new Set<string>()
    const modelGroups: UsageModelGroup[] = []

    for (const group of usageSummary.groups) {
      inputTokens += group.inputTokens
      cachedInputTokens += group.cachedInputTokens
      cacheWriteTokens += group.cacheWriteTokens
      outputTokens += group.outputTokens
      reasoningTokens += group.reasoningTokens
      unpricedObservations += group.unpricedObservations
      if (group.cost !== null && group.currency) {
        costSum += group.cost
        currencies.add(group.currency)
        hasPriced = true
      }
      if (group.cacheSavings !== null) {
        cacheSavingsSum += group.cacheSavings
        hasCacheSavings = true
      }
      modelGroups.push({
        key: group.key,
        inputTokens: group.inputTokens,
        cachedInputTokens: group.cachedInputTokens,
        cacheWriteTokens: group.cacheWriteTokens,
        outputTokens: group.outputTokens,
        reasoningTokens: group.reasoningTokens,
        cost: group.cost,
        costBasis: group.costBasis,
        currency: group.currency,
        unpricedObservations: group.unpricedObservations,
        cacheHitRate: group.cacheHitRate,
        cacheSavings: group.cacheSavings,
      })
    }

    const runTokens = totalTokens({ inputTokens, outputTokens })
    const singleCurrency = currencies.size === 1
    const costBasis = combineGroupCostBasis(
      usageSummary.groups,
      hasPriced && singleCurrency
    )

    return {
      scope: 'run',
      scopeLabel: 'Run usage',
      modelKey:
        modelKey ??
        (modelGroups.length === 1 && modelGroups[0]!.key !== 'unknown'
          ? modelGroups[0]!.key
          : null),
      rawModelIdentifier,
      modelName:
        selectedLane?.modelName ??
        (modelGroups.length === 1 ? modelGroups[0]!.key : 'All models'),
      modelIconKey,
      harnessName,
      harnessIconKey,
      reasoningEffort,
      routeName,
      statusLabel,
      inputTokens,
      cachedInputTokens,
      cacheWriteTokens,
      outputTokens,
      reasoningTokens,
      totalTokens: runTokens,
      costUsd:
        hasPriced && singleCurrency && costBasis !== 'unknown' ? costSum : null,
      currency: singleCurrency ? [...currencies][0]! : 'USD',
      costBasis,
      unpricedObservations,
      cacheHitRate: inputTokens > 0 ? cachedInputTokens / inputTokens : null,
      cacheSavings: hasCacheSavings && singleCurrency ? cacheSavingsSum : null,
      hasUsage: runTokens > 0,
      latencyMs: null,
      modelGroups,
    }
  }

  // 4. Honest empty usage state (zero invented numbers).
  return {
    scope: selectedLane ? 'execution' : 'run',
    scopeLabel: selectedLane ? 'Execution usage' : 'Run usage',
    modelKey,
    rawModelIdentifier,
    modelName,
    modelIconKey,
    harnessName,
    harnessIconKey,
    reasoningEffort,
    routeName,
    statusLabel,
    inputTokens: 0,
    cachedInputTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
    totalTokens: 0,
    costUsd: null,
    currency: 'USD',
    costBasis: 'unknown',
    unpricedObservations: 0,
    cacheHitRate: null,
    cacheSavings: null,
    hasUsage: false,
    latencyMs: null,
    modelGroups: [],
  }
}
