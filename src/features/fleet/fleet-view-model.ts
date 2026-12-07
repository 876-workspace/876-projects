import {
  formatResetDuration,
  type AccountPlanBucket,
  type AccountPlanSummary,
  type ExecutionBoard,
  type ExecutionBoardRequest as ExecutionRequest,
  type ExecutionRequestReason,
  type ExecutionRequestState,
  type FleetAccount,
  type InstalledTool,
  type Machine,
  type UsageLimitReading,
} from '@876/projects/contracts'
import { AI_PROVIDERS } from '@876/projects/shared/ai-branding/identity'
import { formatDecimalPrice } from '@/ai/catalog/format'
import {
  capacityView,
  diskView,
  STALE_READING_SECONDS,
  windowStatusLabel,
} from './fleet-model'

/** Compact age: `45s`, `12m`, `3h`, `2d`. */
export function formatAge(seconds: number): string {
  const value = Math.max(0, Math.round(seconds))
  if (value < 60) return `${value}s`
  if (value < 3600) return `${Math.round(value / 60)}m`
  if (value < 86_400) return `${Math.round(value / 3600)}h`
  return `${Math.round(value / 86_400)}d`
}

// ---- Machines --------------------------------------------------------------

/** A machine that reports every 60 s and has been silent this long is stale, not just quiet. */
export const MACHINE_STALE_SECONDS = 180

export type MachineState =
  'online' | 'degraded' | 'at-capacity' | 'draining' | 'stale' | 'offline'

export const MACHINE_STATE_LABEL: Record<MachineState, string> = {
  online: 'Online',
  degraded: 'Degraded',
  'at-capacity': 'At capacity',
  draining: 'Draining',
  stale: 'Stale',
  offline: 'Offline',
}

/** States that hold a worker slot on the machine. */
const HOLDING: readonly ExecutionRequestState[] = [
  'reserved',
  'starting',
  'running',
  'recovering',
]
const WAITING: readonly ExecutionRequestState[] = [
  'requested',
  'queued',
  'blocked',
]

export function requestsOnMachine(
  board: ExecutionBoard | null,
  machineId: string
): ExecutionRequest[] {
  return (
    board?.machines.find((entry) => entry.machineId === machineId)?.requests ??
    []
  )
}

export function reservedMemoryMb(
  requests: readonly ExecutionRequest[]
): number {
  return requests
    .filter((request) => HOLDING.includes(request.state))
    .reduce((sum, request) => sum + (request.memoryMb ?? 0), 0)
}

/**
 * One state per machine, worst first: offline, stale, draining, at capacity
 * (a request waits for room), degraded (pressure or disk alert), else online.
 */
export function machineState(
  machine: Machine,
  requests: readonly ExecutionRequest[],
  now: number
): MachineState {
  if (!machine.online) return 'offline'
  if (
    machine.lastHeartbeatAt !== null &&
    now - machine.lastHeartbeatAt > MACHINE_STALE_SECONDS
  )
    return 'stale'
  if (machine.draining) return 'draining'
  const full = requests.some(
    (request) =>
      WAITING.includes(request.state) &&
      request.reasonCode === 'MACHINE_AT_CAPACITY'
  )
  if (full) return 'at-capacity'
  if (capacityView(machine).pressureLabel === 'High' || diskView(machine).alert)
    return 'degraded'
  return 'online'
}

export type MachineLoad = {
  /** One-minute load per core as a percent, or null when unreported. */
  loadPercent: number | null
  running: number
  waiting: number
  reservedMb: number
}

export function machineLoad(
  machine: Machine,
  requests: readonly ExecutionRequest[]
): MachineLoad {
  const load = machine.snapshot?.loadAverage?.[0] ?? null
  const cores = machine.facts?.cpuCount ?? null
  return {
    loadPercent:
      load !== null && cores ? Math.round((load / cores) * 100) : null,
    running: requests.filter((request) => HOLDING.includes(request.state))
      .length,
    waiting: requests.filter((request) => WAITING.includes(request.state))
      .length,
    reservedMb: reservedMemoryMb(requests),
  }
}

// ---- Queue -----------------------------------------------------------------

export const REQUEST_STATE_LABEL: Record<ExecutionRequestState, string> = {
  requested: 'Requested',
  queued: 'Queued',
  blocked: 'Blocked',
  reserved: 'Reserved',
  starting: 'Starting',
  running: 'Running',
  recovering: 'Recovering',
  completed: 'Completed',
  failed: 'Failed',
  cancelled: 'Cancelled',
  expired: 'Expired',
}

