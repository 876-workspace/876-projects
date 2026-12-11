import { runsProjectLabel } from './runs-project-label'
import {
  agentSessionState,
  cleanWorkName,
  resolveWorkName,
  type AgentSession,
  type FleetStatus,
  type UsageSummary,
  type UsageSummaryQuery,
} from '@876/projects/contracts'
import { resolveAiIdentity } from '@876/projects/shared/ai-branding/identity'
import { resolveBrandIcon } from '@876/projects/shared/ai-branding/resolver'

import type { ToneName } from '@/design-system/primitives/tone'
import { formatTimelineDuration } from './timeline/timeline-model'

export type RunsGridColumnKey =
  | 'agent'
  | 'status'
  | 'issue'
  | 'project'
  | 'started'
  | 'duration'
  | 'cost'
  | 'tokens'
  | 'owner'
  | 'tasks'

export type RunsGridColumnOption = {
  key: RunsGridColumnKey
  label: string
  defaultVisible: boolean
}

export const RUNS_GRID_COLUMNS: readonly RunsGridColumnOption[] = [
  { key: 'agent', label: 'Agent', defaultVisible: true },
  { key: 'status', label: 'Status', defaultVisible: true },
  { key: 'issue', label: 'Issue', defaultVisible: true },
  { key: 'project', label: 'Project', defaultVisible: true },
  { key: 'started', label: 'Started', defaultVisible: true },
  { key: 'duration', label: 'Duration', defaultVisible: true },
  { key: 'cost', label: 'Cost', defaultVisible: true },
  { key: 'tokens', label: 'Tokens', defaultVisible: true },
  { key: 'owner', label: 'Owner', defaultVisible: true },
  { key: 'tasks', label: 'Tasks', defaultVisible: false },
] as const

export type RunsGridGroupBy =
  | 'none'
  | 'status'
  | 'project'
  | 'harness'
  | 'machine'
  | 'owner'

export const RUNS_GRID_GROUP_OPTIONS: readonly {
  value: RunsGridGroupBy
  label: string
}[] = [
  { value: 'none', label: 'No grouping' },
  { value: 'status', label: 'Status' },
  { value: 'project', label: 'Project' },
  { value: 'harness', label: 'Agent' },
  { value: 'machine', label: 'Machine' },
  { value: 'owner', label: 'Owner' },
] as const

export type RunsGridSortKey =
  | 'started-desc'
  | 'started-asc'
  | 'duration-desc'
  | 'duration-asc'
  | 'cost-desc'
  | 'tokens-desc'
  | 'title-asc'
  | 'status-asc'

export const RUNS_GRID_SORT_OPTIONS: readonly {
  value: RunsGridSortKey
  label: string
}[] = [
  { value: 'started-desc', label: 'Started (newest)' },
  { value: 'started-asc', label: 'Started (oldest)' },
  { value: 'duration-desc', label: 'Duration (longest)' },
  { value: 'duration-asc', label: 'Duration (shortest)' },
  { value: 'cost-desc', label: 'Cost (highest)' },
  { value: 'tokens-desc', label: 'Tokens (highest)' },
  { value: 'title-asc', label: 'Run (A–Z)' },
  { value: 'status-asc', label: 'Status' },
] as const

export type RunUsageTotals = {
  totalTokens: number | null
  estimatedCost: number | null
  currency: string | null
}

export type RunsGridRow = {
  id: string
  runId: string
  href: string
  title: string
  issueKey: string | null
  issueHref: string | null
  projectId: string
  projectLabel: string
  harnessKey: string
  harnessLabel: string
  harnessIconKey: string | null
  modelKey: string | null
  rawModelIdentifier: string | null
  modelLabel: string | null
  modelIconKey: string | null
  reasoningEffort: string | null
  agentChipLabel: string
  workerCount: number
  statusKey: string
  statusLabel: string
  statusTone: ToneName
  startedAtMs: number | null
  startedAtUnix: number | null
  durationSeconds: number | null
  isLive: boolean
  costAmount: number | null
  costCurrency: string | null
  totalTokens: number | null
  ownerId: string | null
  ownerLabel: string | null
  machineId: string | null
  machineLabel: string | null
  tasksDone: number
  tasksTotal: number
  session: AgentSession
}

