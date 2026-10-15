import type { RuntimeEventIngest } from './envelope.js'
import type { ObserverCapabilities } from './capabilities.js'

/**
 * Generic process adapter. This is 876's own construct, not a harness
 * format: the tracked launcher and the process wrapper report child
 * lifecycle (started/heartbeat/exited), and this mapper turns those
 * observations into session brackets. It is the fallback for every
 * harness without a verified native surface (including Gemini, which
 * is not installed here and stays fully unsupported beyond process
 * lifecycle). No fixture capture applies — the tests pin the
 * contract itself.
 *
 * A process adapter proves a session exists and when it ends. It
 * proves nothing about turns, tools, models, approvals, or quota,
 * and its capability matrix says exactly that.
 */
export const GENERIC_HARNESS_KEY = 'generic-cli'

export const GENERIC_CLASS_SESSION = 'generic.session'
export const GENERIC_CLASS_HEARTBEAT = 'generic.heartbeat'

export const GENERIC_PROCESS_CAPABILITIES: ObserverCapabilities = [
  { kind: GENERIC_CLASS_SESSION, expected: true, source: 'process' },
  { kind: 'generic.turn', expected: false, source: 'process' },
  { kind: 'generic.model', expected: false, source: 'process' },
  { kind: 'generic.tool', expected: false, source: 'process' },
  { kind: 'generic.approval', expected: false, source: 'process' },
  { kind: 'generic.quota', expected: false, source: 'process' },
  { kind: 'generic.compaction', expected: false, source: 'process' },
  { kind: 'generic.subagent', expected: false, source: 'process' },
]

export type GenericMapperContext = {
  organizationId: string
  credentialId: string
  externalSessionId: string
  projectId: string | null
  /** The wrapped harness key rides along for attribution. */
  harnessKey: string
  harnessVersion: string | null
}

/**
 * One process lifecycle observation. `at` is whole seconds;
 * `externalSessionId` binds the observation to its native session
 * so a shared watcher cannot mix children.
 */
export type ProcessObservation = {
  phase: 'started' | 'heartbeat' | 'exited'
  pid: number
  at: number
  externalSessionId: string
  exitCode?: number | null
  signal?: string | null
  command?: string | null
}

export type GenericMapperResult = {
  events: RuntimeEventIngest[]
  warnings: { code: string; detail: string }[]
  recognizedClasses: string[]
  unrecognizedClasses: string[]
  malformed: number
}

function capped(value: string, max = 200): string {
  return value.length > max ? value.slice(0, max) : value
}

export function mapProcessObservations(
  context: GenericMapperContext,
  observations: unknown[]
): GenericMapperResult {
  const result: GenericMapperResult = {
    events: [],
    warnings: [],
    recognizedClasses: [],
    unrecognizedClasses: [],
    malformed: 0,
  }
  for (const observation of observations) {
    if (
      typeof observation !== 'object' ||
      observation === null ||
      Array.isArray(observation)
    ) {
      result.malformed += 1
      continue
    }
    const record = observation as Record<string, unknown>
    const phase = record.phase
    const pid = record.pid
    const at = record.at
    const sessionId = record.externalSessionId
    if (
      (phase !== 'started' && phase !== 'heartbeat' && phase !== 'exited') ||
      typeof pid !== 'number' ||
      !Number.isInteger(pid) ||
      pid <= 0 ||
      typeof at !== 'number' ||
      !Number.isInteger(at) ||
      sessionId !== context.externalSessionId
    ) {
      result.malformed += 1
      continue
    }
    const kind =
      phase === 'started'
        ? 'session.started'
        : phase === 'heartbeat'
          ? 'observer.heartbeat'
          : 'session.ended'
    const sourceEventId =
      phase === 'heartbeat'
        ? `process:${pid}:${at}`
        : `process:${pid}:${phase}`
    const event: RuntimeEventIngest = {
      sourceEventId,
      credentialId: context.credentialId,
      occurredAt: at,
      organizationId: context.organizationId,
      projectId: context.projectId,
      externalSessionId: context.externalSessionId,
      harnessKey: context.harnessKey,
      harnessVersion: context.harnessVersion,
      source: 'process',
      kind,
      sourceEventName: `process.${phase}`,
      turnId: null,
      parentEventId: null,
      nativeItemId: `pid:${pid}`,
      safeAttributes:
        phase === 'exited'
          ? {
              pid,
              ...(typeof record.exitCode === 'number'
                ? { exitCode: record.exitCode }
                : {}),
              ...(typeof record.signal === 'string' && record.signal.length > 0
                ? { signal: capped(record.signal, 40) }
                : {}),
            }
          : { pid },
    }
    result.events.push(event)
    result.recognizedClasses.push(
      phase === 'heartbeat' ? GENERIC_CLASS_HEARTBEAT : GENERIC_CLASS_SESSION
    )
  }
  return result
}
