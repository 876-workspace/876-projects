import type { RuntimeEventIngest } from './envelope.js'
import type { ObserverCapabilities } from './capabilities.js'

/**
 * OpenCode native-store adapter. Maps persisted session/message/part
 * rows from opencode.db into normalized runtime envelopes. Shapes
 * verified against the live schema at migration
 * 20261010180456_project_time_archived (opencode 2.0.27); content
 * fields (message text, reasoning, tool input/output, patches) are
 * never read.
 *
 * Native OTLP was probed and REJECTED as a telemetry source: opencode
 * 2.0.27 emits OTLP logs, but they carry only operational noise
 * (watcher/process/config events), never session/tool/permission
 * work evidence. Presence of OTLP is not usable telemetry.
 *
 * The store has no session end marker (no ended_at; archival is not
 * termination), so session.ended comes from the generic process
 * adapter or live bus events, never from row inference.
 */
export const OPENCODE_HARNESS_KEY = 'opencode'
export const OPENCODE_SUPPORTED_MAJOR = 2
const OPENCODE_SUPPORTED_MINORS = new Set([0, 1])

export const OPENCODE_CLASS_SESSION = 'opencode.session'
export const OPENCODE_CLASS_TURN = 'opencode.turn'
export const OPENCODE_CLASS_MODEL = 'opencode.model'
export const OPENCODE_CLASS_TOOL = 'opencode.tool'
export const OPENCODE_CLASS_MESSAGE = 'opencode.message'
export const OPENCODE_CLASS_BUS = 'opencode.bus'
export const OPENCODE_CLASS_COMPACTION = 'opencode.compaction'

export const OPENCODE_NATIVE_CAPABILITIES: ObserverCapabilities = [
  { kind: OPENCODE_CLASS_SESSION, expected: true, source: 'native-log' },
  { kind: OPENCODE_CLASS_TURN, expected: true, source: 'native-log' },
  { kind: OPENCODE_CLASS_MODEL, expected: true, source: 'native-log' },
  { kind: OPENCODE_CLASS_TOOL, expected: true, source: 'native-log' },
  { kind: OPENCODE_CLASS_COMPACTION, expected: true, source: 'native-log' },
  { kind: 'opencode.approval', expected: false, source: 'native-log' },
  { kind: 'opencode.quota', expected: false, source: 'native-log' },
]

export function isSupportedOpencodeVersion(version: string | null): boolean {
  if (version === null) return false
  const match = /^(\d+)\.(\d+)(?:\.\d+)?(?:[-+][\w.+-]+)?$/.exec(version.trim())
  if (!match) return false
  return (
    Number(match[1]) === OPENCODE_SUPPORTED_MAJOR &&
    OPENCODE_SUPPORTED_MINORS.has(Number(match[2]))
  )
}

export type OpencodeMapperContext = {
  organizationId: string
  credentialId: string
  externalSessionId: string
  projectId: string | null
  harnessVersion: string | null
}

export type OpencodeStoreSnapshot = {
  session?: unknown
  parts?: unknown[]
  messages?: unknown[]
  events?: unknown[]
}

export type OpencodeMapperResult = {
  events: RuntimeEventIngest[]
  warnings: { code: string; detail: string }[]
  recognizedClasses: string[]
  unrecognizedClasses: string[]
  malformed: number
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function asInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null
}

function capped(value: string, max = 200): string {
  return value.length > max ? value.slice(0, max) : value
}

/** Store timestamps are milliseconds; envelopes carry whole seconds. */
function occurredAtOf(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.floor(value / 1000)
}

function baseIngest(
  context: OpencodeMapperContext,
  occurredAt: number,
  kind: RuntimeEventIngest['kind'],
  sourceEventId: string,
  sourceEventName: string
): RuntimeEventIngest {
  return {
    sourceEventId,
    credentialId: context.credentialId,
    occurredAt,
    organizationId: context.organizationId,
    projectId: context.projectId,
    externalSessionId: context.externalSessionId,
    harnessKey: OPENCODE_HARNESS_KEY,
    harnessVersion: context.harnessVersion,
    source: 'native-log',
    kind,
    sourceEventName,
    turnId: null,
    parentEventId: null,
    nativeItemId: null,
    safeAttributes: {},
  }
}

function parseModel(value: unknown): {
  model: string | null
  provider: string | null
} {
  if (typeof value === 'string' && value.length > 0) {
    try {
      const parsed = JSON.parse(value) as {
        id?: unknown
        providerID?: unknown
      }
      return {
        model: typeof parsed.id === 'string' ? parsed.id : value,
        provider:
          typeof parsed.providerID === 'string' ? parsed.providerID : null,
      }
    } catch {
      return { model: value, provider: null }
    }
  }
  return { model: null, provider: null }
}