export type RunsGridFooterStats = {
  recordCount: number
  durationCount: number
  averageDurationSeconds: number | null
  costCount: number
  sumCostAmount: number | null
  costCurrency: string | null
  mixedCurrencies: boolean
  tokensCount: number
  sumTokens: number | null
  tasksDoneSum: number
  tasksTotalSum: number
  hasTasks: boolean
}

const GENERIC_TITLE = /^(untitled work|untitled)$/i
const GENERIC_MODEL =
  /^(general[-\s]?purpose|default|unknown|agent|subagent|orchestrator|explore|worker|agent session|.* session)$/i

function countDescendants(session: AgentSession): number {
  let count = 0
  for (const child of session.children ?? []) {
    count += 1 + countDescendants(child)
  }
  return count
}

function resolveRunTitle(
  session: AgentSession,
  projectName: string | undefined,
  workerCount: number
): string {
  const tasks = [...(session.tasks ?? [])].sort(
    (a, b) => a.position - b.position
  )
  const resolved = resolveWorkName({
    isRoot:
      session.parentId === null || session.identity.role === 'orchestrator',
    sessionTitle: session.title,
    briefTitle: session.assignment?.brief?.title,
    taskTitle: session.assignment?.task?.title,
    currentTask: session.currentTask,
    pendingTask: tasks.find((task) => task.status === 'pending')?.title,
    doneTask: tasks.findLast((task) => task.status === 'done')?.title,
    role: session.identity.role,
    reserved: [session.identity.model.value, session.identity.harness.value],
  })
  const fallback = GENERIC_TITLE.test(resolved.trim())
    ? cleanWorkName(session.assignment?.brief?.title) ||
      cleanWorkName(session.assignment?.task?.title) ||
      session.issueKey ||
      projectName?.trim() ||
      'Agent run'
    : resolved
  const goalName =
    session.identity.role === 'orchestrator' || workerCount > 0
      ? session.goalName?.trim()
      : null
  return goalName || fallback
}

function resolveRunStatus(
  session: AgentSession,
  now: number
): { key: string; label: string; tone: ToneName; isLive: boolean } {
  const aged = agentSessionState(session, now * 1000)
  const isEnded = Boolean(session.outcome) || session.state === 'ended' || aged === 'ended'

  if (isEnded) {
    switch (session.outcome) {
      case 'completed':
        return {
          key: 'completed',
          label: 'Completed',
          tone: 'positive',
          isLive: false,
        }
      case 'failed':
        return {
          key: 'failed',
          label: 'Failed',
          tone: 'negative',
          isLive: false,
        }
      case 'handed_off':
        return {
          key: 'handed_off',
          label: 'Handed off',
          tone: 'warning',
          isLive: false,
        }
      case 'cancelled':
        return {
          key: 'cancelled',
          label: 'Cancelled',
          tone: 'neutral',
          isLive: false,
        }
      default:
        return { key: 'ended', label: 'Ended', tone: 'neutral', isLive: false }
    }
  }

  if (session.processStatus === 'pending') {
    return { key: 'queued', label: 'Queued', tone: 'neutral', isLive: true }
  }
  if (session.stage === 'blocked') {
    return { key: 'blocked', label: 'Blocked', tone: 'negative', isLive: true }
  }
  if (aged === 'stalled') {
    return { key: 'stalled', label: 'Stalled', tone: 'negative', isLive: true }
  }
  if (session.stage === 'waiting') {
    return { key: 'waiting', label: 'Waiting', tone: 'warning', isLive: true }
  }
  if (aged === 'idle') {
    return { key: 'idle', label: 'Idle', tone: 'warning', isLive: true }
  }

  switch (session.stage) {
    case 'planning':
      return { key: 'planning', label: 'Planning', tone: 'info', isLive: true }
    case 'verifying':
      return {
        key: 'verifying',
        label: 'Verifying',
        tone: 'info',
        isLive: true,
      }
    case 'reviewing':
      return {
        key: 'reviewing',
        label: 'Reviewing',
        tone: 'info',
        isLive: true,
      }
    default:
      return {
        key: 'in-progress',
        label: 'In progress',
        tone: 'info',
        isLive: true,
      }
  }
}

