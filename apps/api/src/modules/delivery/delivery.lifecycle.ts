import type { ExecutionStatus, RunStatus } from '@876/projects/contracts'

/** Marks the one standing Issue per project that holds unplanned hook sessions. */
export { STANDING_SESSION_ACTOR_ID as UNPLANNED_ACTOR_ID } from '@876/projects/contracts'

export const EXECUTION_STATUS_EVENTS = {
  running: 'execution.started',
  completed: 'execution.completed',
  failed: 'execution.failed',
  canceled: 'execution.canceled',
  'quota-exhausted': 'execution.quota-exhausted',
  killed: 'execution.killed',
  interrupted: 'execution.interrupted',
} as const

const RUN_TRANSITIONS: Partial<Record<RunStatus, ReadonlySet<RunStatus>>> = {
  proposed: new Set(['planning', 'canceled', 'failed']),
  planning: new Set(['ready', 'blocked', 'canceled', 'failed']),
  ready: new Set(['implementing', 'blocked', 'canceled', 'failed']),
  implementing: new Set(['verifying', 'blocked', 'canceled', 'failed']),
  // Verification can discover corrections without inventing an external blocker.
  verifying: new Set([
    'implementing',
    'completed',
    'blocked',
    'canceled',
    'failed',
  ]),
  blocked: new Set([
    'planning',
    'ready',
    'implementing',
    'verifying',
    'canceled',
    'failed',
  ]),
}

export const TRANSITIONS_TO_VERIFYING: Record<
  string,
  readonly ('planning' | 'ready' | 'implementing' | 'verifying')[]
> = {
  proposed: ['planning', 'ready', 'implementing', 'verifying'],
  planning: ['ready', 'implementing', 'verifying'],
  ready: ['implementing', 'verifying'],
  implementing: ['verifying'],
  blocked: ['verifying'],
  verifying: [],
}

/**
 * The statuses a successful completion passes through by itself, so that
 * nobody has to move a finished Run to `verifying` first. A blocked Run is
 * not finished and takes none.
 */
export function completionSteps(status: RunStatus): readonly RunStatus[] {
  return status === 'ready' || status === 'implementing'
    ? (TRANSITIONS_TO_VERIFYING[status] ?? [])
    : []
}

export const TERMINAL_RUN_STATUSES: readonly string[] = [
  'completed', 'canceled', 'failed',
]

export function isTerminalRunStatus(status: string): boolean {
  return TERMINAL_RUN_STATUSES.includes(status)
}

export function canTransitionRun(from: RunStatus, to: RunStatus): boolean {
  return (
    !isTerminalRunStatus(from) &&
    (from === to || (RUN_TRANSITIONS[from]?.has(to) ?? false))
  )
}

/** Why a Run in this status cannot be completed with a successful result. */
export function completionRefusal(status: RunStatus): string {
  return status === 'blocked'
    ? 'Run is blocked; resolve what blocks it and move it to implementing or verifying before completion.'
    : `Run must enter verifying before completion; current status is ${status}.`
}

export function runLifecycleCapabilities(status: RunStatus) {
  const completable =
    status === 'verifying' || completionSteps(status).length > 0
  return {
    allowedTransitions: [...(RUN_TRANSITIONS[status] ?? [])].filter(
      (target) => !isTerminalRunStatus(target)
    ),
    allowedCompletionResults: completable
      ? ['completed', 'partial', 'blocked', 'failed', 'canceled', 'interrupted']
      : isTerminalRunStatus(status)
        ? []
        : ['partial', 'blocked', 'failed', 'canceled', 'interrupted'],
    completionBlockers: completable ? [] : [completionRefusal(status)],
  }
}

const EXECUTION_TRANSITIONS: Partial<
  Record<ExecutionStatus, ReadonlySet<ExecutionStatus>>
> = {
  queued: new Set([
    'running',
    'canceled',
    'quota-exhausted',
    'killed',
    'interrupted',
  ]),
  running: new Set([
    'completed',
    'failed',
    'canceled',
    'quota-exhausted',
    'killed',
    'interrupted',
  ]),
}

/** Every status of an ended Execution. Sessions that end are stored as `cancelled`. */
export const TERMINAL_EXECUTION_STATUS_LIST = [
  'completed',
  'failed',
  'canceled',
  'cancelled',
  'quota-exhausted',
  'killed',
  'interrupted',
] as const

const TERMINAL_EXECUTION_STATUSES: ReadonlySet<string> = new Set(
  TERMINAL_EXECUTION_STATUS_LIST
)

export function isTerminalExecutionStatus(status: string): boolean {
  return TERMINAL_EXECUTION_STATUSES.has(status)
}

export function runtimeRecoveryClock(
  createdAt: bigint | number,
  executions: readonly {
    id: string
    status: string
    createdAt: bigint | number
    startedAt: bigint | number | null
    lastServerActivityAt?: bigint | number | null
    harnessSession?: { metadata: unknown } | null
  }[],
  timestamp: number
) {
  let latestEvidenceAt = Number(createdAt)
  let startupPending = false
  for (const execution of executions) {
    const observation =
      execution.lastServerActivityAt != null &&
      Number(execution.lastServerActivityAt) <= timestamp
        ? Number(execution.lastServerActivityAt)
        : 0
    latestEvidenceAt = Math.max(
      latestEvidenceAt,
      Number(execution.createdAt) <= timestamp
        ? Number(execution.createdAt)
        : 0,
      observation
    )
    if (
      execution.status === 'queued' &&
      timestamp - Number(execution.createdAt) < 90
    )
      startupPending = true
  }
  return { latestEvidenceAt, startupPending }
}

export function canTransitionExecution(
  from: ExecutionStatus,
  to: ExecutionStatus
): boolean {
  return from === to || (EXECUTION_TRANSITIONS[from]?.has(to) ?? false)
}

export function executionLifecycleTimestamps(
  existing: {
    startedAt: bigint | number | null
    finishedAt: bigint | number | null
  },
  requested: {
    status: string
    startedAt?: bigint | null
    finishedAt?: bigint | null
  },
  timestamp: bigint
): { startedAt?: bigint; finishedAt?: bigint } {
  const startedAt =
    existing.startedAt === null
      ? (requested.startedAt ??
        (requested.status === 'running' ? timestamp : null))
      : null
  const finishedAt =
    existing.finishedAt === null
      ? (requested.finishedAt ??
        (isTerminalExecutionStatus(requested.status) ? timestamp : null))
      : null
  return {
    ...(startedAt === null ? {} : { startedAt }),
    ...(finishedAt === null ? {} : { finishedAt }),
  }
}
