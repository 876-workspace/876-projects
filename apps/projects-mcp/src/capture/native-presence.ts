import { readFile, stat } from 'node:fs/promises'
import type { NativePresenceState } from '../types/native-presence'
import { readTranscriptChunk } from './transcript-reader'
import {
  startProcessPresence,
  type ProcessPresenceClient,
} from './process-presence'
import type { Config } from '../config'

const PRESENCE_RETRY_MS = 25_000

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

/** Consume lifecycle fields only; native prompts and tool payloads never leave this process. */
export function observeNativePresence(
  state: NativePresenceState,
  value: unknown,
  harness: 'codex' | 'muse',
  expectedSessionId: string
) {
  const row = record(value)
  if (!row) return
  if (harness === 'muse' && 'retained_frame' in row) {
    if (!Array.isArray(row.children)) throw new Error('native-frame-invalid')
    // A retained transaction contains serialized records in committed order.
    // Parse the whole transaction before changing lifecycle state.
    const children = row.children.map((value) => {
      const child = record(value)
      if (typeof child?.record_json !== 'string')
        throw new Error('native-frame-invalid')
      return JSON.parse(child.record_json) as unknown
    })
    for (const child of children)
      observeNativeRecord(state, child, harness, expectedSessionId)
    return
  }
  observeNativeRecord(state, row, harness, expectedSessionId)
}

function observeNativeRecord(
  state: NativePresenceState,
  value: unknown,
  harness: 'codex' | 'muse',
  expectedSessionId: string
) {
  const row = record(value)
  if (!row) return
  const payload = record(row.payload)
  if (!payload) return
  if (harness === 'codex') {
    if (row.type === 'session_meta') {
      if (payload.id !== expectedSessionId)
        throw new Error('native-session-mismatch')
      state.sessionId = expectedSessionId
    }
    if (state.sessionId === null || row.type !== 'event_msg') return
    const task = typeof payload.turn_id === 'string' ? payload.turn_id : null
    if (payload.type === 'task_started' && task) {
      state.hasObservedWork = true
      state.activeTasks.add(task)
    }
    if (payload.type === 'task_complete' || payload.type === 'turn_aborted') {
      if (task) state.activeTasks.delete(task)
      else state.activeTasks.clear()
    }
    return
  }
  const stream = record(row.stream)
  if (stream?.kind !== 'session' || stream.id !== expectedSessionId) return
  state.sessionId = expectedSessionId
  if (row.payload_type === 'session.end') {
    state.ended = true
    state.activeTasks.clear()
  }
  if (row.payload_type === 'runtime.session') {
    observeMuseRunRecord(state, payload)
    return
  }
  if (row.payload_type !== 'runtime.session.task') return
  const event = record(payload.event)
  if (!event) return
  const task = event?.task_id
  if (typeof task !== 'string') return
  if (event.kind === 'started') {
    state.hasObservedWork = true
    state.ended = false
    state.activeTasks.add(task)
  }
  if (
    ['completed', 'failed', 'canceled', 'cancelled'].includes(
      String(event.kind)
    )
  )
    state.activeTasks.delete(task)
}

/**
 * Muse turn brackets. Interactive work is bracketed by runtime.session run
 * started/terminal records keyed by run_id, mirroring the observer-side turn
 * mapping. runtime.session.task records cover only narrow internal tasks and
 * never open alone during interactive turns, so a task-only gate can never
 * hold a lease for interactive Muse work. Any terminal event closes its
 * bracket: a terminal run is never active, regardless of outcome.
 */
function observeMuseRunRecord(
  state: NativePresenceState,
  payload: Record<string, unknown>
) {
  if (payload.kind !== 'run') return
  const event = record(payload.event)
  const runId = payload.run_id
  if (typeof runId !== 'string' || !event) return
  // Namespace run brackets apart from task ids sharing the active set.
  const key = `run:${runId}`
  if (event.kind === 'started') {
    state.hasObservedWork = true
    state.ended = false
    state.activeTasks.add(key)
    return
  }
  if (event.kind === 'terminal') state.activeTasks.delete(key)
}

