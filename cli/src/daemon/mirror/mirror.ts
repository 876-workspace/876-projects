/**
 * Keeps what 876 holds about each session of this machine equal to the record
 * of its tool. It compares and sends the present state until the server
 * confirms it, so nothing is queued and no single event matters.
 */
import { statSync } from 'node:fs'

import type {
  MachineSessionStateResult,
  ReportedSessionState,
} from '@876/projects'
import {
  SESSION_STATE_LIMITS,
  SESSION_STATE_OLD_AFTER_MS,
  todosFingerprint,
  type ReportedTodo,
} from '@876/projects/session-states'

import type { HookEndInput } from '../../integration/hook-client.js'
import { handBackEnd } from '../../integration/hook-run.js'
import type { SessionToMirror } from './sessions.js'
import type { ToolSource, ToolState } from './source.js'
import { scanForEnds } from './subagent-end.js'

const TICK_MS = 1_000
const LOOK_EVERY_MS = 2_000
const REST_MS = 1_000
const AT_LATEST_MS = 5_000
const LISTS_EVERY_MS = 5_000
const RETRY_FIRST_MS = 2_000
const RETRY_MAX_MS = 60_000
const REBIND_EVERY_MS = 10 * 60_000
/** A sub-agent's answer counts as its end once its file rested this long. */
const ANSWER_RESTS_MS = 5_000
/** How long a session that is gone is still tried with its last list. */
const LEAVING_MS = 10 * 60_000
/** When a session that the server refused is tried again. */
const REFUSED_AGAIN_MS = 10 * 60_000
/** The server takes 4 MB of lists in one request. */
const REQUEST_BYTES = 3.5 * 1024 * 1024
const FAILURES_KEPT = 50

export type SendResult =
  { data: MachineSessionStateResult[] } | { error: string }

export type MirrorFailure = {
  session: string
  call: 'read' | 'session-states' | 'heartbeat'
  code: string
  at: number
}

export type MirrorOptions = {
  sources: ToolSource[]
  sessions: () => Promise<SessionToMirror[]>
  send: (sessions: ReportedSessionState[]) => Promise<SendResult>
  /** Queued durably: it is tried again until the server takes it. */
  endSession: (executionId: string, end: HookEndInput) => Promise<void>
  rebind: (session: SessionToMirror) => Promise<void>
  log: (message: string) => void
  now?: () => number
}

type Tracked = {
  session: SessionToMirror
  /** Times and sizes of the places at the last read. */
  seen: string | null
  state: ToolState | null
  list: { fingerprint: string; todos: ReportedTodo[] } | null
  /** The fingerprint the server said it holds. */
  confirmed: string | null
  /** Set while the list differs from the confirmed one. */
  firstChange: number | null
  lastChange: number
  /** Set when the server could not store the list: not sent again before. */
  heldUntil: number
  /** When the server last took what was said about this session. */
  confirmedAt: number | null
  leftAt: number | null
}

const stamp = (path: string): string => {
  try {
    const { mtimeMs, size } = statSync(path)
    return `${mtimeMs}:${size}`
  } catch {
    return '-'
  }
}

const errorCode = (error: unknown): string =>
  (error as NodeJS.ErrnoException)?.code ??
  (error instanceof Error ? error.name : 'unknown')

const changed = (tracked: Tracked) =>
  tracked.list !== null && tracked.list.fingerprint !== tracked.confirmed

function entryOf(tracked: Tracked, withItems: boolean): ReportedSessionState {
  const { session, state, list } = tracked
  const activity = state?.activity
  return {
    session: session.executionId,
    process:
      session.process && tracked.leftAt !== null ? 'exited' : session.process,
    todos: list
      ? {
          fingerprint: list.fingerprint,
          ...(withItems ? { items: list.todos } : {}),
        }
      : null,
    ...(state?.todos.kind === 'unreadable'
      ? { unreadable: state.todos.reason.slice(0, 200) }
      : {}),
    // Without a transcript nothing is known, which is not the same as no line.
    ...(activity
      ? {
          activity: {
            text: activity.text.slice(0, 1_000),
            kind: activity.kind,
            at: activity.at,
          },
        }
      : session.hasTranscript
        ? { activity: null }
        : {}),
    ...(state?.model ? { model: state.model.slice(0, 200) } : {}),
    ...(state?.effort ? { effort: state.effort.slice(0, 100) } : {}),
  }
}

/** As many requests as the size and count limits ask for. */
function batches(entries: ReportedSessionState[]): ReportedSessionState[][] {
  const result: ReportedSessionState[][] = []
  let bytes = 0
  for (const entry of entries) {
    const size = Buffer.byteLength(JSON.stringify(entry))
    const last = result.at(-1)
    if (
      last &&
      bytes + size <= REQUEST_BYTES &&
      last.length < SESSION_STATE_LIMITS.sessions
    ) {
      last.push(entry)
      bytes += size
    } else {
      result.push([entry])
      bytes = size
    }
  }
  return result
}