function sumRuntimeTokens(session: AgentSession): number | null {
  let total = 0
  let seen = false
  function visit(entry: AgentSession) {
    const tokens = entry.runtimeSummary?.tokens
    if (tokens) {
      const subtotal =
        (Number.isFinite(tokens.in) ? tokens.in : 0) +
        (Number.isFinite(tokens.out) ? tokens.out : 0) +
        (Number.isFinite(tokens.cached) ? tokens.cached : 0)
      if (subtotal > 0) {
        total += subtotal
        seen = true
      }
    }
    for (const child of entry.children ?? []) visit(child)
  }
  visit(session)
  return seen ? total : null
}

/** Builds a valid `usage.summary` query grouped by run within the 366-day API limit. */
export function buildRunsUsageQuery(
  nowUnixSeconds: number,
  lookbackDays = 90
): UsageSummaryQuery {
  const clampedDays = Math.min(Math.max(1, Math.floor(lookbackDays)), 364)
  const untilMs = nowUnixSeconds * 1000
  const sinceMs = untilMs - clampedDays * 86_400_000
  const since = new Date(sinceMs).toISOString().slice(0, 10)
  const until = new Date(untilMs).toISOString().slice(0, 10)
  return {
    since: since <= until ? since : until,
    until,
    groupBy: 'run',
  }
}

/** Extracts per-run token and cost totals from `projects.delivery.usage.summary` (`groupBy: 'run'`). */
export function buildRunUsageByRunId(
  summary: UsageSummary | null | undefined
): Record<string, RunUsageTotals> {
  if (!summary) return {}
  const map: Record<string, RunUsageTotals> = {}
  for (const group of summary.groups) {
    if (!group.key || group.key === 'unknown') continue
    const tokens =
      group.inputTokens +
      group.cachedInputTokens +
      group.cacheWriteTokens +
      group.outputTokens +
      group.reasoningTokens
    map[group.key] = {
      totalTokens: tokens > 0 ? tokens : null,
      estimatedCost:
        group.cost !== null && Number.isFinite(group.cost)
          ? group.cost
          : null,
      currency: group.currency ?? null,
    }
  }
  return map
}