/** Observe one native session and its host, never an arbitrary long-lived MCP process. */
export async function runNativePresence(
  client: ProcessPresenceClient,
  config: Config,
  env: NodeJS.ProcessEnv,
  path: string,
  harness: 'codex' | 'muse',
  hostPid: number,
  signal: AbortSignal,
  warn: (message: string) => void,
  observeChecklist?: (value: unknown) => void,
  onObserved?: () => void
) {
  const nativeSessionId = env.PROJECTS_EXTERNAL_SESSION_ID
  if (!nativeSessionId || !Number.isSafeInteger(hostPid) || hostPid <= 1)
    throw new Error('native-identity-required')
  const session = await client.delivery.sessions.retrieve(
    config.organizationId,
    env.PROJECTS_HARNESS_SESSION_ID ?? '',
    { signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) }
  )
  if (
    session.error ||
    session.data.externalSessionId !== nativeSessionId ||
    !(
      harness === 'codex' ? ['codex', 'codex-cli'] : ['muse', 'muse-code']
    ).includes(session.data.harnessKey ?? '')
  )
    throw new Error('native-session-mismatch')

  const state: NativePresenceState = {
    sessionId: null,
    activeTasks: new Set(),
    hasObservedWork: false,
    ended: false,
  }
  const hostIdentity = async () => {
    process.kill(hostPid, 0)
    if (process.platform !== 'linux') return null
    const host = await readFile(`/proc/${hostPid}/stat`, 'utf8')
    return host.slice(host.lastIndexOf(')') + 2).split(' ')[19]
  }
  const originalHost = await hostIdentity()
  const observerCredential = env.PROJECTS_OBSERVER_CREDENTIAL?.trim() || null
  let leaseObserved = false
  let observerObserved = observerCredential === null
  const notifyObserved = () => {
    if (leaseObserved && observerObserved) onObserved?.()
  }
  let offset = 0
  let skippingOversizedRecord = false
  let started = false
  let lastLifecycleCheckAt = 0
  let retryPresenceAt = 0
  let stop: (() => void) | undefined
  let checkingLifecycle = false
  let finalized = false
  let recognizedEventsTotal = 0
  let malformedEventsTotal = 0
  let lastRecognizedEventAt: number | null = null
  try {
    while (!signal.aborted) {
      // The PID must be supplied by the harness that owns this exact native
      // session.
      if ((await hostIdentity()) !== originalHost)
        throw new Error('native-host-replaced')
      const size = (await stat(path)).size
      if (size < offset) throw new Error('native-session-truncated')
      if (size > offset) {
        const chunk = await readTranscriptChunk(path, offset, 8 * 1024 * 1024)
        if (chunk.byteSize > 0) {
          const lines = chunk.bytes.toString('utf8').split('\n')
          if (skippingOversizedRecord) lines.shift()
          skippingOversizedRecord =
            chunk.bytes.length > 0 && chunk.bytes.at(-1) !== 0x0a
          if (skippingOversizedRecord) lines.pop()
          for (const line of lines) {
            if (line.trim()) {
              // One corrupt record must never kill observation of the rest.
              let value: unknown
              try {
                value = JSON.parse(line)
              } catch {
                malformedEventsTotal += 1
                continue
              }
              recognizedEventsTotal += 1
              lastRecognizedEventAt = Math.floor(Date.now() / 1000)
              observeChecklist?.(value)
              observeNativePresence(state, value, harness, nativeSessionId)
            }
          }
          offset = chunk.nextOffset
          if (offset < size && chunk.byteSize > 0) continue
        }
      }
      if (state.ended || finalized) {
        warn(
          `[876 Projects presence] native adapter stopped; reason=${finalized ? 'finalized' : 'session-ended'}.`
        )
        return
      }
      if (started && state.activeTasks.size === 0) {
        // An open Run is durable work, not proof that its native session is
        // currently executing. Let the lease expire while awaiting input.
        stop?.()
        stop = undefined
        started = false
      }
      if (
        state.sessionId &&
        state.activeTasks.size > 0 &&
        !started &&
        Date.now() >= retryPresenceAt
      ) {
        started = true
        stop = startProcessPresence(
          client,
          config,
          env,
          signal,
          warn,
          () => {
            stop?.()
            stop = undefined
            started = false
            retryPresenceAt = Date.now() + PRESENCE_RETRY_MS
          },
          () => state.activeTasks.size > 0,
          () => {
            leaseObserved = true
            notifyObserved()
          }
        )
      }
      // Native idle and canonical completion are separate: do not complete a
      // Run on silence, but stop the companion after finalization even idle.
      if (!checkingLifecycle && Date.now() - lastLifecycleCheckAt >= 5_000) {
        lastLifecycleCheckAt = Date.now()
        checkingLifecycle = true
        // Observer heartbeat: process liveness independent of model
        // activity. Failures stay silent here; the server TTL surfaces
        // staleness and the broker supervises restarts.
        if (observerCredential) {
          const heartbeat = {
            recognizedEventsTotal,
            malformedEventsTotal,
            lastRecognizedEventAt,
          }
          void fetch(
            `${config.apiUrl}/v1/organizations/${config.organizationId}/runtime/observers/heartbeat`,
            {
              method: 'POST',
              headers: {
                authorization: `Bearer ${observerCredential}`,
                'content-type': 'application/json',
              },
              body: JSON.stringify(heartbeat),
              signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
            }
          )
            .then((response) => {
              if (response.ok) {
                observerObserved = true
                notifyObserved()
              }
            })
            .catch(() => {})
        }
        // Keep observing the native log and host while remote reads wait for
        // credential refresh or transport. One checkpoint may be in flight.
        void Promise.all([
          client.delivery.executions.retrieve(
            config.organizationId,
            env.PROJECTS_EXECUTION_ID ?? '',
            { signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) }
          ),
          client.delivery.runs.retrieve(
            config.organizationId,
            env.PROJECTS_RUN_ID ?? '',
            { signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]) }
          ),
        ])
          .then(([execution, run]) => {
            finalized =
              !execution.error &&
              execution.data.status !== 'running' &&
              !run.error &&
              ['completed', 'failed', 'canceled'].includes(run.data.status)
          })
          .catch(() => {
            // Remote failure cannot stop observation of actual native work.
          })
          .finally(() => {
            checkingLifecycle = false
          })
      }
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer)
          signal.removeEventListener('abort', done)
          resolve()
        }
        const timer = setTimeout(done, 1000)
        signal.addEventListener('abort', done, { once: true })
      })
    }
  } finally {
    stop?.()
  }
}
