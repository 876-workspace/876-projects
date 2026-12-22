import {
  findFleetAccount,
  mergeFleetAccounts,
  formatResetDuration,
  type AgentSession,
  type ExecutionBoard,
  type ExecutionBoardRequest as ExecutionRequest,
  type ExecutionRequestReason,
  type ExecutionRequestState,
  type FleetAccount,
  type FleetStatus,
  type Machine,
} from '@876/projects/contracts'

import type { ToneName } from '@/design-system/primitives/tone'
import {
  capacityView,
  formatGiB,
  formatMb,
  windowLabel as formatWindowLabel,
} from './fleet-model'
import {
  formatClock,
  startOfZonedDay,
  startOfZonedWeek,
  zoneName,
  zoneOffsetSeconds,
} from '@876/projects/contracts'
import {
  formatAge,
  MACHINE_STATE_LABEL,
  machineLoad,
  machineState,
  queueRows,
  REQUEST_STATE_LABEL,
  waitText,
  type MachineState,
  type QueueRow,
} from './fleet-view-model'

const DAY_SECONDS = 86_400
const WEEK_DAYS = 7
const HOUR_SECONDS = 3_600

const HOLDING_STATES: readonly ExecutionRequestState[] = [
  'reserved',
  'starting',
  'running',
  'recovering',
]
const WAITING_STATES: readonly ExecutionRequestState[] = [
  'requested',
  'queued',
  'blocked',
]

export type QueueRotaScale = 'day' | 'week'

export type QueueBlockStatus =
  'running' | 'queued' | 'blocked' | 'recovering' | 'finished' | 'failed'

export type QueueTimelineTick = {
  at: number
  percent: number
  label: string
  subLabel?: string
  isToday?: boolean
}

export type QueueTimelineBlock = {
  id: string
  machineId: string
  source: 'request' | 'session' | 'agent'
  status: QueueBlockStatus
  stateLabel: string
  tone: ToneName
  hatched: boolean
  live: boolean
  label: string
  secondaryLabel: string | null
  startAt: number
  endAt: number
  startPercent: number
  widthPercent: number
  durationLabel: string
  waitReason: string | null
  orchestratorId: string | null
  accountLabel: string | null
  memoryMb: number | null
  issueHref: string | null
  runHref: string | null
  executionHref: string | null
}

export type QueueMachineLane = {
  machineId: string
  label: string
  online: boolean
  draining: boolean
  role: string | null
  state: MachineState
  stateLabel: string
  stateTone: ToneName
  runningCount: number
  waitingCount: number
  finishedCount: number
  reservedMb: number
  memoryUsedPercent: number | null
  tracks: QueueTimelineBlock[][]
  allBlocks: QueueTimelineBlock[]
}

export type QueueCapacitySummary = {
  onlineMachines: number
  totalMachines: number
  runningWorkers: number
  waitingRequests: number
  finishedInWindow: number
  reservedMb: number
  usedMemoryBytes: number | null
  totalMemoryBytes: number | null
  memoryUsedPercent: number | null
  highPressureMachines: number
  tone: ToneName
  coverageLabel: string
}

export type MachineLoadRow = {
  machineId: string
  label: string
  state: MachineState
  stateLabel: string
  stateTone: ToneName
  running: number
  waiting: number
  finished: number
  reservedMb: number
  memoryUsedPercent: number | null
  memoryDetail: string
  pressurePercent: number | null
  pressureLabel: 'High' | 'Low' | 'Unknown'
  barPercent: number | null
  barTone: ToneName
}

export type AccountLoadRow = {
  accountRef: string
  label: string
  providerKey: string | null
  status: string
  statusTone: ToneName
  usedPercent: number | null
  windowLabel: string | null
  resetText: string | null
  machineCount: number
  activeRequests: number
  waitingRequests: number
  barTone: ToneName
}

export type AdmissionPolicyStep = {
  step: number
  title: string
  detail: string
  reasonCodes: readonly ExecutionRequestReason[]
  waitingCount: number
}