export function createMirror(options: MirrorOptions) {
  const now = options.now ?? Date.now
  const sources = new Map(
    options.sources.map((source) => [source.harness, source])
  )
  const tracked = new Map<string, Tracked>()
  /**
   * Sessions the mirror leaves alone, and until when: a sub-agent it ended for
   * good, a refused one for a while, as no single answer may freeze a card.
   */
  const done = new Map<string, number>()
  const failures = new Map<string, MirrorFailure>()
  /** How far the transcript of a parent was searched for the ends. */
  const searched = new Map<string, number>()
  const rebound = new Map<string, number>()
  let lookedAt = Number.NEGATIVE_INFINITY
  let listsAfter = 0
  let retryMs = 0
  /** The server asked for a list, which then does not wait for rest. */
  let asked = false
  let running: Promise<void> | null = null
  let timer: ReturnType<typeof setInterval> | undefined
  let beat = 0

  function fail(session: string, call: MirrorFailure['call'], code: string) {
    const key = `${session}|${call}`
    if (failures.get(key)?.code === code) return
    failures.delete(key)
    failures.set(key, { session, call, code, at: now() })
    if (failures.size > FAILURES_KEPT)
      failures.delete(failures.keys().next().value!)
    options.log(`mirror: ${call} of ${session} failed: ${code}`)
  }

  const finish = (executionId: string, until = Number.POSITIVE_INFINITY) => {
    done.set(executionId, until)
    tracked.delete(executionId)
  }

  async function read(item: Tracked) {
    const id = item.session.executionId
    const source = sources.get(item.session.harness)
    if (!source) return
    try {
      const places = await source.places(item.session)
      // Taken before the read, so a change during it is seen at the next look.
      const seen = places.map(stamp).join('|')
      if (seen === item.seen) return
      const first = item.state === null
      const state = await source.read(item.session, item.state)
      item.state = state
      item.seen = seen
      const todos = state.todos.kind === 'read' ? state.todos.todos : null
      const fingerprint = todos ? await todosFingerprint(todos) : null
      if (fingerprint !== (item.list?.fingerprint ?? null)) {
        item.list = todos ? { fingerprint: fingerprint!, todos } : null
        // A list seen for the first time has nothing to wait for.
        item.lastChange = first ? Number.NEGATIVE_INFINITY : now()
        item.firstChange = changed(item) ? (item.firstChange ?? now()) : null
        item.heldUntil = 0
      }
      if (state.todos.kind === 'unreadable')
        fail(id, 'read', state.todos.reason)
      else failures.delete(`${id}|read`)
    } catch (error) {
      fail(id, 'read', errorCode(error))
    }
  }

  async function look() {
    const listed = await options.sessions()
    const ids = new Set<string>()
    for (const session of listed) {
      const id = session.executionId
      ids.add(id)
      if (now() < (done.get(id) ?? 0)) continue
      done.delete(id)
      const held = tracked.get(id)
      if (!held) {
        tracked.set(id, {
          session,
          seen: null,
          state: null,
          list: null,
          confirmed: null,
          firstChange: null,
          lastChange: 0,
          heldUntil: 0,
          confirmedAt: null,
          leftAt: null,
        })
        continue
      }
      // What was read of another file does not belong to this one.
      if (held.session.transcriptFile !== session.transcriptFile) {
        held.seen = null
        held.state = null
      }
      held.session = session
      held.leftAt = null
    }
    for (const id of done.keys()) if (!ids.has(id)) done.delete(id)
    for (const [id, item] of tracked) {
      if (!ids.has(id) && item.leftAt === null) {
        item.leftAt = now()
        // One last read: it may have changed its list just before it left.
        item.seen = null
      }
      await read(item)
      if (
        item.leftAt !== null &&
        (!changed(item) || now() - item.leftAt > LEAVING_MS)
      )
        tracked.delete(id)
    }
  }

  function apply(
    sent: readonly ReportedSessionState[],
    results: readonly MachineSessionStateResult[],
    call: 'session-states' | 'heartbeat'
  ) {
    for (const [index, result] of results.entries()) {
      const item = tracked.get(result.session)
      const entry = sent[index]
      if (!item || entry?.session !== result.session) continue
      if (result.state === 'confirmed') {
        if (entry.todos) item.confirmed = entry.todos.fingerprint
        if (!changed(item)) item.firstChange = null
        item.confirmedAt = now()
        failures.delete(`${result.session}|${call}`)
      } else if (result.state === 'todos-needed') {
        item.confirmed = null
        item.firstChange ??= now()
        if (!entry.todos?.items) asked = true
        else {
          // It had the list and could not store it: not at once again.
          fail(result.session, call, 'todos-needed')
          item.heldUntil = now() + RETRY_MAX_MS
        }
      } else {
        fail(result.session, call, result.reason ?? 'refused')
        if (result.reason !== 'not-on-this-machine')
          finish(result.session, now() + REFUSED_AGAIN_MS)
        else void rebind(item.session)
      }
    }
  }

  async function rebind(session: SessionToMirror) {
    const id = session.binding.executionId
    const last = rebound.get(id)
    if (last !== undefined && now() - last < REBIND_EVERY_MS) return
    rebound.set(id, now())
    options.log(`mirror: binding ${id} to this machine again`)
    await options
      .rebind(session)
      .catch((error: unknown) =>
        options.log(`mirror: binding ${id} failed: ${errorCode(error)}`)
      )
  }

  /** Sends these lists now; false when the request failed. */
  async function sendLists(items: Tracked[]): Promise<boolean> {
    for (const batch of batches(items.map((item) => entryOf(item, true)))) {
      const result = await options
        .send(batch)
        .catch((error: unknown): SendResult => ({ error: errorCode(error) }))
      if ('error' in result) {
        retryMs = retryMs ? Math.min(retryMs * 2, RETRY_MAX_MS) : RETRY_FIRST_MS
        listsAfter = now() + retryMs
        for (const entry of batch)
          fail(entry.session, 'session-states', result.error)
        return false
      }
      retryMs = 0
      listsAfter = now() + LISTS_EVERY_MS
      apply(batch, result.data, 'session-states')
    }
    return true
  }

  async function flush() {
    const at = now()
    if (at < listsAfter) return
    const items = [...tracked.values()].filter(
      (item) => changed(item) && at >= item.heldUntil
    )
    if (!items.length) return
    const due =
      asked ||
      // A failed request is tried again after its wait, changed or not.
      retryMs > 0 ||
      items.some(
        (item) =>
          at - item.lastChange >= REST_MS ||
          at - (item.firstChange ?? at) >= AT_LATEST_MS
      )
    if (!due) return
    asked = false
    await sendLists(items)
  }

  /** Ends each sub-agent that its parent, or its own answer, says is over. */
  async function endSubagents() {
    const families = new Map<string, Tracked[]>()
    for (const item of tracked.values()) {
      const file = item.session.parent?.transcriptFile
      if (!file || item.leftAt !== null) continue
      families.set(file, [...(families.get(file) ?? []), item])
    }
    for (const [file, children] of families) {
      const scan = await scanForEnds(
        file,
        searched.get(file) ?? null,
        children.map(({ session }) => ({
          agentId: session.agentId!,
          toolUseId: session.parent!.toolUseId,
        }))
      )
      searched.set(file, scan.offset)
      for (const child of children) {
        const end =
          scan.ends.get(child.session.agentId!) ??
          (answered(child) ? handBackEnd({ status: 'completed' }) : null)
        if (!end) continue
        const id = child.session.executionId
        if (changed(child) && now() >= listsAfter) await sendLists([child])
        await options.endSession(id, end)
        finish(id)
      }
    }
  }

  /** A sub-agent that runs in the background ends with its own answer. */
  function answered({ session, state }: Tracked): boolean {
    if (state?.activity?.kind !== 'waiting') return false
    try {
      return now() - statSync(session.transcriptFile).mtimeMs >= ANSWER_RESTS_MS
    } catch {
      return false
    }
  }

  async function step() {
    if (now() - lookedAt >= LOOK_EVERY_MS) {
      lookedAt = now()
      try {
        await look()
        await endSubagents()
        failures.delete('machine|read')
      } catch (error) {
        fail('machine', 'read', errorCode(error))
      }
    }
    await flush()
  }

  /** One pass; a call during a pass waits for that one. */
  function pass(): Promise<void> {
    running ??= step().finally(() => {
      running = null
    })
    return running
  }

  const passLogged = () =>
    pass().catch((error: unknown) =>
      options.log(`mirror: pass failed: ${String(error)}`)
    )

  return {
    pass,

    start() {
      if (timer) return
      timer = setInterval(() => void passLogged(), TICK_MS)
      timer.unref?.()
      void passLogged()
    },

    async stop() {
      clearInterval(timer)
      timer = undefined
      await running?.catch(() => undefined)
    },

    /**
     * What goes along in the heartbeat of the machine, and how its answer is
     * taken. Null without an open session.
     */
    heartbeat() {
      const open = [...tracked.values()].filter(
        (item) => item.state && item.leftAt === null
      )
      if (!open.length) return null
      // More than one request holds: the next heartbeat starts further on.
      const limit = SESSION_STATE_LIMITS.sessions
      const from = open.length > limit ? (beat++ * limit) % open.length : 0
      const sessions = [...open.slice(from), ...open.slice(0, from)]
        .slice(0, limit)
        .map((item) => entryOf(item, false))
      return {
        sessions,
        answered(results: readonly MachineSessionStateResult[]) {
          apply(sessions, results, 'heartbeat')
          if (asked) void passLogged()
        },
      }
    },

    /** True while the server hears of this process through the mirror. */
    reports(executionId: string): boolean {
      const item = tracked.get(executionId)
      return (
        item?.session.process === 'running' &&
        item.confirmedAt !== null &&
        now() - item.confirmedAt < SESSION_STATE_OLD_AFTER_MS
      )
    },

    status() {
      return { sessions: tracked.size, failures: [...failures.values()] }
    },
  }
}

export type Mirror = ReturnType<typeof createMirror>