const COMPLETE_REASONS = new Set(['stop', 'tool-calls'])

export function mapOpencodeSnapshot(
  context: OpencodeMapperContext,
  snapshot: OpencodeStoreSnapshot
): OpencodeMapperResult {
  const result: OpencodeMapperResult = {
    events: [],
    warnings: [],
    recognizedClasses: [],
    unrecognizedClasses: [],
    malformed: 0,
  }
  if (!isSupportedOpencodeVersion(context.harnessVersion)) {
    result.warnings.push({
      code: 'unsupported-harness-version',
      detail: `opencode ${context.harnessVersion ?? 'unknown'} is not mapped`,
    })
    result.malformed += 1
    return result
  }

  const session = asRecord(snapshot.session)
  if (session !== null) {
    const id = asString(session.id)
    const created = occurredAtOf(session.time_created)
    if (id === null || id !== context.externalSessionId || created === null) {
      result.malformed += 1
    } else {
      const ingest = baseIngest(
        context,
        created,
        'session.started',
        `opencode:session:${capped(id, 160)}`,
        'session.row'
      )
      ingest.nativeItemId = id
      const { model, provider } = parseModel(session.model)
      const agent = asString(session.agent)
      ingest.safeAttributes = {
        ...(model !== null ? { model: capped(model, 120) } : {}),
        ...(provider !== null ? { provider: capped(provider, 60) } : {}),
        ...(agent !== null ? { agent: capped(agent, 60) } : {}),
      }
      result.events.push(ingest)
      result.recognizedClasses.push(OPENCODE_CLASS_SESSION)
      const compacted = occurredAtOf(session.time_compacting)
      if (compacted !== null) {
        const compaction = baseIngest(
          context,
          compacted,
          'compaction.completed',
          `opencode:session:${capped(id, 160)}:compacted`,
          'session.time_compacting'
        )
        compaction.nativeItemId = id
        result.events.push(compaction)
        result.recognizedClasses.push(OPENCODE_CLASS_COMPACTION)
      }
    }
  }

  // Pair step-start/finish within each message by order; a lone
  // finish still closes a turn (normal when polling mid-stream).
  type Step = { id: string; messageId: string; at: number; finish: boolean }
  const starts = new Map<string, Step[]>()
  const finishes: { row: Record<string, unknown>; data: Record<string, unknown> }[] = []
  for (const part of snapshot.parts ?? []) {
    const row = asRecord(part)
    const raw = row?.data
    const data = asRecord(raw) ?? parseJson(raw)
    if (data?.type === 'step-start') {
      const id = asString(row?.id)
      const messageId = asString(row?.message_id)
      const at = occurredAtOf(row?.time_created)
      if (id !== null && messageId !== null && at !== null) {
        const list = starts.get(messageId) ?? []
        list.push({ id, messageId, at, finish: false })
        starts.set(messageId, list)
      }
    } else if (data?.type === 'step-finish') {
      if (row !== null && data !== null) finishes.push({ row, data })
    }
  }
  const finishTurn = new Map<string, Step>()
  for (const { row } of finishes) {
    const id = asString(row.id)
    const messageId = asString(row.message_id)
    if (id === null || messageId === null) continue
    const list = starts.get(messageId)
    const start = list?.shift()
    if (start) finishTurn.set(id, start)
  }

  for (const part of snapshot.parts ?? []) {
    const row = asRecord(part)
    const raw = row?.data
    const data = asRecord(raw) ?? parseJson(raw)
    const id = row ? asString(row.id) : null
    const messageId = row ? asString(row.message_id) : null
    const sessionId = row ? asString(row.session_id) : null
    if (
      row === null ||
      data === null ||
      id === null ||
      sessionId !== context.externalSessionId
    ) {
      result.malformed += 1
      continue
    }
    const partType = asString(data.type)
    if (partType === 'tool') {
      const toolName = asString(data.tool)
      const state = asRecord(data.state)
      const time = state ? asRecord(state.time) : null
      const status = state ? asString(state.status) : null
      // input/output/title are content and are never read.
      const start = time ? occurredAtOf(time.start) : null
      const end = time
        ? (occurredAtOf(time.end) ?? occurredAtOf(row.time_updated))
        : null
      if (toolName === null || status === null || start === null) {
        result.malformed += 1
        continue
      }
      const open = baseIngest(
        context,
        start,
        'tool.started',
        `opencode:part:${capped(id, 120)}:start`,
        'part.tool'
      )
      open.turnId = messageId
      open.nativeItemId = asString(data.callID) ?? id
      open.safeAttributes = { toolName: capped(toolName, 120) }
      result.events.push(open)
      const terminal =
        status === 'completed'
          ? 'tool.completed'
          : status === 'error'
            ? 'tool.failed'
            : null
      if (terminal === null || end === null) {
        result.unrecognizedClasses.push(`opencode.tool:${status}`)
        result.recognizedClasses.push(OPENCODE_CLASS_TOOL)
        continue
      }
      const close = baseIngest(
        context,
        end,
        terminal,
        `opencode:part:${capped(id, 120)}:end`,
        'part.tool'
      )
      close.turnId = messageId
      close.nativeItemId = open.nativeItemId
      close.safeAttributes = { toolName: capped(toolName, 120) }
      result.events.push(close)
      result.recognizedClasses.push(OPENCODE_CLASS_TOOL)
      continue
    }
    if (partType === 'step-start') {
      const at = occurredAtOf(row.time_created)
      if (at === null) {
        result.malformed += 1
        continue
      }
      const ingest = baseIngest(
        context,
        at,
        'turn.started',
        `opencode:part:${capped(id, 120)}`,
        'part.step-start'
      )
      ingest.turnId = id
      ingest.nativeItemId = id
      result.events.push(ingest)
      result.recognizedClasses.push(OPENCODE_CLASS_TURN)
      continue
    }
    if (partType === 'step-finish') {
      const at = occurredAtOf(row.time_updated ?? row.time_created)
      if (at === null) {
        result.malformed += 1
        continue
      }
      const reason = asString(data.reason)
      const turnId = finishTurn.get(id)?.id ?? id
      const ingest = baseIngest(
        context,
        at,
        reason !== null && COMPLETE_REASONS.has(reason)
          ? 'turn.completed'
          : 'turn.failed',
        `opencode:part:${capped(id, 120)}`,
        'part.step-finish'
      )
      ingest.turnId = turnId
      ingest.nativeItemId = id
      ingest.safeAttributes = {
        ...(reason !== null ? { reason: capped(reason, 40) } : {}),
      }
      result.events.push(ingest)
      result.recognizedClasses.push(OPENCODE_CLASS_TURN)
      const tokens = asRecord(data.tokens)
      if (tokens !== null) {
        const model = baseIngest(
          context,
          at,
          'model.completed',
          `opencode:part:${capped(id, 120)}:model`,
          'part.step-finish'
        )
        model.turnId = turnId
        model.nativeItemId = id
        const cache = asRecord(tokens.cache)
        model.safeAttributes = {
          ...(asInt(tokens.input) !== null
            ? { inputTokens: asInt(tokens.input) }
            : {}),
          ...(asInt(tokens.output) !== null
            ? { outputTokens: asInt(tokens.output) }
            : {}),
          ...(asInt(tokens.reasoning) !== null
            ? { reasoningTokens: asInt(tokens.reasoning) }
            : {}),
          ...(cache && asInt(cache.read) !== null
            ? { cachedTokens: asInt(cache.read) }
            : {}),
          ...(typeof data.cost === 'number'
            ? { cost: data.cost }
            : {}),
        }
        result.events.push(model)
        result.recognizedClasses.push(OPENCODE_CLASS_MODEL)
      }
      continue
    }
    if (
      partType === 'text' ||
      partType === 'reasoning' ||
      partType === 'patch' ||
      partType === 'file'
    ) {
      // Content carriers: recognized so coverage stays honest,
      // never read and never events.
      result.recognizedClasses.push(OPENCODE_CLASS_MESSAGE)
      continue
    }
    result.unrecognizedClasses.push(`opencode.part:${partType ?? 'null'}`)
  }

  for (const message of snapshot.messages ?? []) {
    const row = asRecord(message)
    const sessionId = row ? asString(row.session_id) : null
    if (row === null || sessionId !== context.externalSessionId) {
      result.malformed += 1
      continue
    }
    result.recognizedClasses.push(OPENCODE_CLASS_MESSAGE)
  }

  for (const event of snapshot.events ?? []) {
    const row = asRecord(event)
    // Live bus rows duplicate store state for the same session; the
    // store rows are authoritative, so bus rows count but stay silent.
    if (row === null) {
      result.malformed += 1
      continue
    }
    result.recognizedClasses.push(OPENCODE_CLASS_BUS)
  }

  return result
}

function parseJson(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'string') return null
  try {
    return asRecord(JSON.parse(value))
  } catch {
    return null
  }
}
