import type { AgentEndReason } from '@876/projects/agent-end-reason'

import type { ExitClassification } from './classify.js'

/** A worker that ends this soon after its start, without a report, never started. */
export const LAUNCH_SETTLE_MS = 15_000

/** The end reasons an orchestrator sees. They group the stored reasons. */
export type WorkerEndReason =
  | 'completed'
  | 'exited-without-report'
  | 'quota'
  | 'invalid-model'
  | 'auth'
  | 'cancelled'
  | 'oom'
  | 'lost'
  | 'crash'

const MODEL_REFUSAL =
  /(unknown|invalid|unsupported|unrecognized)\s+(model|option|flag|argument|effort)|model\b.*\b(not found|not supported|does not exist|not available)|unexpected argument/i

/** Maps a stored end reason (and the model-refusal flag when known) to the orchestrator's reason. */
export function workerEndReason(input: {
  endReason: AgentEndReason | null
  endDetail?: string | null
  modelError?: boolean
}): WorkerEndReason {
  switch (input.endReason) {
    case 'completed':
      return 'completed'
    case 'exited-without-report':
      return 'exited-without-report'
    case 'usage-limit':
      return 'quota'
    case 'auth':
      return 'auth'
    case 'canceled':
      return 'cancelled'
    case 'oom':
      return 'oom'
    case 'lost':
      return 'lost'
    case 'crashed':
      return input.modelError ||
        (input.endDetail ? MODEL_REFUSAL.test(input.endDetail) : false)
        ? 'invalid-model'
        : 'crash'
    default:
      return 'crash'
  }
}

export function classifiedEndReason(
  classification: Pick<
    ExitClassification,
    'endReason' | 'endDetail' | 'modelError'
  >
): WorkerEndReason {
  return workerEndReason(classification)
}

/** `eight76 wait` exit codes: 0 completed, 3 quota, 4 invalid-model or auth, 1 otherwise. */
export function waitExitCode(reason: WorkerEndReason | null): number {
  if (reason === 'completed') return 0
  if (reason === 'quota') return 3
  if (reason === 'invalid-model' || reason === 'auth') return 4
  return 1
}

/** One line for the end of a wait; quota names the reset time when known. */
export function formatWorkerEnd(
  reason: WorkerEndReason,
  options: { resetAt?: number | null; detail?: string | null } = {}
): string {
  const reset =
    reason === 'quota' && options.resetAt
      ? ` (resets ${new Date(options.resetAt * 1000).toISOString()})`
      : ''
  return `Ended: ${reason}${reset}${options.detail ? `: ${options.detail}` : ''}`
}
