import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

import type { AgentEndReason, EndClass } from '@876/projects/agent-end-reason'
import type { AgentSessionOutcome } from '@876/projects/contracts'
import type { RuntimeStatus } from '@876/projects'

import { describeFailureCause } from '@876/projects/agent-daemon'
import { classifyWorkerEnd } from '../end-reason.js'
import { parseQuotaReset } from './quota.js'
import { parseHarnessEnd, type QuotaLaunch } from './quota-parsers.js'
import type { BucketMap } from './buckets.js'

const exec = promisify(execFile)

export type ExitFacts = {
  exitCode: number | null
  signal: string | null
  /** False when the daemon was not the parent and never saw the status. */
  exitKnown: boolean
  /** Whether the child ever reported `connected` or `running`. */
  connected: boolean
  /** Observer registration was refused by 876 while the managed process was alive. */
  observerRefused?: boolean
  /** Managed process exited with failure before running past startup. */
  diedDuringStartup?: boolean
  /** Only managed processes can fail to start; watched ones are already running. */
  managed: boolean
  /**
   * The worker did work without ever connecting to 876: it changed files,
   * wrote its report file or ran past the startup window and exited cleanly.
   */
  worked?: boolean
  /**
   * 876 saw no sign of work for the whole run: no session bound, no activity,
   * no changed files, no report file and no filed report.
   */
  noWork?: boolean
  outputTail: string
  /** Result of a worker-filed final report, if any. */
  reportResult: string | null
  maxRuntimeMs: number | null
  cause: 'exit' | 'max-runtime' | 'cancelled' | 'lost' | 'dependency-failed'
  /** Cancel reason or lost detail. */
  detail: string | null
  /**
   * The kernel log names this worker, a process it started or its scope's
   * cgroup in an out-of-memory kill during its life.
   */
  oomKilled?: boolean
  /** Unix seconds; quota reset times are relative to it. */
  now?: number
  launch?: QuotaLaunch
  buckets?: BucketMap
}

export type ExitClassification = {
  outcome: AgentSessionOutcome
  runtimeStatus: Extract<
    RuntimeStatus,
    'exited' | 'startup_failed' | 'cancelled' | 'lost'
  >
  endReason: AgentEndReason | null
  endDetail: string | null
  endClass: EndClass
  /** True when the harness itself rejected the requested model. */
  modelError?: boolean
  /** The limit text and reset time when the end was a quota stop. */
  quota: {
    limitText: string | null
    resetAt: number | null
    bucket?: string
    windowKind?: string
    windowInferred?: boolean
  } | null
  /** The worker's reports could not be read, so whether it finished is unknown. */
  reportsUnknown?: true
}

/**
 * The end of a worker whose reports could not be read. Neither failed nor never
 * started: it may have filed its report, and Projects decides from what it has.
 */
export function endedWithReportsUnknown(exit: {
  code: number | null
  signal: string | null
}): ExitClassification {
  const ended = exit.signal
    ? `Ended by ${exit.signal}.`
    : exit.code === null
      ? 'The process ended and nothing saw how.'
      : `Exited with code ${exit.code}.`
  return {
    outcome: 'handed_off',
    runtimeStatus: 'exited',
    endReason: null,
    endDetail: `${ended} Its reports could not be read, so whether it filed one is unknown.`,
    endClass: exit.code === 0 ? 'ok' : 'killed',
    quota: null,
    reportsUnknown: true,
  }
}

/** What an out-of-memory kill may name for one worker: its pids and its scope unit. */
export type OomTarget = {
  /** The worker and every descendant seen under it. */
  pids: readonly number[]
  /** The worker's systemd scope (`eight76-worker-….scope`) when it has one. */
  unit: string | null
}

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Whether the kernel log names one of the worker's processes, or its scope's
 * cgroup, in an out-of-memory kill since `sinceMs`. Unreadable logs mean "no".
 */
