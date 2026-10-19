import type { ExecutionDisplayState } from '@876/projects/runtime/display-state'

/**
 * Client display helpers only. Business classification lives in the
 * server-computed display state; this maps states to UI labels.
 */
export function displayStateLabel(state: ExecutionDisplayState): string {
  switch (state) {
    case 'completed':
      return 'Completed'
    case 'failed':
      return 'Failed'
    case 'canceled':
      return 'Canceled'
    case 'interrupted':
      return 'Interrupted'
    case 'blocked':
      return 'Blocked'
    case 'paused':
      return 'Paused'
    case 'needs-approval':
      return 'Awaiting approval'
    case 'quota-exhausted':
      return 'Usage exhausted'
    case 'verifying':
      return 'Verifying'
    case 'working':
      return 'Live'
    case 'starting':
      return 'Starting'
    case 'idle':
      return 'Idle'
    case 'quiet':
      return 'Quiet'
    case 'telemetry-blind':
      return 'Telemetry blind'
    case 'telemetry-degraded':
      return 'Telemetry degraded'
    case 'telemetry-lost':
      return 'Telemetry lost'
    case 'unconfirmed-abandoned':
      return 'Unconfirmed abandoned'
  }
}