export type OrderedQueueItem = QueueRow & {
  isHolding: boolean
  isWaiting: boolean
  queuePosition: number | null
  waitReason: string | null
  accountLabel: string | null
  stateTone: ToneName
}

export type QueueRotaModel = {
  scale: QueueRotaScale
  windowStart: number
  windowEnd: number
  windowLabel: string
  windowSubLabel: string
  nowPercent: number | null
  nowLabel: string
  /** The viewer zone the model was built in; undefined means UTC. */
  timeZone?: string
  ticks: QueueTimelineTick[]
  lanes: QueueMachineLane[]
  capacity: QueueCapacitySummary
  machineLoad: MachineLoadRow[]
  accountLoad: AccountLoadRow[]
  admissionSteps: AdmissionPolicyStep[]
  orderedRequests: OrderedQueueItem[]
  nextQueued: OrderedQueueItem[]
  hasAnyActivity: boolean
}

function shortDate(timeZone: string) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone,
  })
}

function fullDayDate(timeZone: string) {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone,
  })
}

const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

export function isoWeekOfUtc(timestamp: number): number {
  const date = new Date(timestamp * 1000)
  const utc = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  )
  const dayNum = utc.getUTCDay() || 7
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1))
  return Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
}

/** Local midnight (day) or local Monday midnight (week) in the viewer's zone. */
export function resolveQueueAnchor(
  timestamp: number,
  scale: QueueRotaScale,
  timeZone?: string
): number {
  const zone = timeZone ?? 'UTC'
  return scale === 'week'
    ? startOfZonedWeek(timestamp, zone)
    : startOfZonedDay(timestamp, zone)
}

export function shiftQueueAnchor(
  anchor: number,
  scale: QueueRotaScale,
  direction: 'previous' | 'next' | 'today',
  now: number,
  timeZone?: string
): number {
  if (direction === 'today') return resolveQueueAnchor(now, scale, timeZone)
  const step = scale === 'week' ? WEEK_DAYS * DAY_SECONDS : DAY_SECONDS
  // Two hours in, so a 23- or 25-hour day still lands inside the right day.
  return resolveQueueAnchor(
    anchor + (direction === 'next' ? step : -step) + 2 * HOUR_SECONDS,
    scale,
    timeZone
  )
}

export function machineStateTone(state: MachineState): ToneName {
  switch (state) {
    case 'online':
      return 'positive'
    case 'at-capacity':
    case 'degraded':
    case 'draining':
    case 'stale':
      return 'warning'
    case 'offline':
      return 'negative'
  }
}

export function requestStateTone(state: ExecutionRequestState): ToneName {
  switch (state) {
    case 'running':
    case 'starting':
    case 'reserved':
      return 'info'
    case 'recovering':
    case 'queued':
    case 'requested':
      return 'warning'
    case 'blocked':
    case 'failed':
    case 'expired':
      return 'negative'
    case 'completed':
      return 'positive'
    case 'cancelled':
      return 'neutral'
  }
}

function usageBarTone(percent: number | null): ToneName {
  if (percent === null) return 'neutral'
  if (percent >= 90) return 'negative'
  if (percent >= 75) return 'warning'
  return 'info'
}

function accountStatusTone(status: string): ToneName {
  switch (status) {
    case 'active':
      return 'positive'
    case 'exhausted':
      return 'negative'
    case 'degraded':
    case 'limited':
      return 'warning'
    default:
      return 'neutral'
  }
}

function flattenSessions(sessions: readonly AgentSession[]): AgentSession[] {
  const result: AgentSession[] = []
  const seen = new Set<string>()
  const visit = (session: AgentSession) => {
    if (seen.has(session.id)) return
    seen.add(session.id)
    result.push(session)
    for (const child of session.children ?? []) visit(child)
  }
  for (const session of sessions) visit(session)
  return result
}

function parseIsoSeconds(value: string | null | undefined): number | null {
  if (!value) return null
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) return null
  return Math.floor(ms / 1000)
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(100, Math.max(0, value))
}