export async function kernelOomKilled(
  target: OomTarget,
  sinceMs: number,
  read: (sinceSeconds: number) => Promise<string> = readKernelLog
): Promise<boolean> {
  if (!target.pids.length && !target.unit) return false
  try {
    const log = await read(Math.floor(sinceMs / 1000))
    const pids = target.pids.join('|')
    const patterns = [
      ...(pids
        ? [
            `Killed process (?:${pids})\\b`,
            `oom-kill:.*\\bpid=(?:${pids})\\b`,
            `Out of memory: Kill(?:ed)? process (?:${pids})\\b`,
          ]
        : []),
      ...(target.unit
        ? [`oom-kill:.*\\btask_memcg=[^,]*/${escapeRegExp(target.unit)}\\b`]
        : []),
    ]
    return new RegExp(patterns.join('|')).test(log)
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
  if (facts.cause === 'dependency-failed')
    return {
      outcome: 'failed',
      runtimeStatus: 'startup_failed',
      endReason: 'crashed',
      endDetail: facts.detail ?? 'Dependency check failed before start.',
      endClass: 'crash',
      quota: null,
    }
  // A worker that filed its own report before vanishing ended on its word, not lost.
  if (facts.cause === 'lost' && facts.reportResult === null)
    return {
      outcome: 'failed',
      runtimeStatus: 'lost',
      endReason: 'lost',
      endDetail: facts.detail,
      endClass: 'crash',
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
  // A managed process whose exit nobody saw and that filed no report is lost,
  // not a clean exit: the daemon restarted, or the process was killed from outside.
  if (
    facts.managed &&
    !facts.exitKnown &&
    facts.cause === 'exit' &&
    facts.reportResult === null &&
    !facts.worked
  )
    return {
      outcome: 'failed',
      runtimeStatus: 'lost',
      endReason: 'lost',
      endDetail: 'The process ended and nothing saw how; it filed no report.',
      endClass: 'crash',
      quota: null,
    }
  const neverStarted =
    facts.exitKnown && facts.exitCode === null && facts.signal === null
  const failedExit =
    facts.exitKnown &&
    ((facts.exitCode !== null && facts.exitCode !== 0) || facts.signal !== null)
  const startupFailed =
    facts.managed &&
    !facts.connected &&
    !facts.worked &&
    (neverStarted ||
      !facts.observerRefused ||
      (failedExit && facts.diedDuringStartup === true))
  const runtimeStatus = startupFailed ? 'startup_failed' : 'exited'
  // An OOM kill anywhere in the worker's tree, then a failed end: the build's
  // kill took the worker down (directly, or by SIGTERM from its scope).
  if (facts.oomKilled && failedExit && facts.reportResult !== 'completed')
    return {
      outcome: 'failed',
      runtimeStatus,
      endReason: 'oom',
      endDetail: 'Killed by the kernel out-of-memory killer.',
      endClass: 'oom',
      quota: null,
    }
  // A clean exit that left no trace (no session, activity, changes or report)
  // did no work; calling it an ordinary exit hides a broken launch.
  if (
    facts.managed &&
    facts.noWork &&
    facts.cause === 'exit' &&
    facts.exitKnown &&
    facts.exitCode === 0 &&
    facts.signal === null &&
    facts.reportResult === null
  )
    return {
      outcome: 'failed',
      runtimeStatus,
      endReason: 'no-work',
      endDetail:
        'Exited 0 without binding a session, recording activity, changing files or filing a report.',
      endClass: 'crash',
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
  const parsed =
    facts.launch && facts.reportResult !== 'completed' && facts.cause === 'exit'
      ? parseHarnessEnd({
          exitCode: facts.exitKnown ? facts.exitCode : 0,
          signal: facts.exitKnown ? facts.signal : null,
          tail: facts.outputTail,
          launch: facts.launch,
          now: facts.now,
          buckets: facts.buckets,
        })
      : null
  const modelError =
    parsed?.class === 'model' ||
    ((!parsed || parsed.class === 'none') && Boolean(end.modelError))
  if (modelError) {
    end.reason = 'crashed'
    end.outcome = 'failed'
    end.detail = parsed?.evidence || end.detail
  } else if (parsed && (parsed.class === 'quota' || parsed.class === 'auth')) {
    end.reason = parsed.class === 'quota' ? 'usage-limit' : 'auth'
    end.outcome = 'failed'
    end.detail = parsed.evidence
  }
  const refusal = describeFailureCause(facts.outputTail)
  if (
    refusal.kind === 'billing' &&
    facts.cause === 'exit' &&
    facts.exitCode !== 0 &&
    facts.reportResult !== 'completed'
  ) {
    // A billing refusal is an account problem: no retry on it can succeed.
    end.reason = 'auth'
    end.outcome = 'failed'
    end.detail = refusal.text
  }
  const quota =
    end.reason === 'usage-limit'
      ? {
          limitText: end.detail,
          resetAt:
            parsed?.resetsAt ?? parseQuotaReset(facts.outputTail, facts.now),
          ...(parsed?.bucket ? { bucket: parsed.bucket } : {}),
          ...(parsed?.windowKind
            ? {
                windowKind: parsed.windowKind,
                windowInferred: parsed.windowInferred ?? false,
              }
            : {}),
        }
      : null
  return {
    outcome: end.outcome,
    runtimeStatus,
    endReason: end.reason,
    endDetail: end.detail,
    endClass: endClassOf(facts, end),
    ...(modelError && end.reason !== 'auth' ? { modelError: true } : {}),
    quota,
  }
}

function endClassOf(
  facts: ExitFacts,
  end: { outcome: AgentSessionOutcome; reason: AgentEndReason | null }
): EndClass {
  if (end.reason === 'usage-limit') return 'quota'
  if (end.reason === 'auth') return 'auth'
  // A filed completed report is the worker's word; teardown signals do not overrule it.
  if (end.reason === 'completed') return 'ok'
  if (facts.exitKnown && facts.signal) return 'killed'
  return end.outcome === 'completed' || end.outcome === 'handed_off'
    ? 'ok'
    : 'crash'
}
