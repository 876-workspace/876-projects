import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
import { join } from 'node:path'

import type { UpdateAgentSessionInput } from '@876/projects'
import { withSessionStateLock } from '@876/projects/agent-session-state'

/**
 * Combines the updates of one session so a busy agent does not post one per
 * tool call. Every process on the machine shares the pending update on disk, so
 * the last one is sent: by the next update of the session, at its end, or by
 * the daemon when it falls due.
 */

/** A change the owner watches (plan, title, identity, note, waiting or not). */
export const CHANGE_WINDOW_MS = 15_000
/**
 * The "doing now" line alone. A session reads as idle after two minutes without
 * a sign of work (AGENT_SESSION_ACTIVE_MS), so a held line goes out before that,
 * with room for the daemon's flush and a slow request.
 */
export const ACTIVITY_WINDOW_MS = 105_000
/** A pending update nothing could deliver for this long is dropped. */
const MAX_PENDING_MS = 60 * 60_000
/** Files with nothing pending are removed after this long. */
const IDLE_FILE_MS = 10 * 60_000

/** The server answered and said no: sending the same update again cannot help. */
export class SessionUpdateRefusedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SessionUpdateRefusedError'
  }
}

/** True for an API error code that a retry would only repeat. */
export function isRefusedSessionUpdate(code: string | undefined): boolean {
  return (
    code !== 'projects/api-unavailable' &&
    /^(agent-sessions|auth|projects|validation)\//.test(code ?? '')
  )
}

export type SendSessionUpdate = (
  sessionId: string,
  input: UpdateAgentSessionInput
) => Promise<void>

type Stored = {
  organizationId: string
  sessionId: string
  /** Only the session's own hooks may send it (a scoped delegation token). */
  selfFlush?: boolean
  revision: number
  pending: UpdateAgentSessionInput | null
  /** When delivery of the pending update first failed. */
  failedSince?: number
  lastSentAt?: number
  lastKind?: string
  lastText?: string
}

export type SessionUpdateContext = {
  homeDir: string
  organizationId: string
  selfFlush?: boolean
  now?: () => number
}

const updatesDir = (homeDir: string) => join(homeDir, '.876', 'session-updates')
const updateFile = (homeDir: string, sessionId: string) =>
  join(updatesDir(homeDir), `${encodeURIComponent(sessionId)}.json`)

const locked = <T>(
  homeDir: string,
  sessionId: string,
  work: () => Promise<T>
) =>
  withSessionStateLock(homeDir, `update.${encodeURIComponent(sessionId)}`, work)

async function load(
  homeDir: string,
  sessionId: string
): Promise<Stored | null> {
  try {
    const raw: unknown = JSON.parse(
      await readFile(updateFile(homeDir, sessionId), 'utf8')
    )
    return typeof raw === 'object' && raw !== null ? (raw as Stored) : null
  } catch {
    return null
  }
}