/** Builds dense grid rows strictly from existing Projects API data (D03). */
export function buildRunsGridRows({
  sessions,
  now,
  projectNames = {},
  usageByRunId = {},
  memberLabels = {},
  fleet = null,
}: {
  sessions: readonly AgentSession[]
  now: number
  projectNames?: Readonly<Record<string, string>>
  usageByRunId?: Readonly<Record<string, RunUsageTotals>>
  memberLabels?: Readonly<Record<string, string>>
  fleet?: FleetStatus | null
}): RunsGridRow[] {
  const machineLabels: Record<string, string> = {}
  for (const machine of fleet?.machines ?? []) {
    machineLabels[machine.id] = machine.label || machine.id
  }

  return sessions.map((session) => {
    const workerCount = countDescendants(session)
    const projectName = projectNames[session.projectId]
    const title = resolveRunTitle(session, projectName, workerCount)
    const status = resolveRunStatus(session, now)

    const rawHarness = session.identity.harness.value?.trim() ?? ''
    const rawModel = session.identity.model.value?.trim() ?? ''
    const ai = resolveAiIdentity({
      harness: rawHarness || undefined,
      model: rawModel || undefined,
      role: session.identity.role ?? undefined,
    })
    const harnessLabel = rawHarness ? ai.harness.name : 'Unknown agent'
    const hasModel = rawModel.length > 0 && !GENERIC_MODEL.test(rawModel)
    const modelKey = hasModel ? rawModel : null
    const rawModelIdentifier = hasModel ? rawModel : null
    const modelLabel = hasModel ? ai.model.name : null
    const reasoningEffort =
      session.identity.reasoningEffort.value?.trim() || null
    const harnessIconKey =
      ai.harness.iconKey && resolveBrandIcon(ai.harness.iconKey)
        ? ai.harness.iconKey
        : null
    const modelIconKey =
      hasModel && ai.model.iconKey && resolveBrandIcon(ai.model.iconKey)
        ? ai.model.iconKey
        : null
    const agentChipLabel = modelLabel
      ? `${harnessLabel} · ${modelLabel}`
      : harnessLabel

    const parsedStart = Date.parse(session.startedAt)
    const startedAtMs = Number.isFinite(parsedStart) ? parsedStart : null
    const startedAtUnix =
      startedAtMs !== null ? Math.floor(startedAtMs / 1000) : null
    const parsedEnd = session.endedAt ? Date.parse(session.endedAt) : Number.NaN
    const endMs = Number.isFinite(parsedEnd) ? parsedEnd : now * 1000
    const durationSeconds =
      startedAtMs !== null
        ? Math.max(0, Math.round((endMs - startedAtMs) / 1000))
        : null

    const runUsage = usageByRunId[session.runId]
    const runtimeTokens = sumRuntimeTokens(session)
    const totalTokens = runUsage?.totalTokens ?? runtimeTokens
    const costAmount = runUsage?.estimatedCost ?? null
    const costCurrency = runUsage?.currency ?? (costAmount !== null ? 'USD' : null)

    const ownerId = session.userId ?? null
    const ownerLabel =
      session.userName?.trim() ||
      (ownerId ? memberLabels[ownerId] : null) ||
      null

    const machineId = session.runtime?.machineId ?? null
    const machineLabel = machineId
      ? (machineLabels[machineId] ?? machineId)
      : null

    return {
      id: session.id,
      runId: session.runId,
      href: `/runs/${encodeURIComponent(session.runId)}`,
      title,
      issueKey: session.issueKey,
      issueHref: session.issueKey
        ? `/issues/${encodeURIComponent(session.issueKey)}`
        : null,
      projectId: session.projectId,
      projectLabel: runsProjectLabel(projectName),
      harnessKey: rawHarness || 'unknown',
      harnessLabel,
      harnessIconKey,
      modelKey,
      rawModelIdentifier,
      modelLabel,
      modelIconKey,
      reasoningEffort,
      agentChipLabel,
      workerCount,
      statusKey: status.key,
      statusLabel: status.label,
      statusTone: status.tone,
      startedAtMs,
      startedAtUnix,
      durationSeconds,
      isLive: status.isLive,
      costAmount,
      costCurrency,
      totalTokens,
      ownerId,
      ownerLabel,
      machineId,
      machineLabel,
      tasksDone: session.taskCounts.done,
      tasksTotal: session.taskCounts.total,
      session,
    }
  })
}

const STATUS_RANK: Record<string, number> = {
  blocked: 0,
  failed: 1,
  stalled: 2,
  waiting: 3,
  'in-progress': 4,
  planning: 5,
  verifying: 6,
  reviewing: 7,
  idle: 8,
  queued: 9,
  handed_off: 10,
  completed: 11,
  cancelled: 12,
  ended: 13,
}

export function sortRunsGridRows(
  rows: readonly RunsGridRow[],
  sortKey: RunsGridSortKey
): RunsGridRow[] {
  const copy = [...rows]
  copy.sort((left, right) => {
    switch (sortKey) {
      case 'started-asc':
        return (
          (left.startedAtMs ?? Number.MAX_SAFE_INTEGER) -
          (right.startedAtMs ?? Number.MAX_SAFE_INTEGER)
        )
      case 'duration-desc':
        return (right.durationSeconds ?? -1) - (left.durationSeconds ?? -1)
      case 'duration-asc':
        return (
          (left.durationSeconds ?? Number.MAX_SAFE_INTEGER) -
          (right.durationSeconds ?? Number.MAX_SAFE_INTEGER)
        )
      case 'cost-desc':
        return (right.costAmount ?? -1) - (left.costAmount ?? -1)
      case 'tokens-desc':
        return (right.totalTokens ?? -1) - (left.totalTokens ?? -1)
      case 'title-asc':
        return left.title.localeCompare(right.title)
      case 'status-asc':
        return (
          (STATUS_RANK[left.statusKey] ?? 99) -
            (STATUS_RANK[right.statusKey] ?? 99) ||
          (right.startedAtMs ?? 0) - (left.startedAtMs ?? 0)
        )
      case 'started-desc':
      default:
        return (right.startedAtMs ?? 0) - (left.startedAtMs ?? 0)
    }
  })
  return copy
}

