import type { ExecutionStatus, RunStatus } from '@876/projects/contracts'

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

export function isTerminalRunStatus(status: string): boolean {
  return status === 'completed' || status === 'canceled' || status === 'failed'
}

export function canTransitionRun(from: RunStatus, to: RunStatus): boolean {
  return (
    !isTerminalRunStatus(from) &&
    (from === to || (RUN_TRANSITIONS[from]?.has(to) ?? false))
  )
}

export function runLifecycleCapabilities(status: RunStatus) {
  return {
    allowedTransitions: [...(RUN_TRANSITIONS[status] ?? [])],
    allowedCompletionResults:
      status === 'verifying'
        ? ['completed', 'partial', 'blocked', 'failed', 'canceled']
        : [],
    completionBlockers:
      status === 'verifying'
        ? []
        : [
            `Run must enter verifying before completion; current status is ${status}.`,
          ],
  }
}

const EXECUTION_TRANSITIONS: Partial<
  Record<ExecutionStatus, ReadonlySet<ExecutionStatus>>
> = {
  queued: new Set(['running', 'canceled', 'quota-exhausted', 'killed']),
  running: new Set([
    'completed',
    'failed',
    'canceled',
    'quota-exhausted',
    'killed',
  ]),
}

const TERMINAL_EXECUTION_STATUSES: ReadonlySet<string> = new Set([
  'completed',
  'failed',
  'canceled',
  'quota-exhausted',
  'killed',
])

export function isTerminalExecutionStatus(status: string): boolean {
  return TERMINAL_EXECUTION_STATUSES.has(status)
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