async function save(homeDir: string, stored: Stored): Promise<void> {
  await mkdir(updatesDir(homeDir), { recursive: true, mode: 0o700 })
  const file = updateFile(homeDir, stored.sessionId)
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`
  await writeFile(tmp, JSON.stringify(stored), { mode: 0o600 })
  await rename(tmp, file)
}

function merge(
  pending: UpdateAgentSessionInput | null,
  input: UpdateAgentSessionInput
): UpdateAgentSessionInput {
  return {
    ...pending,
    ...input,
    ...(pending?.identity || input.identity
      ? { identity: { ...pending?.identity, ...input.identity } }
      : {}),
  } as UpdateAgentSessionInput
}

/** When the pending update may go out. */
function dueAt(stored: Stored, pending: UpdateAgentSessionInput): number {
  const last = stored.lastSentAt
  if (last === undefined) return 0
  const { activity, ...rest } = pending
  // A turn that just ended is waiting for someone: tell them at once.
  if (activity?.kind === 'waiting' && stored.lastKind !== 'waiting') return 0
  const changed =
    Object.keys(rest).length > 0 ||
    (activity !== undefined &&
      stored.lastKind !== undefined &&
      (activity.kind === 'waiting') !== (stored.lastKind === 'waiting'))
  return last + (changed ? CHANGE_WINDOW_MS : ACTIVITY_WINDOW_MS)
}

function repeats(
  stored: Stored,
  input: UpdateAgentSessionInput,
  now: number
): boolean {
  if (stored.pending || stored.lastSentAt === undefined) return false
  if (now - stored.lastSentAt >= ACTIVITY_WINDOW_MS) return false
  const keys = Object.keys(input)
  // An empty update only says the session is alive.
  if (keys.length === 0) return true
  return (
    keys.length === 1 &&
    input.activity !== undefined &&
    input.activity.text === stored.lastText &&
    input.activity.kind === stored.lastKind
  )
}

/** Marks the pending update as going out; call under the session's lock. */
async function claim(
  homeDir: string,
  stored: Stored,
  now: number
): Promise<{ input: UpdateAgentSessionInput; revision: number }> {
  const input = stored.pending!
  await save(homeDir, { ...stored, lastSentAt: now })
  return { input, revision: stored.revision }
}

/** Sends a claimed update; it stays pending until the server took it. */
async function deliver(
  homeDir: string,
  sessionId: string,
  claimed: { input: UpdateAgentSessionInput; revision: number },
  send: SendSessionUpdate,
  now: number
): Promise<void> {
  let failure: unknown
  let failed = false
  try {
    await send(sessionId, claimed.input)
  } catch (error) {
    failed = true
    failure = error
  }
  await locked(homeDir, sessionId, async () => {
    const latest = await load(homeDir, sessionId)
    if (!latest) return
    if (failed) {
      latest.failedSince ??= now
      if (
        failure instanceof SessionUpdateRefusedError ||
        now - latest.failedSince >= MAX_PENDING_MS
      ) {
        latest.pending = null
        delete latest.failedSince
      }
    } else {
      delete latest.failedSince
      latest.lastKind = claimed.input.activity?.kind ?? latest.lastKind
      latest.lastText = claimed.input.activity?.text ?? latest.lastText
      // Newer fields arrived while this was in flight: they stay pending.
      if (latest.revision === claimed.revision) latest.pending = null
    }
    await save(homeDir, latest)
  })
  if (failed) throw failure
}

/** Adds an update and sends it if it is due, else holds it. */
export async function queueSessionUpdate(
  context: SessionUpdateContext,
  sessionId: string,
  input: UpdateAgentSessionInput,
  send: SendSessionUpdate
): Promise<'sent' | 'held' | 'skipped'> {
  const now = (context.now ?? Date.now)()
  const { homeDir } = context
  const step = await locked(homeDir, sessionId, async () => {
    const stored: Stored = (await load(homeDir, sessionId)) ?? {
      organizationId: context.organizationId,
      sessionId,
      revision: 0,
      pending: null,
    }
    if (repeats(stored, input, now)) return 'skipped' as const
    stored.pending = merge(stored.pending, input)
    stored.revision += 1
    if (context.selfFlush) stored.selfFlush = true
    else delete stored.selfFlush
    if (now < dueAt(stored, stored.pending)) {
      await save(homeDir, stored)
      return 'held' as const
    }
    return claim(homeDir, stored, now)
  })
  if (step === 'skipped' || step === 'held') return step
  await deliver(homeDir, sessionId, step, send, now)
  return 'sent'
}

/** Sends what is pending now, for example before the session ends. */
export async function flushSessionUpdate(
  homeDir: string,
  sessionId: string,
  send: SendSessionUpdate,
  now = Date.now()
): Promise<boolean> {
  if (!(await load(homeDir, sessionId))?.pending) return false
  const claimed = await locked(homeDir, sessionId, async () => {
    const stored = await load(homeDir, sessionId)
    return stored?.pending ? claim(homeDir, stored, now) : null
  })
  if (!claimed) return false
  await deliver(homeDir, sessionId, claimed, send, now)
  return true
}

/**
 * Drops pending fields another path is about to send, so an older plan or title
 * never arrives after a newer one.
 */
export async function supersedeSessionUpdate(
  homeDir: string,
  sessionId: string,
  fields: readonly string[]
): Promise<void> {
  if (!(await load(homeDir, sessionId))?.pending) return
  await locked(homeDir, sessionId, async () => {
    const stored = await load(homeDir, sessionId)
    if (!stored?.pending) return
    const pending = { ...stored.pending } as Record<string, unknown>
    for (const field of fields) delete pending[field]
    stored.pending = Object.keys(pending).length
      ? (pending as UpdateAgentSessionInput)
      : null
    stored.revision += 1
    await save(homeDir, stored)
  })
}

/** The daemon's pass: sends every due pending update of this organization. */
export async function flushDueSessionUpdates(
  homeDir: string,
  organizationId: string,
  send: SendSessionUpdate,
  now = Date.now()
): Promise<number> {
  const names = await readdir(updatesDir(homeDir)).catch(() => [] as string[])
  let sent = 0
  for (const name of names) {
    if (!name.endsWith('.json')) continue
    const sessionId = decodeURIComponent(name.slice(0, -'.json'.length))
    const seen = await load(homeDir, sessionId)
    if (!seen) continue
    if (!seen.pending) {
      if (now - (seen.lastSentAt ?? 0) >= IDLE_FILE_MS)
        await locked(homeDir, sessionId, async () => {
          if (!(await load(homeDir, sessionId))?.pending)
            await rm(updateFile(homeDir, sessionId), { force: true })
        })
      continue
    }
    if (seen.selfFlush || seen.organizationId !== organizationId) {
      // Nobody here may send it; a session quiet this long will not either.
      if (now - (seen.lastSentAt ?? 0) >= MAX_PENDING_MS)
        await locked(homeDir, sessionId, () =>
          rm(updateFile(homeDir, sessionId), { force: true })
        )
      continue
    }
    if (now < dueAt(seen, seen.pending)) continue
    const claimed = await locked(homeDir, sessionId, async () => {
      const stored = await load(homeDir, sessionId)
      return stored?.pending && now >= dueAt(stored, stored.pending)
        ? claim(homeDir, stored, now)
        : null
    })
    if (!claimed) continue
    try {
      await deliver(homeDir, sessionId, claimed, send, now)
      sent += 1
    } catch {
      // Kept pending; a later pass retries it.
    }
  }
  return sent
}
