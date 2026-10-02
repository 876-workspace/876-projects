import type { ExecutionStatus } from '@876/projects/contracts'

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