export function groupRunsGridRows(
  rows: readonly RunsGridRow[],
  groupBy: RunsGridGroupBy
): Array<{ key: string; label: string; rows: RunsGridRow[] }> {
  if (groupBy === 'none') return []
  const buckets = new Map<string, { label: string; order: number; rows: RunsGridRow[] }>()
  for (const row of rows) {
    let key: string
    let label: string
    let order = Number.MAX_SAFE_INTEGER
    switch (groupBy) {
      case 'status':
        key = row.statusKey
        label = row.statusLabel
        order = STATUS_RANK[row.statusKey] ?? 99
        break
      case 'project':
        key = row.projectId || 'no-project'
        label = row.projectLabel || 'No project'
        break
      case 'harness':
        key = row.harnessKey
        label = row.harnessLabel
        break
      case 'machine':
        key = row.machineId ?? 'unassigned'
        label = row.machineLabel ?? 'No machine'
        break
      case 'owner':
        key = row.ownerId ?? 'unassigned'
        label = row.ownerLabel ?? 'Unassigned'
        break
    }
    const existing = buckets.get(key)
    if (existing) {
      existing.rows.push(row)
    } else {
      buckets.set(key, { label, order, rows: [row] })
    }
  }
  return [...buckets.entries()]
    .sort(([, left], [, right]) =>
      left.order !== right.order
        ? left.order - right.order
        : left.label.localeCompare(right.label)
    )
    .map(([key, bucket]) => ({ key, label: bucket.label, rows: bucket.rows }))
}

/** Computes footer count, averages, and sums strictly from the loaded page rows. */
export function computeRunsGridFooter(
  rows: readonly RunsGridRow[]
): RunsGridFooterStats {
  let durationSum = 0
  let durationCount = 0
  let costSum = 0
  let costCount = 0
  const currencies = new Set<string>()
  let tokensSum = 0
  let tokensCount = 0
  let tasksDoneSum = 0
  let tasksTotalSum = 0

  for (const row of rows) {
    if (row.durationSeconds !== null && Number.isFinite(row.durationSeconds)) {
      durationSum += row.durationSeconds
      durationCount += 1
    }
    if (row.costAmount !== null && Number.isFinite(row.costAmount)) {
      costSum += row.costAmount
      costCount += 1
      if (row.costCurrency) currencies.add(row.costCurrency.toUpperCase())
    }
    if (row.totalTokens !== null && Number.isFinite(row.totalTokens)) {
      tokensSum += row.totalTokens
      tokensCount += 1
    }
    if (row.tasksTotal > 0) {
      tasksDoneSum += row.tasksDone
      tasksTotalSum += row.tasksTotal
    }
  }

  const mixedCurrencies = currencies.size > 1
  const costCurrency = currencies.size === 1 ? [...currencies][0]! : null

  return {
    recordCount: rows.length,
    durationCount,
    averageDurationSeconds:
      durationCount > 0 ? Math.round(durationSum / durationCount) : null,
    costCount,
    sumCostAmount: costCount > 0 && !mixedCurrencies ? costSum : null,
    costCurrency,
    mixedCurrencies,
    tokensCount,
    sumTokens: tokensCount > 0 ? tokensSum : null,
    tasksDoneSum,
    tasksTotalSum,
    hasTasks: tasksTotalSum > 0,
  }
}

export function formatGridDateUtc(unixSeconds: number | null): string {
  if (unixSeconds === null || !Number.isFinite(unixSeconds)) return '—'
  return new Date(unixSeconds * 1000).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function formatGridInteger(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—'
  return Math.round(value).toLocaleString('en-US')
}

export function formatGridDuration(seconds: number | null): string {
  return formatTimelineDuration(seconds)
}

export function initialsForLabel(label: string): string {
  const parts = label.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase()
}
