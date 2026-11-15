import { sanitizeActivityText } from '@876/projects/agent-activity'
import type { EndClass } from '@876/projects/runtime/tap'

import {
  classifyWorkerEnd,
  terminalFailureMessage,
} from '../../end-reason.js'

const MAX_EVIDENCE_CHARS = 200

export interface EndClassInput {
  exitCode: number | null
  signal: string | null
  terminal: string | null
  tail: string
  oomKilled: boolean
}

export interface EndClassResult {
  endClass: EndClass
  evidence: string
}

function sanitizeEvidence(raw: string | null | undefined, fallback: string): string {
  return (
    sanitizeActivityText(raw, MAX_EVIDENCE_CHARS) ??
    sanitizeActivityText(fallback, MAX_EVIDENCE_CHARS) ??
    fallback
  )
}

/**
 * Classifies how a harness process ended from process exit facts, kernel OOM
 * state, and the terminal stream event or tail output, reusing shared end-reason
 * patterns so all surfaces share one taxonomy.
 */
export function endClassOf(input: EndClassInput): EndClassResult {
  if (input.oomKilled) {
    return {
      endClass: 'oom',
      evidence: sanitizeEvidence(
        'Killed by the kernel out-of-memory killer.',
        'oom'
      ),
    }
  }

  const outputTail = input.terminal ?? input.tail
  const processFailed = input.exitCode !== 0 || input.signal !== null
  const end = classifyWorkerEnd({
    exitCode: input.exitCode,
    signal: input.signal,
    timedOut: false,
    startupTimedOut: false,
    reportResult: null,
    outputTail,
  })
  const rawMessage = terminalFailureMessage(outputTail, processFailed)

  if (end.reason === 'usage-limit') {
    return {
      endClass: 'quota',
      evidence: sanitizeEvidence(
        rawMessage ?? end.detail,
        'Usage quota reached.'
      ),
    }
  }

  if (end.reason === 'auth') {
    return {
      endClass: 'auth',
      evidence: sanitizeEvidence(
        rawMessage ?? end.detail,
        'Authentication required.'
      ),
    }
  }

  if (input.signal) {
    return {
      endClass: 'killed',
      evidence: sanitizeEvidence(`Ended by ${input.signal}.`, 'killed'),
    }
  }

  if (input.exitCode === 0) {
    return {
      endClass: 'ok',
      evidence: sanitizeEvidence('Exited cleanly (code 0).', 'ok'),
    }
  }

  const crashDetail =
    rawMessage ??
    end.detail ??
    (input.exitCode === null
      ? 'The process failed to start.'
      : `Exited with code ${input.exitCode}.`)
  return {
    endClass: 'crash',
    evidence: sanitizeEvidence(crashDetail, 'crash'),
  }
}