function computeSpanGeometry(
  startAt: number,
  endAt: number,
  windowStart: number,
  windowEnd: number,
  minWidthPercent: number
): { startPercent: number; widthPercent: number } | null {
  const safeEnd = Math.max(endAt, startAt)
  if (safeEnd < windowStart || startAt > windowEnd) return null
  const duration = Math.max(1, windowEnd - windowStart)
  const clampedStart = Math.max(windowStart, startAt)
  const clampedEnd = Math.min(windowEnd, safeEnd)
  const rawStartPct = clampPercent(
    ((clampedStart - windowStart) / duration) * 100
  )
  const rawWidthPct = ((clampedEnd - clampedStart) / duration) * 100
  const widthPercent = Math.min(100, Math.max(rawWidthPct, minWidthPercent))
  // Keep narrow blocks anchored inside [0, 100] when near the right edge.
  const startPercent = Math.min(rawStartPct, Math.max(0, 100 - widthPercent))
  return { startPercent, widthPercent }
}

/** Packs timeline blocks into non-overlapping horizontal sub-tracks. */
export function packLaneTracks(
  blocks: readonly QueueTimelineBlock[]
): QueueTimelineBlock[][] {
  const sorted = [...blocks].sort(
    (a, b) =>
      a.startPercent - b.startPercent ||
      b.widthPercent - a.widthPercent ||
      a.id.localeCompare(b.id)
  )
  const tracks: QueueTimelineBlock[][] = []
  const trackEnds: number[] = []
  for (const block of sorted) {
    const end = block.startPercent + block.widthPercent
    let placed = false
    for (let i = 0; i < tracks.length; i++) {
      if (block.startPercent >= trackEnds[i]! + 0.6) {
        tracks[i]!.push(block)
        trackEnds[i] = end
        placed = true
        break
      }
    }
    if (!placed) {
      tracks.push([block])
      trackEnds.push(end)
    }
  }
  return tracks
}

function buildTicks(
  windowStart: number,
  scale: QueueRotaScale,
  now: number,
  timeZone: string
): QueueTimelineTick[] {
  const todayStart = startOfZonedDay(now, timeZone)
  if (scale === 'week') {
    const dayOfMonth = new Intl.DateTimeFormat('en-US', {
      day: 'numeric',
      timeZone,
    })
    return Array.from({ length: WEEK_DAYS }, (_, index) => {
      const at = startOfZonedDay(
        windowStart + index * DAY_SECONDS + 2 * HOUR_SECONDS,
        timeZone
      )
      return {
        at,
        percent: (index / WEEK_DAYS) * 100,
        label: dayOfMonth.format(at * 1000),
        subLabel: WEEKDAY_SHORT[index],
        isToday: at === todayStart,
      }
    })
  }
  const stepHours = 4
  const count = 24 / stepHours
  return Array.from({ length: count }, (_, index) => {
    const hour = index * stepHours
    const at = windowStart + hour * HOUR_SECONDS
    return {
      at,
      percent: (hour / 24) * 100,
      label: `${String(hour).padStart(2, '0')}:00`,
    }
  })
}

const ADMISSION_POLICY_DEFINITION: readonly {
  step: number
  title: string
  detail: string
  reasonCodes: readonly ExecutionRequestReason[]
}[] = [
  {
    step: 1,
    title: 'Fair share',
    detail:
      'Warns when the orchestrator already has a queued request on this machine',
    reasonCodes: ['FAIR_SHARE'],
  },
  {
    step: 2,
    title: 'Work gates',
    detail: 'Issue claim, scope overlap, dependencies, locks and account auth',
    reasonCodes: [
      'ISSUE_CLAIMED',
      'SCOPE_CONFLICT',
      'DEPENDENCY_PENDING',
      'OPERATION_LOCK_HELD',
      'ACCOUNT_AUTH_REQUIRED',
    ],
  },
  {
    step: 3,
    title: 'Machine capacity',
    detail: 'Online machine with a free worker slot',
    reasonCodes: ['MACHINE_OFFLINE', 'MACHINE_AT_CAPACITY'],
  },
]

