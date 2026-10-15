import type { RuntimeEventIngest } from './envelope.js'
import type { ObserverCapabilities } from './capabilities.js'

/**
 * Cline native-store adapter. Maps ~/.cline session.json +
 * messages.json into normalized runtime envelopes. Shapes verified
 * against cline 3.0.68 store format v1; prompts, message text,
 * thinking, and tool inputs/outputs are never read.
 *
 * Provenance notes: the CLI binary carries no OpenTelemetry surface,
 * so the store is the adapter. Turn brackets are unsupported: user
 * messages mostly carry tool results rather than user turns, so
 * turnId stays null and working state rests on fresh tool events.
 * Per-call model usage does not exist; session totals ride on
 * session.ended as metadata.
 */
export const CLINE_HARNESS_KEY = 'cline'
export const CLINE_SUPPORTED_MAJOR = 3
export const CLINE_SUPPORTED_MINOR = 0
export const CLINE_SUPPORTED_STORE_VERSION = 1

export const CLINE_CLASS_SESSION = 'cline.session'
export const CLINE_CLASS_TOOL = 'cline.tool'
export const CLINE_CLASS_MESSAGE = 'cline.message'

export const CLINE_NATIVE_CAPABILITIES: ObserverCapabilities = [
  { kind: CLINE_CLASS_SESSION, expected: true, source: 'native-log' },
  { kind: CLINE_CLASS_TOOL, expected: true, source: 'native-log' },
  { kind: 'cline.turn', expected: false, source: 'native-log' },
  { kind: 'cline.model', expected: false, source: 'native-log' },
  { kind: 'cline.approval', expected: false, source: 'native-log' },
  { kind: 'cline.quota', expected: false, source: 'native-log' },
  { kind: 'cline.compaction', expected: false, source: 'native-log' },
]

export function isSupportedClineVersion(version: string | null): boolean {
  if (version === null) return false
  const match = /^(\d+)\.(\d+)/.exec(version.trim())
  if (!match) return false
  return (
    Number(match[1]) === CLINE_SUPPORTED_MAJOR &&
    Number(match[2]) === CLINE_SUPPORTED_MINOR
  )
}

export type ClineMapperContext = {
  organizationId: string
  credentialId: string
  externalSessionId: string
  projectId: string | null
  harnessVersion: string | null
}

export type ClineStoreSnapshot = {
  session?: unknown
  messages?: unknown
}

export type ClineMapperResult = {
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

/** Message timestamps are milliseconds; session stamps are ISO. */
function occurredAtOf(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value))
    return Math.floor(value / 1000)
  if (typeof value === 'string' && value.length > 0) {
    const parsed = Date.parse(value)
    if (!Number.isNaN(parsed)) return Math.floor(parsed / 1000)
  }
  return null
}

