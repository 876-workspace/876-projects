import type { ProjectsClient } from './client.js'
import type {
  ExecutionBoard,
  ExecutionBoardRequest,
} from './execution-requests.js'
import {
  quotaCheckIn,
  unlinkedInstallsNote,
  type FleetStatus,
} from './machines.js'
import type { IssueClaimLine } from './types/issue-claims.js'

/**
 * The fleet digest an orchestrator reads at check-in (plan Phase 4): at most
 * 15 lines including its revision line, a revision, and a cursor so the next read returns only changes.
 * It is built from three server reads (fleet, claims, board) and never from a
 * model turn. Entries carry a stable `value` (no ages, memory rounded) that
 * decides the revision, and a `line` that may show ages.
 */
/** Body lines; the revision line makes the section 15. */
export const FLEET_DIGEST_MAX_LINES = 14
export const NO_RELEVANT_CHANGES = 'No relevant changes'

export interface FleetDigestEntry {
  /** `machine:<id>`, `account:<ref>`, `claim:<id>`, `mine:<key>`, `others`. */
  key: string
  section: 'machine' | 'account' | 'claim' | 'mine' | 'others'
  /** What the revision is computed from. */
  value: string
  line: string
}

export interface FleetDigestCaller {
  /** The caller's own orchestrator Execution; its queued requests are listed. */
  executionId?: string | null
  /** Projects the caller works in; their claims are listed. */
  projectIds?: readonly string[]
  /** Repository-relative paths the caller will change; overlapping claims elsewhere are listed. */
  paths?: readonly string[]
}

export interface FleetDigestInput {
  fleet: FleetStatus | null
  claims: readonly IssueClaimLine[] | null
  board: ExecutionBoard | null
  caller?: FleetDigestCaller
  now?: number
}

export interface FleetDigest {
  revision: string
  entries: FleetDigestEntry[]
  /** The full digest body, at most `FLEET_DIGEST_MAX_LINES` lines. */
  lines: string[]
}

/** Stored by a reader to answer "what changed since the revision I last saw". */
export interface FleetDigestCursor {
  revision: string
  values: Record<string, string>
}

const MAX_CLAIM_LINES = 5
const MAX_MINE_LINES = 3

