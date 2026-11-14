import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

import { sanitizeActivityText } from '@876/projects/agent-activity'
import type { AgentEndReason, EndClass } from '@876/projects/agent-end-reason'
import type { AgentSessionOutcome } from '@876/projects/contracts'
import type { RuntimeStatus } from '@876/projects'

import { classifyWorkerEnd } from '../end-reason.js'
import { parseQuotaReset } from './quota.js'

const exec = promisify(execFile)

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
  /** The kernel log names this process as an out-of-memory kill. */
  oomKilled?: boolean
  /** Unix seconds; quota reset times are relative to it. */
  now?: number
}

/** The limit wording a harness prints, as the worker scripts matched it. */
const LIMIT_LINE =
  /(usage limit|quota (?:reached|exceeded|exhausted)|RESOURCE_EXHAUSTED|rate.?limit)[^\n]*/i

export type ExitClassification = {
  outcome: AgentSessionOutcome
  runtimeStatus: Extract<
    RuntimeStatus,
    'exited' | 'startup_failed' | 'cancelled' | 'lost'
  >
  endReason: AgentEndReason | null
  endDetail: string | null
  endClass: EndClass
  /** The limit text and reset time when the end was a quota stop. */
  quota: { limitText: string | null; resetAt: number | null } | null
}

/**
 * Whether the kernel log names `pid` as an out-of-memory kill since
 * `sinceMs`. Unreadable logs mean "no": a kill signal then stays `killed`.
 */
export async function kernelOomKilled(
  pid: number,
  sinceMs: number,
  read: (sinceSeconds: number) => Promise<string> = readKernelLog
): Promise<boolean> {
  try {
    const log = await read(Math.floor(sinceMs / 1000))
    return new RegExp(
      `Killed process ${pid}\\b|oom-kill:.*\\bpid=${pid}\\b|Out of memory: Kill(?:ed)? process ${pid}\\b`
    ).test(log)
  } catch {
    return false
  }
}

async function readKernelLog(sinceSeconds: number): Promise<string> {
  try {
    return (
      await exec(
        'journalctl',
        ['-k', '-o', 'cat', `--since=@${sinceSeconds}`],
        {
          timeout: 5000,
          maxBuffer: 4_000_000,
        }
      )
    ).stdout
  } catch {
    return (await exec('dmesg', [], { timeout: 5000, maxBuffer: 4_000_000 }))
      .stdout
  }
}

export function classifyExit(facts: ExitFacts): ExitClassification {
  if (facts.cause === 'lost')
    return {
      outcome: 'failed',
      runtimeStatus: 'lost',
      endReason: 'lost',
      endDetail: facts.detail,
      endClass: 'lost',
      quota: null,
    }
  if (facts.cause === 'cancelled')
    return {
      outcome: 'cancelled',
      runtimeStatus: 'cancelled',
      endReason: 'canceled',
      endDetail: `cancelled by orchestrator${facts.detail ? `: ${facts.detail}` : ''}`,
      endClass: 'killed',
      quota: null,
    }
  if (facts.cause === 'max-runtime')
    return {
      outcome: 'failed',
      runtimeStatus: 'exited',
      endReason: 'max-runtime',
      endDetail: `killed by maxRuntimeMs after ${facts.maxRuntimeMs} ms`,
      endClass: 'killed',
      quota: null,
    }
  const runtimeStatus =
    facts.managed && !facts.connected ? 'startup_failed' : 'exited'
  if (facts.oomKilled && facts.exitKnown && facts.signal === 'SIGKILL')
    return {
      outcome: 'failed',
      runtimeStatus,
      endReason: 'oom',
      endDetail: 'Killed by the kernel out-of-memory killer.',
      endClass: 'oom',
      quota: null,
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
  const quota =
    end.reason === 'usage-limit'
      ? {
          limitText: limitText(facts.outputTail) ?? end.detail,
          resetAt: parseQuotaReset(facts.outputTail, facts.now),
        }
      : null
  return {
    outcome: end.outcome,
    runtimeStatus,
    endReason: end.reason,
    endDetail: end.detail,
    endClass: endClassOf(facts, end),
    quota,
  }
}

function limitText(outputTail: string): string | null {
  const line = LIMIT_LINE.exec(outputTail)?.[0]
  return line ? sanitizeActivityText(line, 150) : null
}

function endClassOf(
  facts: ExitFacts,
  end: { outcome: AgentSessionOutcome; reason: AgentEndReason | null }
): EndClass {
  if (end.reason === 'usage-limit') return 'quota'
  // A filed completed report is the worker's word; teardown signals do not overrule it.
  if (end.reason === 'completed') return 'ok'
  if (facts.exitKnown && facts.signal) return 'killed'
  return end.outcome === 'completed' || end.outcome === 'handed_off'
    ? 'ok'
    : 'error'
}
