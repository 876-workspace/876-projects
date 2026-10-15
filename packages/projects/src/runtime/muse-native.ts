import type { RuntimeEventIngest } from './envelope.js'
import type { ObserverCapabilities } from './capabilities.js'

/**
 * Muse native-log adapter. Maps session.jsonl flat records into
 * normalized runtime envelopes. Record inventory verified against real
 * Muse 1.4.8 session logs; only schema v1 records are mapped.
 *
 * Verified signals: session.opened.observed, session.end, run started
 * + terminal (turn brackets), model_response_created + model_completed
 * (model timing + token usage), task tool.* lifecycle (tool brackets),
 * subagent spawn_accepted + result_ready. Approvals, dedicated quota
 * records, and compaction brackets were NOT observed and stay
 * unsupported — never fabricated.
 *
 * Tier 0: prompt text, reasoning, tool arguments/outputs, and error
 * bodies are read transiently (quota classification only) and never
 * stored. Failure reasons never leave this module.
 */
export const MUSE_HARNESS_KEY = 'muse-code'
export const MUSE_SUPPORTED_MAJOR = 1
export const MUSE_SUPPORTED_MINOR = 4
export const MUSE_SUPPORTED_RECORD_VERSION = 1

export const MUSE_CLASS_SESSION = 'muse.session'
export const MUSE_CLASS_TURN = 'muse.turn'
export const MUSE_CLASS_MODEL = 'muse.model'
export const MUSE_CLASS_TOOL = 'muse.tool'
export const MUSE_CLASS_SUBAGENT = 'muse.subagent'
export const MUSE_CLASS_MODEL_TASK = 'muse.task.model'
export const MUSE_CLASS_INTERNAL = 'muse.internal'
export const MUSE_CLASS_QUOTA = 'muse.quota'

export const MUSE_NATIVE_CAPABILITIES: ObserverCapabilities = [
  { kind: MUSE_CLASS_SESSION, expected: true, source: 'native-log' },
  { kind: MUSE_CLASS_TURN, expected: true, source: 'native-log' },
  { kind: MUSE_CLASS_MODEL, expected: true, source: 'native-log' },
  { kind: MUSE_CLASS_TOOL, expected: true, source: 'native-log' },
  { kind: MUSE_CLASS_SUBAGENT, expected: true, source: 'native-log' },
  { kind: 'muse.approval', expected: false, source: 'native-log' },
  { kind: MUSE_CLASS_QUOTA, expected: false, source: 'native-log' },
  { kind: 'muse.compaction', expected: false, source: 'native-log' },
]

/**
 * Payload schema versions observed on Muse 1.4.8, per payload type.
 * A known type with an unexpected version is malformed (loud drift,
 * caught by blind detection) — never mapped on a guess.
 */
const EXPECTED_PAYLOAD_SCHEMA: Record<string, number> = {
  'session.opened.observed': 1,
  'session.end': 1,
  'runtime.session': 1,
  'runtime.session.task': 1,
  'runtime.session.metadata': 1,
  'tool_batch.effect.started': 1,
  'tool_batch.effect.terminal': 1,
  'subagent.control.spawn_accepted': 4,
  'subagent.control.status_updated': 1,
  'subagent.control.result_ready': 2,
}

export function isSupportedMuseVersion(version: string | null): boolean {
  if (version === null) return false
  const match = /^(\d+)\.(\d+)/.exec(version.trim())
  if (!match) return false
  return (
    Number(match[1]) === MUSE_SUPPORTED_MAJOR &&
    Number(match[2]) === MUSE_SUPPORTED_MINOR
  )
}

export type MuseMapperContext = {
  organizationId: string
  credentialId: string
  externalSessionId: string
  projectId: string | null
  harnessVersion: string | null
}

export type MuseMapperWarning = {
  code: string
  detail: string
}

export type MuseMapperResult = {
  events: RuntimeEventIngest[]
  warnings: MuseMapperWarning[]
  recognizedClasses: string[]
  unrecognizedClasses: string[]
  malformed: number
  /** task_id -> task_kind joins learned; thread across batches. */
  taskKinds: Record<string, string>
}

export function emptyMuseResult(
  taskKinds: Record<string, string> = {}
): MuseMapperResult {
  return {
    events: [],
    warnings: [],
    recognizedClasses: [],
    unrecognizedClasses: [],
    malformed: 0,
    taskKinds: { ...taskKinds },
  }
}