function baseIngest(
  context: ClineMapperContext,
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
    harnessKey: CLINE_HARNESS_KEY,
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

export function mapClineSnapshot(
  context: ClineMapperContext,
  snapshot: ClineStoreSnapshot
): ClineMapperResult {
  const result: ClineMapperResult = {
    events: [],
    warnings: [],
    recognizedClasses: [],
    unrecognizedClasses: [],
    malformed: 0,
  }
  if (!isSupportedClineVersion(context.harnessVersion)) {
    result.warnings.push({
      code: 'unsupported-harness-version',
      detail: `cline ${context.harnessVersion ?? 'unknown'} is not mapped`,
    })
    result.malformed += 1
    return result
  }

  const session = asRecord(snapshot.session)
  if (session !== null) {
    const id = asString(session.session_id)
    const started = occurredAtOf(session.started_at)
    if (
      id === null ||
      id !== context.externalSessionId ||
      started === null ||
      session.version !== CLINE_SUPPORTED_STORE_VERSION
    ) {
      result.malformed += 1
    } else {
      const ingest = baseIngest(
        context,
        started,
        'session.started',
        `cline:session:${capped(id, 160)}`,
        'session.json'
      )
      ingest.nativeItemId = id
      const model = asString(session.model)
      const provider = asString(session.provider)
      ingest.safeAttributes = {
        ...(model !== null ? { model: capped(model, 120) } : {}),
        ...(provider !== null ? { provider: capped(provider, 60) } : {}),
      }
      result.events.push(ingest)
      result.recognizedClasses.push(CLINE_CLASS_SESSION)
      const ended = occurredAtOf(session.ended_at)
      if (ended !== null) {
        const close = baseIngest(
          context,
          ended,
          'session.ended',
          `cline:session:${capped(id, 160)}:end`,
          'session.json'
        )
        close.nativeItemId = id
        const status = asString(session.status)
        const exitCode = asInt(session.exit_code)
        const usage = asRecord(asRecord(session.metadata)?.usage)
        close.safeAttributes = {
          ...(status !== null ? { status: capped(status, 40) } : {}),
          ...(exitCode !== null ? { exitCode } : {}),
          ...(usage && asInt(usage.inputTokens) !== null
            ? { inputTokens: asInt(usage.inputTokens) }
            : {}),
          ...(usage && asInt(usage.outputTokens) !== null
            ? { outputTokens: asInt(usage.outputTokens) }
            : {}),
          ...(usage && typeof usage.totalCost === 'number'
            ? { totalCost: usage.totalCost }
            : {}),
        }
        result.events.push(close)
        result.recognizedClasses.push(CLINE_CLASS_SESSION)
      }
    }
  }

  const envelope = asRecord(snapshot.messages)
  if (envelope !== null && !Array.isArray(envelope.messages)) {
    result.malformed += 1
    return result
  }
  const list = (envelope?.messages ?? []) as unknown[]
  type ToolUse = { name: string; at: number; messageId: string | null }
  const uses = new Map<string, ToolUse>()
  type PendingResult = {
    toolUseId: string
    at: number
    failed: boolean
    name: string | null
  }
  const pending: PendingResult[] = []
  for (const message of list) {
    const row = asRecord(message)
    const content = row?.content
    const at = row ? occurredAtOf(row.ts) : null
    const messageId = row ? asString(row.id) : null
    if (row === null || at === null) {
      result.malformed += 1
      continue
    }
    result.recognizedClasses.push(CLINE_CLASS_MESSAGE)
    if (!Array.isArray(content)) continue
    for (const block of content) {
      const record = asRecord(block)
      if (record?.type === 'tool_use') {
        const id = asString(record.id)
        const name = asString(record.name)
        if (id === null || name === null) {
          result.malformed += 1
          continue
        }
        uses.set(id, { name, at, messageId })
        const ingest = baseIngest(
          context,
          at,
          'tool.started',
          `cline:tool:${capped(id, 140)}:start`,
          'messages.tool_use'
        )
        ingest.nativeItemId = id
        ingest.safeAttributes = { toolName: capped(name, 120) }
        result.events.push(ingest)
        result.recognizedClasses.push(CLINE_CLASS_TOOL)
      } else if (record?.type === 'tool_result') {
        const toolUseId = asString(record.tool_use_id)
        if (toolUseId === null) {
          result.malformed += 1
          continue
        }
        // Content is never read; only the error flag survives.
        pending.push({
          toolUseId,
          at,
          failed: record.is_error === true,
          name: asString(record.name),
        })
      }
    }
  }
  for (const item of pending) {
    const use = uses.get(item.toolUseId)
    const ingest = baseIngest(
      context,
      item.at,
      item.failed ? 'tool.failed' : 'tool.completed',
      `cline:tool:${capped(item.toolUseId, 140)}:end`,
      'messages.tool_result'
    )
    ingest.nativeItemId = item.toolUseId
    const name = use?.name ?? item.name
    ingest.safeAttributes = {
      ...(name !== null ? { toolName: capped(name, 120) } : {}),
    }
    result.events.push(ingest)
    result.recognizedClasses.push(CLINE_CLASS_TOOL)
  }

  return result
}
