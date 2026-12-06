/**
 * Admission policy for execution requests (plan Phase 3, D07/D08): which
 * waiting request a machine may start next. Pure, so the database layer only
 * has to serialize calls and apply the answer.
 */

export const REQUEST_STATES = [
  'requested',
  'queued',
  'blocked',
  'reserved',
  'starting',
  'running',
  'recovering',
  'completed',
  'failed',
  'cancelled',
  'expired',
] as const
export type RequestState = (typeof REQUEST_STATES)[number]

/** A request that waits for a machine to claim it. */
export const WAITING_STATES = ['requested', 'queued', 'blocked'] as const
/** A request that holds one of the machine's slots (a recovering one may still be running). */
export const HOLDING_STATES = [
  'reserved',
  'starting',
  'running',
  'recovering',
] as const
export const TERMINAL_STATES = [
  'completed',
  'failed',
  'cancelled',
  'expired',
] as const

export const REASON_CODES = [
  'MACHINE_AT_CAPACITY',
  'DEPENDENCY_PENDING',
  'ISSUE_CLAIMED',
  'SCOPE_CONFLICT',
  'OPERATION_LOCK_HELD',
  'ACCOUNT_AUTH_REQUIRED',
  'MACHINE_OFFLINE',
  /** The orchestrator already has a queued request on this machine (D08). */
  'FAIR_SHARE',
] as const
export type ReasonCode = (typeof REASON_CODES)[number]

/** How the process of a request ended. An OOM kill is never `quota`. */
export const REQUEST_EXIT_CLASSES = [
  'completed',
  'failed',
  'cancelled',
  'quota',
  'auth',
  'oom',
  'external-kill',
  'machine-lost',
  'unknown',
] as const
export type RequestExitClass = (typeof REQUEST_EXIT_CLASSES)[number]

export const REQUEST_EXPIRY_SECONDS = 2 * 3600
/** A reservation the daemon does not acknowledge with a started process lapses. */
export const RESERVATION_LEASE_SECONDS = 120
/** A running request's lease; every claim call from its machine renews it. */
export const RUNNING_LEASE_SECONDS = 600
export type MachineCapacity = {
  maxWorkers: number
}

export type WaitingRequest = {
  id: string
  orchestratorId: string
  createdAt: number
  /** A wait the server or the machine already knows (claim, dependency, lock, auth). */
  gate?: { code: ReasonCode; detail: string } | null
}

export type Occupancy = {
  /** Requests holding a slot on the machine. */
  holding: number
}

export type Wait = { code: ReasonCode; detail: string }
export type ClaimDecision = {
  winnerId: string | null
  waits: Map<string, Wait>
  /** Notes on a request that is not held: fair share warns. */
  warnings: Map<string, Wait[]>
}

export function decideClaim(input: {
  waiting: readonly WaitingRequest[]
  occupancy: Occupancy
  capacity: MachineCapacity
}): ClaimDecision {
  const { capacity, occupancy } = input
  const waits = new Map<string, Wait>()
  const warnings = new Map<string, Wait[]>()
  const warn = (id: string, wait: Wait) =>
    warnings.set(id, [...(warnings.get(id) ?? []), wait])
  const ordered = [...input.waiting].sort(
    (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id)
  )

  // Fair share warns: every request of an orchestrator stays eligible.
  const queuedByOrchestrator = new Map<string, number>()
  const eligible: WaitingRequest[] = []
  for (const request of ordered) {
    const ahead = queuedByOrchestrator.get(request.orchestratorId) ?? 0
    queuedByOrchestrator.set(request.orchestratorId, ahead + 1)
    if (ahead > 0)
      warn(request.id, {
        code: 'FAIR_SHARE',
        detail: `orchestrator already has ${ahead} queued request${ahead === 1 ? '' : 's'} on this machine (limit 1)`,
      })
    if (request.gate) {
      waits.set(request.id, request.gate)
      continue
    }
    eligible.push(request)
  }

  if (occupancy.holding >= capacity.maxWorkers) {
    const detail = `${occupancy.holding} workers hold the machine's ${capacity.maxWorkers} slots`
    for (const request of eligible)
      waits.set(request.id, { code: 'MACHINE_AT_CAPACITY', detail })
    return { winnerId: null, waits, warnings }
  }

  const [winner, ...next] = eligible
  const winnerId = winner?.id ?? null
  for (const request of next)
    waits.set(request.id, {
      code: 'MACHINE_AT_CAPACITY',
      detail: 'another request was admitted first',
    })
  return { winnerId, waits, warnings }
}

/** The request state a wait puts a request in: a gate on the work itself blocks it, a full machine only queues it. */
export function waitState(code: ReasonCode): 'queued' | 'blocked' {
  switch (code) {
    case 'MACHINE_AT_CAPACITY':
    case 'FAIR_SHARE':
      return 'queued'
    default:
      return 'blocked'
  }
}

export function exitState(
  exitClass: RequestExitClass
): 'completed' | 'cancelled' | 'failed' {
  if (exitClass === 'completed') return 'completed'
  if (exitClass === 'cancelled') return 'cancelled'
  return 'failed'
}