export const REASON_LABEL: Record<ExecutionRequestReason, string> = {
  MACHINE_AT_CAPACITY: 'The machine has no free slot',
  DEPENDENCY_PENDING: 'Waiting for an earlier request',
  ISSUE_CLAIMED: 'The Issue is claimed by another run',
  SCOPE_CONFLICT: 'Its files overlap a live claim',
  OPERATION_LOCK_HELD: 'An operation lock is held',
  ACCOUNT_AUTH_REQUIRED: 'The account is signed out',
  MACHINE_OFFLINE: 'The machine is offline',
  FAIR_SHARE: 'Another orchestrator is ahead in line',
}

/** What a request waits on; empty for a request that holds or has finished. */
export function waitText(request: ExecutionRequest): string | null {
  if (!WAITING.includes(request.state) && request.state !== 'recovering')
    return null
  if (!request.reasonCode) return request.reasonDetail
  const label = REASON_LABEL[request.reasonCode]
  return request.reasonDetail ? `${label}: ${request.reasonDetail}` : label
}

export type QueueRow = ExecutionRequest & {
  machineLabel: string
  machineOnline: boolean
}

export function queueRows(board: ExecutionBoard): QueueRow[] {
  const rank = (request: ExecutionRequest) =>
    HOLDING.includes(request.state)
      ? 0
      : WAITING.includes(request.state)
        ? 1
        : 2
  return board.machines
    .flatMap((entry) =>
      entry.requests.map((request) => ({
        ...request,
        machineLabel: entry.label,
        machineOnline: entry.online,
      }))
    )
    .sort((a, b) => rank(a) - rank(b) || b.ageSeconds - a.ageSeconds)
}

// ---- Usage -----------------------------------------------------------------

export type Freshness = 'fresh' | 'aging' | 'stale' | 'none'
export const FRESHNESS_LABEL: Record<Freshness, string> = {
  fresh: 'Fresh',
  aging: 'Aging',
  stale: 'Stale',
  none: 'No reading',
}

/** Fresh under 15 minutes, aging under 30, stale after. No reading is its own state. */
export function freshnessOf(
  account: Pick<FleetAccount, 'windows'>,
  now: number
): { freshness: Freshness; observedAt: number | null } {
  const live = account.windows.filter((row) => !row.cleared)
  if (live.length === 0) return { freshness: 'none', observedAt: null }
  const observedAt = Math.max(...live.map((row) => row.observedAt))
  const age = now - observedAt
  return {
    freshness:
      age <= 900 ? 'fresh' : age <= STALE_READING_SECONDS ? 'aging' : 'stale',
    observedAt,
  }
}

export type CollectorView = {
  tone: 'good' | 'warn' | 'neutral'
  label: string
}

/** Server knowledge only: a live collection lease names the machine reading it. */
export function collectorOf(
  account: FleetAccount,
  machineLabelOf: (id: string) => string
): CollectorView {
  if (account.collector)
    return {
      tone: 'good',
      label: `Read by ${machineLabelOf(account.collector.machineId)}`,
    }
  if (account.kind === 'api')
    return { tone: 'neutral', label: 'Reported by usage, not read' }
  return { tone: 'warn', label: 'No machine is reading this account' }
}

export type WindowUsage = {
  key: string
  name: string
  /** Percent left, or null when the provider reported no percentage. */
  remainingPercent: number | null
  resetsIn: number | null
  resetText: string | null
  observedAt: number
  status: string
  history: number[]
  /** One-line summary and full text of the matching catalogue plan bucket note, if any. */
  bucketNote: PlanBucketNote | null
}

export type PlanBucketNote = {
  summary: string
  full: string
}

export function providerIdentity(key: string): {
  key: string
  name: string
  iconKey: string
} {
  const known = AI_PROVIDERS.find((entry) => entry.key === key)
  if (known) return known
  return {
    key,
    name: key,
    iconKey: `providers/${key}`,
  }
}

export function planCatalogHref(planKey: string): string {
  return `/runs/ai-catalog/plans#${encodeURIComponent(planKey)}`
}

/** Compact recurring price for a plan, preferring the monthly rate (e.g. `$20/mo`). */
export function formatPlanMonthlyPrice(
  plan: Pick<AccountPlanSummary, 'prices'>
): string | null {
  if (plan.prices.length === 0) return null
  const monthly = plan.prices.find((price) => {
    const period = price.period.trim().toLowerCase()
    return period === 'month' || period === 'monthly'
  })
  const chosen = monthly ?? plan.prices[0]!
  const formatted = formatDecimalPrice(chosen.amount, chosen.currency)
  if (formatted === '—') return null
  const period = chosen.period.trim().toLowerCase()
  const suffix =
    period === 'month' || period === 'monthly'
      ? 'mo'
      : period === 'year' || period === 'annual' || period === 'yearly'
        ? 'yr'
        : period
  return suffix ? `${formatted}/${suffix}` : formatted
}