function requestBlockStatus(state: ExecutionRequestState): QueueBlockStatus {
  if (state === 'running' || state === 'starting' || state === 'reserved')
    return 'running'
  if (state === 'recovering') return 'recovering'
  if (state === 'blocked') return 'blocked'
  if (state === 'queued' || state === 'requested') return 'queued'
  if (state === 'completed') return 'finished'
  return 'failed'
}

function sessionBlockStatus(session: AgentSession): {
  status: QueueBlockStatus
  label: string
  tone: ToneName
  hatched: boolean
  live: boolean
} {
  if (session.state === 'ended') {
    if (session.outcome === 'failed') {
      return {
        status: 'failed',
        label: 'Failed',
        tone: 'negative',
        hatched: false,
        live: false,
      }
    }
    if (session.outcome === 'cancelled') {
      return {
        status: 'finished',
        label: 'Cancelled',
        tone: 'neutral',
        hatched: false,
        live: false,
      }
    }
    return {
      status: 'finished',
      label: session.outcome === 'handed_off' ? 'Handed off' : 'Finished',
      tone: 'positive',
      hatched: false,
      live: false,
    }
  }
  if (session.state === 'stalled') {
    return {
      status: 'recovering',
      label: 'Stalled',
      tone: 'warning',
      hatched: true,
      live: false,
    }
  }
  return {
    status: 'running',
    label: session.state === 'idle' ? 'Idle' : 'Running',
    tone: 'info',
    hatched: false,
    live: session.state === 'active',
  }
}

