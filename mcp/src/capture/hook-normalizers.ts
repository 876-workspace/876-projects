import { createHash } from 'node:crypto'

import type { CaptureEventName, CaptureHookEvent } from './types.js'

type NativePayload = Record<string, unknown>

const EVENT_NAMES: Record<string, CaptureEventName> = {
  sessionstart: 'session-start',
  session_start: 'session-start',
  sessionstartresume: 'session-start',
  sessionend: 'session-end',
  session_end: 'session-end',
  stop: 'stop',
  turnstop: 'stop',
  turn_stop: 'stop',
  precompact: 'pre-compact',
  pre_compact: 'pre-compact',
  postcompact: 'post-compact',
  post_compact: 'post-compact',
  pretooluse: 'tool-start',
  toolstart: 'tool-start',
  tool_start: 'tool-start',
  posttooluse: 'tool-finish',
  toolfinish: 'tool-finish',
  tool_finish: 'tool-finish',
  posttoolusefailure: 'tool-failure',
  toolfailure: 'tool-failure',
  tool_failure: 'tool-failure',
  subagentstart: 'subagent-start',
  subagent_start: 'subagent-start',
  subagentstop: 'subagent-stop',
  subagent_stop: 'subagent-stop',
}

function stringValue(payload: NativePayload, ...keys: string[]) {
  for (const key of keys) {
    const value = payload[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return undefined
}

function stableNativeId(value: string | undefined) {
  if (!value || value.length <= 120) return value
  const digest = createHash('sha256').update(value).digest('hex').slice(0, 40)
  return `${value.slice(0, 70)}-${digest}`
}

function numberValue(payload: NativePayload, ...keys: string[]) {
  for (const key of keys) {
    const value = payload[key]
    if (typeof value === 'number' && Number.isFinite(value)) return value
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value)
      if (Number.isFinite(parsed)) return parsed
    }
  }
  return undefined
}

function booleanValue(payload: NativePayload, ...keys: string[]) {
  for (const key of keys) {
    const value = payload[key]
    if (typeof value === 'boolean') return value
  }
  return undefined
}

function normalizeEvent(payload: NativePayload, override?: string) {
  const raw =
    override ??
    stringValue(
      payload,
      'hook_event_name',
      'event',
      'event_name',
      'hook',
      'type'
    )
  if (!raw) return null
  const compact = raw.replace(/[ .-]/g, '').toLowerCase()
  return EVENT_NAMES[raw.toLowerCase()] ?? EVENT_NAMES[compact] ?? null
}

function normalizeTimestamp(payload: NativePayload) {
  const value = numberValue(payload, 'timestamp', 'at', 'created_at')
  if (value === undefined) return Math.floor(Date.now() / 1000)
  return value > 10_000_000_000 ? Math.floor(value / 1000) : Math.floor(value)
}

function safeMetadata(payload: NativePayload): CaptureHookEvent['metadata'] {
  const metadata: CaptureHookEvent['metadata'] = {}
  const agentType = stringValue(payload, 'agent_type', 'subagent_type')
  const status = stringValue(payload, 'status', 'result')
  const toolName = stringValue(payload, 'tool_name', 'toolName', 'name')
  const durationMs = numberValue(payload, 'duration_ms', 'durationMs')
  const success = booleanValue(payload, 'success', 'ok')
  if (agentType) metadata.agentType = agentType.slice(0, 100)
  if (status) metadata.status = status.slice(0, 80)
  if (toolName) metadata.toolName = toolName.slice(0, 120)
  if (durationMs !== undefined && durationMs >= 0)
    metadata.durationMs = Math.min(Math.floor(durationMs), 86_400_000)
  if (success !== undefined) metadata.success = success
  return metadata
}

export function normalizeHookEvent(
  harness: CaptureHookEvent['harness'],
  payload: NativePayload,
  eventOverride?: string
): CaptureHookEvent | null {
  const event = normalizeEvent(payload, eventOverride)
  const nativeSessionId = stableNativeId(
    stringValue(payload, 'session_id', 'conversation_id', 'thread_id')
  )
  if (!event || !nativeSessionId) return null

  const nativeAgentId = stableNativeId(
    stringValue(payload, 'agent_id', 'subagent_id')
  )
  const transcriptPath = stringValue(payload, 'transcript_path')
  const agentTranscriptPath = stringValue(
    payload,
    'agent_transcript_path',
    'subagent_transcript_path'
  )
  const model = stringValue(payload, 'model', 'model_id', 'model_key')

  return {
    harness,
    event,
    nativeSessionId,
    ...(nativeAgentId ? { nativeAgentId } : {}),
    ...(transcriptPath ? { transcriptPath } : {}),
    ...(agentTranscriptPath ? { agentTranscriptPath } : {}),
    ...(model ? { model } : {}),
    timestamp: normalizeTimestamp(payload),
    metadata: safeMetadata(payload),
  }
}

export function normalizeClaudeCodeHook(payload: NativePayload) {
  return normalizeHookEvent('claude-code', payload)
}

export function normalizeCodexHook(payload: NativePayload) {
  return normalizeHookEvent('codex-cli', payload)
}

export function normalizeCursorHook(payload: NativePayload) {
  return normalizeHookEvent('cursor', payload)
}