function hash(text: string): string {
  // cyrb53: small, deterministic, no platform crypto needed.
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

const duration = (seconds: number) =>
  seconds < 3600
    ? `${Math.max(1, Math.round(seconds / 60))}m`
    : seconds < 86400
      ? `${Math.round(seconds / 3600)}h`
      : `${Math.round(seconds / 86400)}d`

const RUNNING_STATES = new Set([
  'reserved',
  'starting',
  'running',
  'recovering',
])

/**
 * A board machine's running workers and waiting requests. Rex and delegated
 * workers have no queue request, so the daemon's worker count (the one free
 * slots follow from) leads. Requests holding a slot are its lower bound, so a
 * started request is counted once.
 */
export function machineWorkerCounts(
  requests: readonly Pick<ExecutionBoardRequest, 'state'>[],
  reportedWorkers: number | undefined
): { running: number; waiting: number } {
  const holding = requests.filter((r) => RUNNING_STATES.has(r.state)).length
  return {
    running: Math.max(holding, reportedWorkers ?? 0),
    waiting: requests.length - holding,
  }
}

function globToPrefix(glob: string): string {
  const cut = glob.search(/[*?[{]/)
  return (cut === -1 ? glob : glob.slice(0, cut)).replace(/\/+$/, '')
}

/** True when two path scopes (globs or paths) can touch the same file. */
function scopesOverlap(a: readonly string[], b: readonly string[]): boolean {
  if (a.length === 0 || b.length === 0) return false
  for (const left of a.map(globToPrefix))
    for (const right of b.map(globToPrefix))
      if (
        left === '' ||
        right === '' ||
        left === right ||
        left.startsWith(`${right}/`) ||
        right.startsWith(`${left}/`)
      )
        return true
  return false
}

function machineEntries(
  fleet: FleetStatus,
  board: ExecutionBoard | null
): FleetDigestEntry[] {
  const byMachine = new Map(
    (board?.machines ?? []).map((machine) => [machine.machineId, machine])
  )
  return fleet.machines.map((machine) => {
    const onBoard = byMachine.get(machine.id)
    const snapshot = machine.snapshot
    // An offline machine's last sample says nothing about what runs now.
    const { running, waiting } = machineWorkerCounts(
      onBoard?.requests ?? [],
      machine.online
        ? (onBoard?.workerHeadroom ?? snapshot?.workerHeadroom)?.workers
        : undefined
    )
    const freeGb = snapshot ? snapshot.availableMemoryBytes / 1024 ** 3 : null
    const totalGb = snapshot ? snapshot.totalMemoryBytes / 1024 ** 3 : null
    const state = !machine.online
      ? 'offline'
      : machine.draining
        ? 'draining'
        : 'online'
    const memory =
      freeGb === null || totalGb === null
        ? 'memory unknown'
        : `${freeGb.toFixed(1)}/${totalGb.toFixed(1)} GB free`
    return {
      key: `machine:${machine.id}`,
      section: 'machine' as const,
      // Memory moves constantly; only whole-GB changes move the revision.
      value: `${state}|${running}|${waiting}|${freeGb === null ? '?' : Math.floor(freeGb)}`,
      line: `${machine.label} ${state}, ${running} running${waiting ? `, ${waiting} waiting` : ''}, ${memory}`,
    }
  })
}

function accountEntries(fleet: FleetStatus, now: number): FleetDigestEntry[] {
  const quota = quotaCheckIn(
    fleet.accounts ?? [],
    now,
    fleet.suspendedRoutes ?? []
  )
  const accounts = fleet.accounts ?? []
  return quota.accounts.map((reading) => {
    const account = accounts.find(
      (row) => row.accountRef === reading.accountRef
    )
    const signedOut = (fleet.suspendedRoutes ?? []).some(
      (route) =>
        route.status === 'suspended' &&
        route.reason === 'auth' &&
        route.accountRef === reading.accountRef
    )
    const exhausted =
      account?.status === 'exhausted' ||
      reading.windows.some((window) => window.remainingPercent <= 0)
    const tightest = reading.windows[0]
    const resets = (account?.windows ?? [])
      .filter(
        (row) =>
          row.state === 'exhausted' &&
          row.resetsAt !== null &&
          row.resetsAt > now
      )
      .map((row) => row.resetsAt as number)
    const reset = resets.length ? Math.max(...resets) : null
    const state = signedOut
      ? 'signed out'
      : exhausted
        ? `exhausted${reset ? `, resets in ${duration(reset - now)}` : ''}`
        : tightest
          ? `${Math.round(tightest.remainingPercent)}% left${reading.stale ? ' (stale)' : ''}`
          : 'unknown'
    const bucket = Math.round((tightest?.remainingPercent ?? -1) / 10)
    return {
      key: `account:${reading.accountRef}`,
      section: 'account' as const,
      value: `${signedOut ? 'auth' : exhausted ? 'exhausted' : 'ok'}|${bucket}|${reset ?? ''}|${reading.stale ? 's' : ''}${reading.unlinkedInstalls ? `|${reading.unlinkedInstalls}` : ''}`,
      line: `${reading.label}${unlinkedInstallsNote(reading.unlinkedInstalls)} ${state}`,
    }
  })
}

function claimEntries(
  claims: readonly IssueClaimLine[],
  caller: FleetDigestCaller
): FleetDigestEntry[] {
  const projects = new Set(caller.projectIds ?? [])
  const paths = caller.paths ?? []
  // The server returns only claims on Projects the caller can read. With no
  // known Project or paths, every readable claim is relevant (capped below).
  const unscoped = projects.size === 0 && paths.length === 0
  const relevant = claims.filter(
    (claim) =>
      unscoped ||
      projects.has(claim.projectId) ||
      scopesOverlap(claim.scopePaths, paths)
  )
  return relevant.slice(0, MAX_CLAIM_LINES).map((claim) => ({
    key: `claim:${claim.id}`,
    section: 'claim' as const,
    value: `${claim.issueId}|${claim.sessionId}`,
    line: claim.line,
  }))
}

function requestLine(
  request: ExecutionBoardRequest,
  labels: Map<string, string>
) {
  const where = request.machineId
    ? (labels.get(request.machineId) ?? request.machineId)
    : 'no machine'
  const why = request.reasonCode ? ` ${request.reasonCode}` : ''
  return `${request.issueIdentifier ?? request.issueId} ${request.state} on ${where}${why}`
}

function boardEntries(
  board: ExecutionBoard,
  caller: FleetDigestCaller
): FleetDigestEntry[] {
  const labels = new Map(board.machines.map((m) => [m.machineId, m.label]))
  const open = board.machines
    .flatMap((machine) => machine.requests)
    .filter((request) => !RUNNING_STATES.has(request.state))
  const mine = open.filter(
    (request) =>
      caller.executionId != null &&
      request.orchestratorId === caller.executionId
  )
  const others = open.length - mine.length
  const entries: FleetDigestEntry[] = mine
    .slice(0, MAX_MINE_LINES)
    .map((r) => ({
      key: `mine:${r.key}`,
      section: 'mine' as const,
      value: `${r.state}|${r.machineId ?? ''}|${r.reasonCode ?? ''}`,
      line: `Yours: ${requestLine(r, labels)}`,
    }))
  if (others > 0)
    entries.push({
      key: 'others',
      section: 'others',
      value: String(others),
      line: `${others} other request${others === 1 ? '' : 's'} queued`,
    })
  return entries
}

/** The digest lines: machines, one accounts line, claims, own requests, others' count. */
function renderLines(entries: readonly FleetDigestEntry[]): string[] {
  const lines: string[] = []
  for (const entry of entries.filter((e) => e.section === 'machine'))
    lines.push(entry.line)
  const accounts = entries.filter((e) => e.section === 'account')
  if (accounts.length)
    lines.push(`Accounts: ${accounts.map((e) => e.line).join('; ')}`)
  for (const section of ['claim', 'mine', 'others'] as const)
    for (const entry of entries.filter((e) => e.section === section))
      lines.push(entry.line)
  if (lines.length <= FLEET_DIGEST_MAX_LINES) return lines
  const kept = lines.slice(0, FLEET_DIGEST_MAX_LINES - 1)
  return [...kept, `+${lines.length - kept.length} more (eight76 fleet board)`]
}

export function buildFleetDigest(input: FleetDigestInput): FleetDigest {
  const now = input.now ?? Math.floor(Date.now() / 1000)
  const caller = input.caller ?? {}
  const entries: FleetDigestEntry[] = [
    ...(input.fleet ? machineEntries(input.fleet, input.board) : []),
    ...(input.fleet ? accountEntries(input.fleet, now) : []),
    ...(input.claims ? claimEntries(input.claims, caller) : []),
    ...(input.board ? boardEntries(input.board, caller) : []),
  ]
  const lines = renderLines(entries)
  const revision = hash(
    entries
      .map((entry) => `${entry.key}=${entry.value}`)
      .sort()
      .join('\n')
  )
  return {
    revision,
    entries,
    lines: lines.length ? lines : ['Fleet: unavailable'],
  }
}

export function cursorOf(digest: FleetDigest): FleetDigestCursor {
  return {
    revision: digest.revision,
    values: Object.fromEntries(digest.entries.map((e) => [e.key, e.value])),
  }
}

/**
 * What to show a reader that last saw `previous`:
 * - same revision: exactly `No relevant changes`;
 * - a known older revision: only the entries that changed (`+` new or moved,
 *   `-` gone);
 * - no cursor (first read, or one this reader no longer holds): the full digest.
 */
export function fleetDigestFor(
  digest: FleetDigest,
  previous: FleetDigestCursor | null | undefined
): { revision: string; text: string; changed: boolean; full: boolean } {
  if (!previous)
    return {
      revision: digest.revision,
      text: digest.lines.join('\n'),
      changed: true,
      full: true,
    }
  if (previous.revision === digest.revision)
    return {
      revision: digest.revision,
      text: NO_RELEVANT_CHANGES,
      changed: false,
      full: false,
    }
  const now = new Map(digest.entries.map((e) => [e.key, e]))
  const lines: string[] = []
  for (const entry of digest.entries)
    if (previous.values[entry.key] !== entry.value)
      lines.push(`+ ${entry.line}`)
  for (const key of Object.keys(previous.values))
    if (!now.has(key)) lines.push(`- ${key.replace(/^[a-z]+:/, '')} gone`)
  return {
    revision: digest.revision,
    text: (lines.length
      ? lines.slice(0, FLEET_DIGEST_MAX_LINES)
      : [NO_RELEVANT_CHANGES]
    ).join('\n'),
    changed: lines.length > 0,
    full: false,
  }
}

/** Where a delegated request went and why, or what it waits for. */
export function placementLine(
  board: ExecutionBoard | null,
  key: string,
  fallbackQueuedReason?: string | null
): string | null {
  for (const machine of board?.machines ?? []) {
    const request = machine.requests.find((r) => r.key === key)
    if (!request) continue
    if (RUNNING_STATES.has(request.state))
      return `Placed on ${machine.label} (${request.state})${request.reasonDetail ? `: ${request.reasonDetail}` : ''}.`
    return `Waiting on ${machine.label}: ${request.reasonCode ?? request.state}${request.reasonDetail ? ` (${request.reasonDetail})` : ''}.`
  }
  return fallbackQueuedReason ? `Waiting: ${fallbackQueuedReason}.` : null
}

/** Fleet events a watcher may deliver; routine samples never are. */
export type FleetEvent =
  | { kind: 'claim.started' | 'claim.released'; key: string; line: string }
  | { kind: 'account.quotaExhausted'; key: string; line: string }
  | { kind: 'machine.offline'; key: string; line: string }
  | {
      kind: 'execution.admitted' | 'execution.blocked'
      key: string
      line: string
    }

/**
 * Events between two digest states. Memory and percentage drift, ages and
 * other routine sample changes produce nothing.
 */
export function detectFleetEvents(
  previous: FleetDigestCursor,
  current: FleetDigest
): FleetEvent[] {
  const events: FleetEvent[] = []
  const now = new Map(current.entries.map((e) => [e.key, e]))
  for (const entry of current.entries) {
    const before = previous.values[entry.key]
    if (before === entry.value) continue
    if (entry.section === 'claim' && before === undefined)
      events.push({ kind: 'claim.started', key: entry.key, line: entry.line })
    else if (entry.section === 'account') {
      const was = before?.split('|')[0]
      const is = entry.value.split('|')[0]
      if (is === 'exhausted' && was !== 'exhausted')
        events.push({
          kind: 'account.quotaExhausted',
          key: entry.key,
          line: entry.line,
        })
    } else if (entry.section === 'machine') {
      const was = before?.split('|')[0]
      if (entry.value.startsWith('offline|') && was !== 'offline')
        events.push({
          kind: 'machine.offline',
          key: entry.key,
          line: entry.line,
        })
    } else if (entry.section === 'mine') {
      const state = entry.value.split('|')[0]
      if (state === 'blocked')
        events.push({
          kind: 'execution.blocked',
          key: entry.key,
          line: entry.line,
        })
    }
  }
  for (const key of Object.keys(previous.values)) {
    if (now.has(key)) continue
    if (key.startsWith('claim:'))
      events.push({
        kind: 'claim.released',
        key,
        line: `${key.slice(6)} released`,
      })
    else if (key.startsWith('mine:'))
      events.push({
        kind: 'execution.admitted',
        key,
        line: `${key.slice(5)} left the queue`,
      })
  }
  return events
}

/**
 * The fleet digest: three reads in parallel (fleet, live claims, board), each
 * bounded to 3 s. The fleet is read first and, without it, nothing else is; a
 * failed claims or board read leaves only its part out. The server limits every read to what the caller may see.
 */
export async function readFleetDigest(
  client: ProjectsClient,
  organizationId: string,
  caller: FleetDigestCaller,
  /** A fleet read the caller already made, so it is not fetched twice. */
  fleetRead?: Promise<FleetStatus | null>
): Promise<FleetDigest | null> {
  const signal = () => AbortSignal.timeout(3000)
  const fleet = await (fleetRead ??
    client.delivery.fleet
      .retrieve(organizationId, { signal: signal() })
      .then((result) => result.data)
      .catch(() => null))
  // No fleet means the server is down or refused the caller: read nothing more.
  if (!fleet) return null
  const [claims, board] = await Promise.all([
    client.agentSessions
      .claims(organizationId, { limit: 50 }, { signal: signal() })
      .then((result) => result.data?.claims ?? null)
      .catch(() => null),
    client.delivery.machines
      .executionBoard(organizationId, { signal: signal() })
      .then((result) => result.data)
      .catch(() => null),
  ])
  return buildFleetDigest({ fleet, claims, board, caller })
}

/** Where a delegated worker went and why, or what it waits for; null when the board cannot be read. */
export async function readPlacement(
  client: ProjectsClient,
  organizationId: string,
  executionId: string,
  queuedReason?: string | null
): Promise<string | null> {
  const board = await client.delivery.machines
    .executionBoard(organizationId, { signal: AbortSignal.timeout(2000) })
    .then((result) => result.data)
    .catch(() => null)
  return placementLine(board, executionId, queuedReason)
}