/** Shortens a plan bucket note to one concise line while preserving readable clauses. */
export function shortenBucketNote(note: string, maxLength = 96): string {
  const clean = note.replace(/\s+/g, ' ').trim()
  if (clean.length <= maxLength) return clean

  // Drop a trailing parenthetical caveat when the main clause before it fits cleanly.
  const openParen = clean.indexOf(' (')
  if (openParen >= 20 && openParen <= maxLength) {
    const beforeParen = clean.slice(0, openParen).replace(/[\s,;:-]+$/, '')
    if (beforeParen.length >= 20) return beforeParen
  }

  // Prefer the first sentence or semicolon clause if it fits cleanly.
  for (const sep of ['. ', '; ']) {
    const idx = clean.indexOf(sep)
    if (idx >= 20 && idx <= maxLength) {
      const candidate = clean.slice(0, idx)
      const openCount = (candidate.match(/\(/g) ?? []).length
      const closeCount = (candidate.match(/\)/g) ?? []).length
      if (openCount === closeCount) return candidate
    }
  }

  const slice = clean.slice(0, maxLength - 1)
  const lastSpace = slice.lastIndexOf(' ')
  const cut = lastSpace >= 20 ? slice.slice(0, lastSpace) : slice
  return `${cut.replace(/[\s,;:(-]+$/, '')}…`
}

const EXPECTED_WINDOW_MINUTES: Record<string, number> = {
  five_hour: 300,
  daily: 1440,
  weekly: 10080,
  monthly: 43200,
}

function isModelSpecificBucket(bucket: AccountPlanBucket): boolean {
  return (
    bucket.key.includes('fable') ||
    bucket.key.includes('credits') ||
    bucket.key.includes('colab')
  )
}

/** Finds the catalogue plan bucket note that explains a quota window, if any. */
export function planBucketNote(
  plan: AccountPlanSummary | null | undefined,
  reading: Pick<
    UsageLimitReading,
    'bucket' | 'windowKind' | 'windowMinutes' | 'scopeModel'
  >
): PlanBucketNote | null {
  if (!plan || plan.buckets.length === 0) return null
  const withNotes = plan.buckets.filter(
    (entry): entry is AccountPlanBucket & { notes: string } =>
      Boolean(entry.notes && entry.notes.trim().length > 0)
  )
  if (withNotes.length === 0) return null

  const kind = reading.windowKind.trim().toLowerCase()
  const bucketKey = reading.bucket.trim().toLowerCase()
  const scopeModel = reading.scopeModel?.trim().toLowerCase() ?? null

  let match: (AccountPlanBucket & { notes: string }) | undefined

  if (scopeModel) {
    match = withNotes.find((entry) => {
      const key = entry.key.toLowerCase()
      return (
        key.includes(kind) &&
        scopeModel
          .split(/[-_\s/]+/)
          .some((token) => token.length >= 4 && key.includes(token))
      )
    })
  }

  match ??= withNotes.find((entry) => entry.key.toLowerCase() === kind)
  match ??= withNotes.find((entry) => entry.key.toLowerCase() === bucketKey)
  match ??= withNotes.find((entry) => {
    const key = entry.key.toLowerCase()
    return (
      !isModelSpecificBucket(entry) &&
      (key.endsWith(`_${kind}`) || key.startsWith(`${kind}_`))
    )
  })

  const targetMinutes =
    reading.windowMinutes ?? EXPECTED_WINDOW_MINUTES[kind] ?? null
  if (!match && targetMinutes !== null) {
    match = withNotes.find(
      (entry) =>
        !isModelSpecificBucket(entry) && entry.windowMinutes === targetMinutes
    )
  }

  if (!match) return null
  const full = match.notes.replace(/\s+/g, ' ').trim()
  return {
    summary: shortenBucketNote(full),
    full,
  }
}

const TOOL_DISPLAY_NAMES: Record<string, string> = {
  't3-code': 'T3 Code',
  aider: 'Aider',
}

/** Tooltip and accessible label for an installed tool icon, including its version when known. */
export function installedToolTooltip(
  tool: Pick<InstalledTool, 'harnessKey' | 'version'>,
  resolvedHarnessName: string
): string {
  const displayName = TOOL_DISPLAY_NAMES[tool.harnessKey] ?? resolvedHarnessName
  const version = tool.version?.trim()
  return version ? `${displayName} ${version}` : displayName
}