const QUOTA_TEXT = /rate.?limit|quota|usage.?exhaust|too many requests|\b429\b/i

/** Transient failure-text classification. The text never leaves here. */
export function isQuotaFailureText(reason: unknown): boolean {
  return typeof reason === 'string' && QUOTA_TEXT.test(reason)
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

/** recorded_at is microseconds; envelopes carry whole seconds. */
function occurredAtOf(recordedAt: unknown): number | null {
  if (typeof recordedAt !== 'number' || !Number.isFinite(recordedAt))
    return null
  return Math.floor(recordedAt / 1_000_000)
}

function baseIngest(
  context: MuseMapperContext,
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
    harnessKey: MUSE_HARNESS_KEY,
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

/** Known harness-internal noise: recognized, counted, never events. */
const INTERNAL_RUN_EVENTS = new Set([
  'task_stream_linked',
  'goal_usage_attribution',
  'provider_request_options_configured',
  'model_input_trace_recorded',
  'assistant_tool_calls_committed',
  'tool_result_batch_committed',
  'memory_reminder_child_session_linked',
  'reminder_proposal',
  'reminder_reconciler_outcome',
  'skill_reminder_decision',
  'reasoning_committed',
  'reasoning_summary_delta',
  'reasoning_summary_committed',
  'assistant_message_committed',
  'resource_usage_sampled',
  'context_block_diagnostic',
  'todo_snapshot_updated',
  'inbox_item_queued',
  'inbox_item_drained',
  'inbox_delivery_anomaly',
  'model_request_configured',
  'context_compaction_candidate',
  'context_compaction_installed',
  'context_projection_checkpoint',
  'reminder_installed',
  'tool_results_cleared',
  'skill_read_observed',
  'user_prompt_display',
  'task_backgrounded',
])

const INTERNAL_TASK_EVENTS = new Set([
  'accepted',
  'scheduled',
  'side_effect_intent',
  'status',
  'output',
  'tool_output_ref',
  'rejected',
])

export function mapMuseRecords(
  context: MuseMapperContext,
  records: unknown[],
  knownTaskKinds: Record<string, string> = {}
): MuseMapperResult {
  const result = emptyMuseResult(knownTaskKinds)
  if (!isSupportedMuseVersion(context.harnessVersion)) {
    result.warnings.push({
      code: 'unsupported-harness-version',
      detail: `muse-code ${context.harnessVersion ?? 'unknown'} is not mapped`,
    })
    result.malformed += records.length
    return result
  }

  // Pre-scan: task started/completed/failed events carry no task_kind,
  // so learn task_id -> task_kind joins from proposed events first.
  for (const record of records) {
    const flat = asRecord(record)
    const payload = flat ? asRecord(flat.payload) : null
    const event = payload ? asRecord(payload.event) : null
    if (
      flat?.payload_type === 'runtime.session' &&
      payload?.kind === 'task' &&
      event?.kind === 'proposed'
    ) {
      const taskId = asString(payload.task_id ?? event.task_id)
      const taskKind = asString(event.task_kind)
      if (taskId !== null && taskKind !== null)
        result.taskKinds[taskId] = taskKind
    }
  }

  for (const record of records) {
    const flat = asRecord(record)
    const payload = flat ? asRecord(flat.payload) : null
    const stream = flat ? asRecord(flat.stream) : null
    const payloadType = flat ? asString(flat.payload_type) : null
    const occurredAt =
      flat && flat.schema_version === MUSE_SUPPORTED_RECORD_VERSION
        ? occurredAtOf(flat.recorded_at)
        : null
    const recordId = flat ? asString(flat.id) : null
    const streamId = stream ? asString(stream.id) : null
    // Event-mapping types pin their exact observed payload schema;
    // recognized noise only needs a well-formed schema marker since
    // its shape is never read.
    const expectedSchema =
      payloadType !== null ? EXPECTED_PAYLOAD_SCHEMA[payloadType] : undefined
    const payloadSchema = flat?.payload_schema_version
    const payloadSchemaOk =
      expectedSchema !== undefined
        ? payloadSchema === expectedSchema
        : Number.isInteger(payloadSchema) && (payloadSchema as number) >= 1
    if (
      flat === null ||
      payload === null ||
      payloadType === null ||
      occurredAt === null ||
      recordId === null ||
      !payloadSchemaOk ||
      streamId !== context.externalSessionId
    ) {
      result.malformed += 1
      continue
    }
    const sourceEventId = `muse:${capped(recordId, 200)}`
    const event = asRecord(payload.event)
    const entry = asRecord(payload.record)
    const payloadKind = asString(payload.kind)
    const eventKind = event ? asString(event.kind) : null
    const runId = asString(payload.run_id)

    if (payloadType === 'session.opened.observed') {
      const ingest = baseIngest(
        context,
        occurredAt,
        'session.started',
        sourceEventId,
        payloadType
      )
      const sessionId = entry ? asString(entry.session_id) : null
      ingest.nativeItemId = sessionId
      ingest.safeAttributes = {
        resumed: entry?.resume === true,
        ...(entry && typeof entry.workspace_kind === 'string'
          ? { workspaceKind: capped(entry.workspace_kind) }
          : {}),
        ...(entry && typeof entry.security_mode === 'string'
          ? { securityMode: capped(entry.security_mode) }
          : {}),
      }
      result.events.push(ingest)
      result.recognizedClasses.push(MUSE_CLASS_SESSION)
      continue
    }

    if (payloadType === 'session.end') {
      const ingest = baseIngest(
        context,
        occurredAt,
        'session.ended',
        sourceEventId,
        payloadType
      )
      ingest.nativeItemId = entry ? asString(entry.session_id) : null
      const exitReason = entry ? asString(entry.exit_reason) : null
      const uptimeMs = entry ? asInt(entry.uptime_ms) : null
      ingest.safeAttributes = {
        ...(exitReason !== null ? { exitReason: capped(exitReason) } : {}),
        ...(uptimeMs !== null ? { uptimeMs } : {}),
      }
      result.events.push(ingest)
      result.recognizedClasses.push(MUSE_CLASS_SESSION)
      continue
    }

    if (payloadType === 'runtime.session' && payloadKind === 'run') {
      if (eventKind === 'started' && runId !== null) {
        // The turn bracket. event.prompt is deliberately never read.
        const ingest = baseIngest(
          context,
          occurredAt,
          'turn.started',
          sourceEventId,
          'run.started'
        )
        ingest.turnId = runId
        ingest.nativeItemId = runId
        result.events.push(ingest)
        result.recognizedClasses.push(MUSE_CLASS_TURN)
        continue
      }
      if (eventKind === 'terminal' && runId !== null && event !== null) {
        const terminal = asString(event.terminal)
        const kind =
          terminal === 'completed'
            ? 'turn.completed'
            : terminal === 'failed'
              ? 'turn.failed'
              : terminal === 'cancelled'
                ? 'turn.cancelled'
                : null
        if (kind === null) {
          result.unrecognizedClasses.push(`muse.turn:${terminal ?? 'null'}`)
          result.warnings.push({
            code: 'unmapped-muse-terminal',
            detail: `run.terminal=${terminal ?? 'null'}`,
          })
          continue
        }
        const ingest = baseIngest(
          context,
          occurredAt,
          kind,
          sourceEventId,
          'run.terminal'
        )
        ingest.turnId = runId
        ingest.nativeItemId = runId
        const turnMs = asInt(event.turn_duration_ms)
        const ttfbMs = asInt(event.time_to_first_token_ms)
        ingest.safeAttributes = {
          ...(turnMs !== null ? { turnDurationMs: turnMs } : {}),
          ...(ttfbMs !== null ? { timeToFirstTokenMs: ttfbMs } : {}),
        }
        result.events.push(ingest)
        result.recognizedClasses.push(MUSE_CLASS_TURN)
        continue
      }
      if (eventKind === 'model_response_created' && runId !== null) {
        const ingest = baseIngest(
          context,
          occurredAt,
          'model.started',
          sourceEventId,
          'run.model_response_created'
        )
        ingest.turnId = runId
        ingest.nativeItemId =
          event !== null ? asString(event.response_id) : null
        result.events.push(ingest)
        result.recognizedClasses.push(MUSE_CLASS_MODEL)
        continue
      }
      if (eventKind === 'model_completed' && runId !== null && event !== null) {
        const ingest = baseIngest(
          context,
          occurredAt,
          'model.completed',
          sourceEventId,
          'run.model_completed'
        )
        ingest.turnId = runId
        const usage = asRecord(event.usage)
        ingest.safeAttributes = {
          ...(asString(event.model) !== null
            ? { model: capped(asString(event.model) as string, 120) }
            : {}),
          ...(asInt(event.duration_ms) !== null
            ? { durationMs: asInt(event.duration_ms) }
            : {}),
          ...(asString(event.finish_reason) !== null
            ? {
                finishReason: capped(
                  asString(event.finish_reason) as string,
                  60
                ),
              }
            : {}),
          ...(usage && asInt(usage.input_tokens) !== null
            ? { inputTokens: asInt(usage.input_tokens) }
            : {}),
          ...(usage && asInt(usage.output_tokens) !== null
            ? { outputTokens: asInt(usage.output_tokens) }
            : {}),
          ...(usage && asInt(usage.reasoning_tokens) !== null
            ? { reasoningTokens: asInt(usage.reasoning_tokens) }
            : {}),
          ...(usage &&
          (asInt(usage.cached_tokens) !== null ||
            asInt(usage.cache_read_tokens) !== null)
            ? {
                cachedTokens:
                  (asInt(usage.cached_tokens) ?? 0) +
                  (asInt(usage.cache_read_tokens) ?? 0),
              }
            : {}),
        }
        result.events.push(ingest)
        result.recognizedClasses.push(MUSE_CLASS_MODEL)
        continue
      }
      if (eventKind !== null && INTERNAL_RUN_EVENTS.has(eventKind)) {
        result.recognizedClasses.push(MUSE_CLASS_INTERNAL)
        continue
      }
      result.unrecognizedClasses.push(`muse.run:${eventKind ?? 'null'}`)
      continue
    }

    if (payloadType === 'runtime.session' && payloadKind === 'task') {
      const taskId = asString(payload.task_id ?? event?.task_id)
      const taskKind =
        taskId !== null ? (result.taskKinds[taskId] ?? null) : null
      if (eventKind === 'proposed') {
        // Join only; the started event opens the tool bracket.
        result.recognizedClasses.push(
          taskKind?.startsWith('tool.') === true
            ? MUSE_CLASS_TOOL
            : taskKind === 'model.meta.response'
              ? MUSE_CLASS_MODEL_TASK
              : MUSE_CLASS_INTERNAL
        )
        continue
      }
      if (
        (eventKind === 'started' ||
          eventKind === 'completed' ||
          eventKind === 'failed' ||
          eventKind === 'cancelled') &&
        taskId !== null &&
        taskKind?.startsWith('tool.') === true
      ) {
        if (eventKind === 'cancelled') {
          // No tool.cancelled envelope kind exists; a cancelled tool is
          // neither completion nor failure, so it maps to no event.
          result.recognizedClasses.push(MUSE_CLASS_TOOL)
          continue
        }
        const kind =
          eventKind === 'started'
            ? 'tool.started'
            : eventKind === 'completed'
              ? 'tool.completed'
              : 'tool.failed'
        const ingest = baseIngest(
          context,
          occurredAt,
          kind,
          sourceEventId,
          `task.${eventKind}`
        )
        ingest.turnId = runId
        ingest.nativeItemId = taskId
        ingest.safeAttributes = {
          toolName: capped(taskKind.slice('tool.'.length), 120),
        }
        result.events.push(ingest)
        result.recognizedClasses.push(MUSE_CLASS_TOOL)
        if (eventKind === 'failed' && isQuotaFailureText(event?.reason)) {
          const quota = baseIngest(
            context,
            occurredAt,
            'quota.exhausted',
            `${sourceEventId}:quota`,
            'task.failed:quota'
          )
          quota.turnId = runId
          quota.nativeItemId = taskId
          quota.safeAttributes = { failedClass: MUSE_CLASS_TOOL }
          result.events.push(quota)
          result.recognizedClasses.push(MUSE_CLASS_QUOTA)
        }
        continue
      }
      if (
        eventKind === 'failed' &&
        taskId !== null &&
        taskKind === 'model.meta.response'
      ) {
        const ingest = baseIngest(
          context,
          occurredAt,
          'model.failed',
          sourceEventId,
          'task.failed'
        )
        ingest.turnId = runId
        ingest.nativeItemId = taskId
        result.events.push(ingest)
        result.recognizedClasses.push(MUSE_CLASS_MODEL)
        continue
      }
      if (
        eventKind !== null &&
        (INTERNAL_TASK_EVENTS.has(eventKind) ||
          taskKind === null ||
          taskKind === 'model.meta.response' ||
          !taskKind.startsWith('tool.'))
      ) {
        result.recognizedClasses.push(
          taskKind === 'model.meta.response'
            ? MUSE_CLASS_MODEL_TASK
            : MUSE_CLASS_INTERNAL
        )
        continue
      }
      result.unrecognizedClasses.push(`muse.task:${eventKind ?? 'null'}`)
      continue
    }

    if (
      payloadType === 'tool_batch.effect.started' ||
      payloadType === 'tool_batch.effect.terminal'
    ) {
      // Duplicate of the task tool.* lifecycle for the same task_id;
      // task records are authoritative (they carry the tool/model
      // distinction), so batch records count but never emit.
      result.recognizedClasses.push(MUSE_CLASS_INTERNAL)
      continue
    }

    if (payloadType === 'subagent.control.spawn_accepted' && entry !== null) {
      const ingest = baseIngest(
        context,
        occurredAt,
        'subagent.started',
        sourceEventId,
        payloadType
      )
      const subagentId = asString(entry.subagent_id)
      ingest.nativeItemId = subagentId
      ingest.turnId = asString(entry.parent_run_id)
      const role = asString(entry.role)
      const depth = asInt(entry.depth)
      ingest.safeAttributes = {
        ...(role !== null ? { role: capped(role, 60) } : {}),
        ...(depth !== null ? { depth } : {}),
      }
      result.events.push(ingest)
      result.recognizedClasses.push(MUSE_CLASS_SUBAGENT)
      continue
    }

    if (payloadType === 'subagent.control.result_ready' && entry !== null) {
      const ingest = baseIngest(
        context,
        occurredAt,
        'subagent.completed',
        sourceEventId,
        payloadType
      )
      ingest.nativeItemId = asString(entry.subagent_id)
      // result summary/text are never read; only classifiers survive.
      const errorKind = asString(entry.error_kind)
      const outcome = asString(entry.result_report_outcome)
      const chars = asInt(entry.final_message_chars)
      ingest.safeAttributes = {
        ...(errorKind !== null ? { errorKind: capped(errorKind, 80) } : {}),
        ...(outcome !== null ? { reportOutcome: capped(outcome, 40) } : {}),
        ...(chars !== null ? { finalMessageChars: chars } : {}),
      }
      result.events.push(ingest)
      result.recognizedClasses.push(MUSE_CLASS_SUBAGENT)
      continue
    }

    if (
      payloadType === 'runtime.session.task' ||
      payloadType === 'runtime.session.metadata' ||
      payloadType === 'runtime.session.route_facts' ||
      payloadType === 'runtime.session.capture_selection' ||
      payloadType === 'run.model.configured' ||
      payloadType === 'runtime.user_intent.accepted' ||
      payloadType === 'runtime.user_intent.materialized' ||
      payloadType === 'runtime.retained_fact' ||
      payloadType === 'runtime.command_intake.settled' ||
      payloadType === 'runtime.command_intake.session_name.received' ||
      payloadType === 'session.name.changed' ||
      payloadType === 'session.workspace_branch.observed' ||
      payloadType === 'session.startup_phases.observed' ||
      payloadType === 'runtime.mcp_tool_identity_catalog' ||
      payloadType === 'subagent.control.status_updated' ||
      payloadType === 'subagent.control.resume_context_recorded' ||
      payloadType === 'subagent.control.attempt_admitted' ||
      payloadType === 'subagent.control.child_session_bound' ||
      payloadType === 'subagent.control.start_attested' ||
      payloadType === 'subagent.control.runtime_observed' ||
      payloadType === 'async.owner.attempt_admitted' ||
      payloadType === 'reminder.cleanup_effect.started' ||
      payloadType === 'reminder.cleanup_effect.terminal'
    ) {
      result.recognizedClasses.push(MUSE_CLASS_INTERNAL)
      continue
    }

    result.unrecognizedClasses.push(
      `muse.unknown:${capped(payloadType, 120)}:${eventKind ?? payloadKind ?? 'null'}`
    )
  }

  return result
}
