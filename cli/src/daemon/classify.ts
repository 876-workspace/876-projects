import type { AgentEndReason } from '@876/projects/agent-end-reason'
import type { AgentSessionOutcome } from '@876/projects/contracts'
import type { RuntimeStatus } from '@876/projects'

import { classifyWorkerEnd } from '../end-reason.js'

export type ExitFacts = {
  exitCode: number | null
  signal: string | null
  /** False when the daemon was not the parent and never saw the status. */
  exitKnown: boolean
  /** Whether the child ever reported `connected` or `running`. */
  connected: boolean
  /** Only managed processes can fail to start; watched ones are already running. */
  managed: boolean
  outputTail: string
  /** Result of a worker-filed final report, if any. */
  reportResult: string | null
  maxRuntimeMs: number | null
  cause: 'exit' | 'max-runtime' | 'cancelled' | 'lost'
  /** Cancel reason or lost detail. */
  detail: string | null
}

export type ExitClassification = {
  outcome: AgentSessionOutcome
  runtimeStatus: Extract<
    RuntimeStatus,
    'exited' | 'startup_failed' | 'cancelled' | 'lost'
  >
  endReason: AgentEndReason | null
  endDetail: string | null
}

export function classifyExit(facts: ExitFacts): ExitClassification {
  if (facts.cause === 'lost')
    return {
      outcome: 'failed',
      runtimeStatus: 'lost',
      endReason: 'lost',
      endDetail: facts.detail,
    }
  if (facts.cause === 'cancelled')
    return {
      outcome: 'cancelled',
      runtimeStatus: 'cancelled',
      endReason: 'canceled',
      endDetail: `cancelled by orchestrator${facts.detail ? `: ${facts.detail}` : ''}`,
    }
  if (facts.cause === 'max-runtime')
    return {
      outcome: 'failed',
      runtimeStatus: 'exited',
      endReason: 'max-runtime',
      endDetail: `killed by maxRuntimeMs after ${facts.maxRuntimeMs} ms`,
    }
  const end = classifyWorkerEnd({
    // An unobserved exit carries no failure evidence; treat it as a clean one.
    exitCode: facts.exitKnown ? facts.exitCode : 0,
    signal: facts.exitKnown ? facts.signal : null,
    timedOut: false,
    startupTimedOut: false,
    reportResult: facts.reportResult,
    outputTail: facts.outputTail,
  })
  return {
    outcome: end.outcome,
    runtimeStatus:
      facts.managed && !facts.connected ? 'startup_failed' : 'exited',
    endReason: end.reason,
    endDetail: end.detail,
  }
}