function windowName(reading: UsageLimitReading): string {
  const kind = reading.windowKind
    .replace(/_/g, ' ')
    .replace(/^five hour$/, '5-hour')
  return [reading.scopeModel, kind].filter(Boolean).join(' ')
}

/**
 * Windows of one account, with percent left and the recorded change history.
 * A window that reports no percentage shows none; nothing is estimated.
 */
export function windowUsages(
  account: FleetAccount,
  now: number
): WindowUsage[] {
  return account.windows
    .filter((row) => !row.cleared)
    .map((reading) => {
      const series = account.history?.find(
        (entry) =>
          entry.harnessKey === reading.harnessKey &&
          entry.bucket === reading.bucket &&
          entry.windowKind === reading.windowKind &&
          entry.scopeModel === reading.scopeModel
      )
      const resetPassed = reading.resetsAt !== null && reading.resetsAt <= now
      const resetsIn =
        reading.resetsAt !== null && !resetPassed
          ? reading.resetsAt - now
          : null
      return {
        key: `${reading.harnessKey}/${reading.bucket}/${reading.scopeModel ?? ''}/${reading.windowKind}/${reading.rawId ?? ''}`,
        name: windowName(reading),
        // After a reset passes the old percent no longer describes the window.
        remainingPercent:
          reading.usedPercent === null || resetPassed
            ? null
            : Math.max(0, Math.round(100 - reading.usedPercent)),
        resetsIn,
        resetText: resetsIn === null ? null : formatResetDuration(resetsIn),
        observedAt: reading.observedAt,
        status: windowStatusLabel(reading, now),
        history: (series?.points ?? [])
          .map(([, percent]) => percent)
          .filter((percent): percent is number => percent !== null),
        bucketNote: planBucketNote(account.plan, reading),
      }
    })
}

export type ProviderGroup = { provider: string; accounts: FleetAccount[] }

/** Each account once, grouped by provider; the instances stay inside the account. */
export function groupByProvider(
  accounts: readonly FleetAccount[]
): ProviderGroup[] {
  const groups = new Map<string, FleetAccount[]>()
  for (const account of accounts) {
    const list = groups.get(account.providerKey) ?? []
    if (!list.some((entry) => entry.accountRef === account.accountRef))
      list.push(account)
    groups.set(account.providerKey, list)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([provider, list]) => ({
      provider,
      accounts: list.sort((a, b) => a.label.localeCompare(b.label)),
    }))
}

const PROVIDER_HARNESS: Record<string, string> = {
  anthropic: 'claude',
  openai: 'codex',
  google: 'agy',
}

/** The harness an account is used through, for its logo. */
export function accountHarnessKey(account: FleetAccount): string | null {
  return (
    account.installs?.[0]?.harnessKey ??
    account.windows[0]?.harnessKey ??
    PROVIDER_HARNESS[account.providerKey] ??
    null
  )
}

/** The one chip on an account card; a fresh, usable account has none. */
export function accountStatusChip(
  account: Pick<FleetAccount, 'status' | 'windows'>,
  now: number
): { tone: 'bad' | 'warn'; label: string } | null {
  if (account.status === 'exhausted')
    return { tone: 'bad', label: 'Out of quota' }
  const { freshness, observedAt } = freshnessOf(account, now)
  if (freshness === 'stale' && observedAt !== null)
    return { tone: 'warn', label: `Stale ${formatAge(now - observedAt)}` }
  return null
}

/** Bar colour by the share that is left. */
export function remainingTone(
  remainingPercent: number
): 'neutral' | 'warning' | 'negative' {
  if (remainingPercent < 20) return 'negative'
  if (remainingPercent <= 50) return 'warning'
  return 'neutral'
}

/** `weekly` reads as a label; a model-scoped name keeps its model id. */
export function windowTitle(name: string): string {
  return name.includes(' ')
    ? name
    : name.charAt(0).toUpperCase() + name.slice(1)
}

/** `0,0 L 100,40` path of a series scaled into a box; null when fewer than two points. */
export function sparklinePath(
  values: readonly number[],
  width = 100,
  height = 24
): string | null {
  if (values.length < 2) return null
  const step = width / (values.length - 1)
  return values
    .map((value, index) => {
      const y = height - (Math.min(100, Math.max(0, value)) / 100) * height
      return `${index === 0 ? 'M' : 'L'}${(index * step).toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}
