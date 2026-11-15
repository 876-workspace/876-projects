import type { StopDecision } from '@876/projects'

import { protectedReason } from './observer.js'

/** A process counts as idle below this share of one core. */
export const IDLE_CPU_PERCENT = 1
/** How long a process must stay idle before it may be stopped. */
export const IDLE_WINDOW_MS = 10 * 60_000
/** How long a linked session must have been over before its process may be stopped. */
export const SESSION_ENDED_GRACE_MS = 10 * 60_000

/** Who a process belongs to, as far as the daemon knows. */
export type StopOwner =
  /** Launched by the daemon, or a child of such a launch. `endedAt` is null while its Execution runs. */
  | { kind: 'managed'; executionId: string | null; endedAt: number | null }
  /** Seen by the process scan and linked to a session. `endedAt` is null while it is open. */
  | { kind: 'observed'; executionId: string; endedAt: number | null }
  /** Seen by the process scan with no linked session, or the session could not be read. */
  | { kind: 'unknown' }

export type StopSubject = {
  /** Identity: the pid together with its kernel start time. */
  pid: number
  startTime: string
  name: string
  args: readonly string[]
  /** Nearest parent first. */
  parents: readonly { name: string; args?: readonly string[] }[]
  owner: StopOwner
  /** False when the working directory was removed; null when unreadable. */
  cwdExists: boolean | null
  /** How long the process has stayed under the idle threshold; null when not yet measured. */
  idleForMs: number | null
  /** Descendants that are not idle. */
  busyChildren: number
}

export type StopVerdict = { decision: StopDecision; reason: string }

const minutes = (ms: number) => `${Math.round(ms / 60_000)} min`

/**
 * The safe-to-stop rule. A process may be stopped only when it is not
 * protected, its owner is known and ended (or its working directory is gone),
 * and it has been idle for ten minutes with no busy children. A daemon-managed
 * process that passes is reaped by the daemon; an observed one becomes a
 * candidate that a person or orchestrator confirms.
 */
export function decideStop(subject: StopSubject, now: number): StopVerdict {
  if (subject.pid === 1)
    return { decision: 'protected', reason: 'init process' }
  if (subject.pid === process.pid)
    return { decision: 'protected', reason: '876 daemon' }
  const protection = protectedReason(subject, subject.parents)
  if (protection) return { decision: 'protected', reason: protection }

  const owner = subject.owner
  let ended: string | null = null
  if (subject.cwdExists === false)
    ended = 'its working directory no longer exists'
  else if (owner.kind === 'managed' && owner.endedAt !== null)
    ended = `its managed Execution${owner.executionId ? ` ${owner.executionId}` : ''} ended`
  else if (
    owner.kind === 'observed' &&
    owner.endedAt !== null &&
    now - owner.endedAt >= SESSION_ENDED_GRACE_MS
  )
    ended = `its session ${owner.executionId} ended ${minutes(now - owner.endedAt)} ago`
  if (!ended)
    return {
      decision: 'keep',
      reason:
        owner.kind === 'unknown'
          ? 'owner unknown'
          : owner.endedAt === null
            ? 'owner still running'
            : `session ended less than ${minutes(SESSION_ENDED_GRACE_MS)} ago`,
    }
  if (subject.idleForMs === null || subject.idleForMs < IDLE_WINDOW_MS)
    return {
      decision: 'keep',
      reason: `${ended}, but it has not been idle for ${minutes(IDLE_WINDOW_MS)}`,
    }
  if (subject.busyChildren > 0)
    return {
      decision: 'keep',
      reason: `${ended}, but ${subject.busyChildren} child process${subject.busyChildren === 1 ? ' is' : 'es are'} busy`,
    }
  return {
    decision: owner.kind === 'managed' ? 'reap' : 'candidate',
    reason: `${ended}; idle for ${minutes(subject.idleForMs)}`,
  }
}