export function buildQueueRotaModel(input: {
  board: ExecutionBoard
  fleet: FleetStatus
  sessions: readonly AgentSession[]
  scale: QueueRotaScale
  anchor: number
  now: number
  /** The viewer's zone; undefined until the browser reports it (reads UTC). */
  timeZone?: string
}): QueueRotaModel {
  const { board, fleet, scale, now, timeZone } = input
  const zone = timeZone ?? 'UTC'
  const windowStart = resolveQueueAnchor(input.anchor, scale, timeZone)
  const windowSpan = scale === 'week' ? WEEK_DAYS * DAY_SECONDS : DAY_SECONDS
  const windowEnd = windowStart + windowSpan
  const minWidthPercent = scale === 'week' ? 2.2 : 3.2

  // The board shortens account references; every row below uses the account's own.
  const accounts = mergeFleetAccounts(fleet.accounts, now)
  const accountsByRef = new Map<string, FleetAccount>(
    accounts.map((account) => [account.accountRef, account])
  )
  const accountRefOf = (ref: string) =>
    findFleetAccount(accounts, ref)?.accountRef ?? ref
  const fleetMachineById = new Map<string, Machine>(
    fleet.machines.map((machine) => [machine.id, machine])
  )
  const boardMachineById = new Map(
    board.machines.map((entry) => [entry.machineId, entry])
  )

  const machineIds = new Set<string>([
    ...board.machines.map((m) => m.machineId),
    ...fleet.machines.map((m) => m.id),
  ])

  const flatSessions = flattenSessions(input.sessions)
  for (const session of flatSessions) {
    const mId = session.runtime?.machineId
    if (!mId) continue
    const startAt = parseIsoSeconds(session.startedAt)
    const endAt = parseIsoSeconds(session.endedAt) ?? now
    if (
      startAt !== null &&
      Math.max(endAt, startAt) >= windowStart &&
      startAt <= windowEnd
    ) {
      machineIds.add(mId)
    }
  }

  const orderedMachineIds = [...machineIds].sort((a, b) => {
    const labelA =
      fleetMachineById.get(a)?.label ?? boardMachineById.get(a)?.label ?? a
    const labelB =
      fleetMachineById.get(b)?.label ?? boardMachineById.get(b)?.label ?? b
    return labelA.localeCompare(labelB) || a.localeCompare(b)
  })

  const requestKeys = new Set<string>()

  const lanes: QueueMachineLane[] = orderedMachineIds.map((machineId) => {
    const fleetMachine = fleetMachineById.get(machineId) ?? null
    const boardEntry = boardMachineById.get(machineId) ?? null
    const requests: ExecutionRequest[] = boardEntry?.requests ?? []
    const label = fleetMachine?.label ?? boardEntry?.label ?? machineId
    const online = fleetMachine?.online ?? boardEntry?.online ?? true
    const draining = fleetMachine?.draining ?? false
    const state: MachineState = fleetMachine
      ? machineState(fleetMachine, requests, now)
      : online
        ? 'online'
        : 'offline'
    const capacity = fleetMachine ? capacityView(fleetMachine) : null
    const load = fleetMachine
      ? machineLoad(fleetMachine, requests)
      : {
          loadPercent: null,
          running: requests.filter((r) => HOLDING_STATES.includes(r.state))
            .length,
          waiting: requests.filter((r) => WAITING_STATES.includes(r.state))
            .length,
          reservedMb: requests
            .filter((r) => HOLDING_STATES.includes(r.state))
            .reduce((sum, r) => sum + (r.memoryMb ?? 0), 0),
        }

    const blocks: QueueTimelineBlock[] = []
    const coveredExecIds = new Set<string>()

    // 1. Execution requests from ExecutionBoard (running, reserved, queued, blocked, recovering)
    for (const req of requests) {
      requestKeys.add(req.key)
      coveredExecIds.add(req.key)
      const startAt = Math.max(0, now - Math.max(0, req.ageSeconds))
      const endAt = now
      const geom = computeSpanGeometry(
        startAt,
        endAt,
        windowStart,
        windowEnd,
        minWidthPercent
      )
      if (!geom) continue
      const status = requestBlockStatus(req.state)
      const acctLabel = req.accountRef
        ? (accountsByRef.get(accountRefOf(req.accountRef))?.label ??
          req.accountRef)
        : null
      const metaParts = [
        req.memoryMb ? formatMb(req.memoryMb) : null,
        acctLabel,
      ].filter((part): part is string => Boolean(part))

      blocks.push({
        id: `req:${req.id}`,
        machineId,
        source: 'request',
        status,
        stateLabel: REQUEST_STATE_LABEL[req.state],
        tone: requestStateTone(req.state),
        hatched:
          status === 'queued' ||
          status === 'blocked' ||
          status === 'recovering',
        live: req.state === 'running',
        label: req.issueIdentifier ?? req.key,
        secondaryLabel: metaParts.length > 0 ? metaParts.join(' · ') : null,
        startAt,
        endAt,
        startPercent: geom.startPercent,
        widthPercent: geom.widthPercent,
        durationLabel: formatAge(req.ageSeconds),
        waitReason: waitText(req),
        orchestratorId: req.orchestratorId,
        accountLabel: acctLabel,
        memoryMb: req.memoryMb,
        issueHref: req.issueIdentifier
          ? `/issues/${encodeURIComponent(req.issueIdentifier)}`
          : null,
        runHref: req.runId ? `/runs/${encodeURIComponent(req.runId)}` : null,
        executionHref: null,
      })
    }

    // 2. AgentSessions linked to this machine (captures finished & live Executions)
    let finishedCount = 0
    for (const session of flatSessions) {
      if (session.runtime?.machineId !== machineId) continue
      if (coveredExecIds.has(session.id)) continue
      const startAt = parseIsoSeconds(session.startedAt)
      if (startAt === null) continue
      const endAt = parseIsoSeconds(session.endedAt) ?? now
      const geom = computeSpanGeometry(
        startAt,
        endAt,
        windowStart,
        windowEnd,
        minWidthPercent
      )
      if (!geom) continue
      coveredExecIds.add(session.id)
      const presentation = sessionBlockStatus(session)
      if (
        presentation.status === 'finished' ||
        presentation.status === 'failed'
      )
        finishedCount += 1
      const modelOrHarness =
        session.identity.model.value ?? session.identity.harness.value ?? null

      blocks.push({
        id: `exec:${session.id}`,
        machineId,
        source: 'session',
        status: presentation.status,
        stateLabel: presentation.label,
        tone: presentation.tone,
        hatched: presentation.hatched,
        live: presentation.live,
        label: session.issueKey ?? session.title,
        secondaryLabel: modelOrHarness,
        startAt,
        endAt,
        startPercent: geom.startPercent,
        widthPercent: geom.widthPercent,
        durationLabel: formatAge(Math.max(0, endAt - startAt)),
        waitReason: session.runtimeSummary?.waiting?.detail ?? null,
        orchestratorId: session.parentId,
        accountLabel: null,
        memoryMb: null,
        issueHref: session.issueKey
          ? `/issues/${encodeURIComponent(session.issueKey)}`
          : null,
        runHref: session.runId
          ? `/runs/${encodeURIComponent(session.runId)}`
          : null,
        executionHref: `/runs/executions/${encodeURIComponent(session.id)}`,
      })
    }

    // 3. Fleet machine reported agents (if not already represented by request or session)
    if (fleetMachine) {
      for (const agent of fleetMachine.agents) {
        if (agent.executionId && coveredExecIds.has(agent.executionId)) continue
        if (agent.startedAt === null) continue
        const geom = computeSpanGeometry(
          agent.startedAt,
          now,
          windowStart,
          windowEnd,
          minWidthPercent
        )
        if (!geom) continue
        const idKey = agent.executionId ?? `pid-${agent.pid ?? agent.startedAt}`
        if (agent.executionId) coveredExecIds.add(agent.executionId)
        const secondary = [agent.model, agent.accountLabel]
          .filter((part): part is string => Boolean(part))
          .join(' · ')
        blocks.push({
          id: `agent:${machineId}:${idKey}`,
          machineId,
          source: 'agent',
          status: 'running',
          stateLabel: agent.state || 'Running',
          tone: 'info',
          hatched: false,
          live: true,
          label: agent.harness ?? 'Agent',
          secondaryLabel: secondary || null,
          startAt: agent.startedAt,
          endAt: now,
          startPercent: geom.startPercent,
          widthPercent: geom.widthPercent,
          durationLabel: formatAge(Math.max(0, now - agent.startedAt)),
          waitReason: null,
          orchestratorId: null,
          accountLabel: agent.accountLabel ?? agent.accountRef,
          memoryMb: null,
          issueHref: null,
          runHref: agent.runId
            ? `/runs/${encodeURIComponent(agent.runId)}`
            : null,
          executionHref: agent.executionId
            ? `/runs/executions/${encodeURIComponent(agent.executionId)}`
            : null,
        })
      }
    }

    const tracks = packLaneTracks(blocks)

    return {
      machineId,
      label,
      online,
      draining,
      role: fleetMachine?.role ?? null,
      state,
      stateLabel: MACHINE_STATE_LABEL[state],
      stateTone: machineStateTone(state),
      runningCount: load.running,
      waitingCount: load.waiting,
      finishedCount,
      reservedMb: load.reservedMb,
      memoryUsedPercent: capacity?.usedPercent ?? null,
      tracks,
      allBlocks: blocks,
    }
  })

  // Aggregate capacity summary across machines (real fields only)
  const onlineMachines = lanes.filter((lane) => lane.online).length
  const totalMachines = lanes.length
  const runningWorkers = lanes.reduce((sum, lane) => sum + lane.runningCount, 0)
  const waitingRequests = lanes.reduce(
    (sum, lane) => sum + lane.waitingCount,
    0
  )
  const finishedInWindow = lanes.reduce(
    (sum, lane) => sum + lane.finishedCount,
    0
  )
  const reservedMb = lanes.reduce((sum, lane) => sum + lane.reservedMb, 0)

  let totalMemoryBytesSum = 0
  let availableMemoryBytesSum = 0
  let hasMemorySnapshot = false
  let highPressureMachines = 0

  for (const machine of fleet.machines) {
    if (!machine.online) continue
    const cap = capacityView(machine)
    if (cap.totalBytes !== null && cap.availableBytes !== null) {
      hasMemorySnapshot = true
      totalMemoryBytesSum += cap.totalBytes
      availableMemoryBytesSum += cap.availableBytes
    }
    if (cap.pressureLabel === 'High') highPressureMachines += 1
  }

  const usedMemoryBytes = hasMemorySnapshot
    ? Math.max(0, totalMemoryBytesSum - availableMemoryBytesSum)
    : null
  const totalMemoryBytes = hasMemorySnapshot ? totalMemoryBytesSum : null
  const memoryUsedPercent =
    usedMemoryBytes !== null &&
    totalMemoryBytes !== null &&
    totalMemoryBytes > 0
      ? Math.min(
          100,
          Math.max(0, Math.round((usedMemoryBytes / totalMemoryBytes) * 100))
        )
      : null

  const capacityTone: ToneName =
    (totalMachines > 0 && onlineMachines === 0) ||
    (memoryUsedPercent !== null && memoryUsedPercent >= 95)
      ? 'negative'
      : highPressureMachines > 0 ||
          (memoryUsedPercent !== null && memoryUsedPercent >= 85)
        ? 'warning'
        : 'positive'

  const coverageLabel =
    memoryUsedPercent !== null &&
    usedMemoryBytes !== null &&
    totalMemoryBytes !== null
      ? `${formatGiB(usedMemoryBytes)} of ${formatGiB(totalMemoryBytes)} used (${memoryUsedPercent}%) · ${onlineMachines}/${totalMachines} online`
      : `${onlineMachines} of ${totalMachines} ${totalMachines === 1 ? 'machine' : 'machines'} online · ${runningWorkers} running, ${waitingRequests} waiting`

  // Load table rows per machine
  const machineLoadRows: MachineLoadRow[] = lanes.map((lane) => {
    const fleetMachine = fleetMachineById.get(lane.machineId) ?? null
    const cap = fleetMachine ? capacityView(fleetMachine) : null
    const memoryDetail =
      cap && cap.totalBytes !== null && cap.availableBytes !== null
        ? `${formatGiB(Math.max(0, cap.totalBytes - cap.availableBytes))} / ${formatGiB(cap.totalBytes)}`
        : lane.reservedMb > 0
          ? `${formatMb(lane.reservedMb)} reserved`
          : '—'
    return {
      machineId: lane.machineId,
      label: lane.label,
      state: lane.state,
      stateLabel: lane.stateLabel,
      stateTone: lane.stateTone,
      running: lane.runningCount,
      waiting: lane.waitingCount,
      finished: lane.finishedCount,
      reservedMb: lane.reservedMb,
      memoryUsedPercent: cap?.usedPercent ?? null,
      memoryDetail,
      pressurePercent: cap?.pressure ?? null,
      pressureLabel: cap?.pressureLabel ?? 'Unknown',
      barPercent: cap?.usedPercent ?? null,
      barTone: usageBarTone(cap?.usedPercent ?? null),
    }
  })

  // Ordered queue items & admission policy gate counts
  const rawQueue = queueRows(board)
  let nextPos = 0
  const orderedRequests: OrderedQueueItem[] = rawQueue.map((row) => {
    const isHolding = HOLDING_STATES.includes(row.state)
    const isWaiting = WAITING_STATES.includes(row.state)
    if (isWaiting) nextPos += 1
    return {
      ...row,
      isHolding,
      isWaiting,
      queuePosition: isWaiting ? nextPos : null,
      waitReason: waitText(row),
      accountLabel: row.accountRef
        ? (accountsByRef.get(accountRefOf(row.accountRef))?.label ??
          row.accountRef)
        : null,
      stateTone: requestStateTone(row.state),
    }
  })

  const nextQueued = orderedRequests.filter((item) => item.isWaiting)

  const reasonCounts = new Map<ExecutionRequestReason, number>()
  for (const item of nextQueued) {
    if (!item.reasonCode) continue
    reasonCounts.set(
      item.reasonCode,
      (reasonCounts.get(item.reasonCode) ?? 0) + 1
    )
  }

  const admissionSteps: AdmissionPolicyStep[] = ADMISSION_POLICY_DEFINITION.map(
    (def) => ({
      ...def,
      waitingCount: def.reasonCodes.reduce(
        (sum, code) => sum + (reasonCounts.get(code) ?? 0),
        0
      ),
    })
  )

  // Load table rows per account (fleet accounts + any accountRef seen on requests)
  const requestsByAccount = new Map<
    string,
    { active: number; waiting: number }
  >()
  for (const item of orderedRequests) {
    if (!item.accountRef) continue
    const accountRef = accountRefOf(item.accountRef)
    const counts = requestsByAccount.get(accountRef) ?? {
      active: 0,
      waiting: 0,
    }
    if (item.isHolding) counts.active += 1
    if (item.isWaiting) counts.waiting += 1
    requestsByAccount.set(accountRef, counts)
  }

  const accountRefs = new Set<string>([
    ...accounts.map((a) => a.accountRef),
    ...requestsByAccount.keys(),
  ])

  const accountLoadRows: AccountLoadRow[] = [...accountRefs]
    .map((accountRef) => {
      const acct = accountsByRef.get(accountRef) ?? null
      const counts = requestsByAccount.get(accountRef) ?? {
        active: 0,
        waiting: 0,
      }
      const tightest = acct?.tightestWindow ?? null
      const resetPassed =
        tightest !== null &&
        tightest.resetsAt !== null &&
        tightest.resetsAt <= now
      const usedPercent =
        tightest !== null && tightest.usedPercent !== null && !resetPassed
          ? Math.min(100, Math.max(0, Math.round(tightest.usedPercent)))
          : null
      const resetsIn =
        tightest !== null && tightest.resetsAt !== null && !resetPassed
          ? Math.max(0, tightest.resetsAt - now)
          : null
      return {
        accountRef,
        label: acct?.label ?? accountRef,
        providerKey: acct?.providerKey ?? null,
        status: acct?.status ?? 'active',
        statusTone: accountStatusTone(acct?.status ?? 'active'),
        usedPercent,
        windowLabel: tightest ? formatWindowLabel(tightest) : null,
        resetText: resetsIn !== null ? formatResetDuration(resetsIn) : null,
        machineCount: acct?.machines.length ?? 0,
        activeRequests: counts.active,
        waitingRequests: counts.waiting,
        barTone: usageBarTone(usedPercent),
      }
    })
    .sort(
      (a, b) =>
        (b.usedPercent ?? -1) - (a.usedPercent ?? -1) ||
        b.activeRequests +
          b.waitingRequests -
          (a.activeRequests + a.waitingRequests) ||
        a.label.localeCompare(b.label)
    )

  const nowPercent =
    now >= windowStart && now <= windowEnd
      ? clampPercent(((now - windowStart) / windowSpan) * 100)
      : null

  const windowLabel =
    scale === 'week'
      ? `${shortDate(zone).format(windowStart * 1000)} – ${shortDate(zone).format((windowEnd - 1) * 1000)}`
      : fullDayDate(zone).format(windowStart * 1000)

  const windowSubLabel =
    scale === 'week'
      ? `Week ${isoWeekOfUtc(windowStart + zoneOffsetSeconds(windowStart, zone))} · ${zoneName(windowStart, timeZone)}`
      : `24-hour window · ${zoneName(windowStart, timeZone)}`

  const hasAnyActivity =
    lanes.length > 0 || orderedRequests.length > 0 || requestKeys.size > 0

  return {
    scale,
    windowStart,
    windowEnd,
    windowLabel,
    windowSubLabel,
    nowPercent,
    nowLabel: formatClock(now, timeZone),
    timeZone,
    ticks: buildTicks(windowStart, scale, now, zone),
    lanes,
    capacity: {
      onlineMachines,
      totalMachines,
      runningWorkers,
      waitingRequests,
      finishedInWindow,
      reservedMb,
      usedMemoryBytes,
      totalMemoryBytes,
      memoryUsedPercent,
      highPressureMachines,
      tone: capacityTone,
      coverageLabel,
    },
    machineLoad: machineLoadRows,
    accountLoad: accountLoadRows,
    admissionSteps,
    orderedRequests,
    nextQueued,
    hasAnyActivity,
  }
}
