/**
 * Every Projects product-telemetry event and the only properties it may carry.
 *
 * AI events send metadata, never content (D14): no prompts, transcripts,
 * system prompts, tool inputs or outputs, code, file paths, titles or report
 * text. `$ai_input` and `$ai_output` are never set. Names follow D06
 * (`projects.<object>.<action>`); PostHog LLM analytics built-ins keep their
 * `$ai_*` names. The allowlist test fails when a property is added here.
 */
export const TELEMETRY_EVENTS = {
  /** One model call the runtime observer recorded for an Execution. */
  $ai_generation: [
    '$ai_trace_id',
    '$ai_span_id',
    '$ai_model',
    '$ai_provider',
    '$ai_input_tokens',
    '$ai_output_tokens',
    '$ai_cache_read_input_tokens',
    '$ai_total_cost_usd',
    '$ai_latency',
    '$ai_is_error',
    '$ai_http_status',
    'harness',
    'error_class',
    'execution_id',
    'run_id',
    'issue_id',
  ],
  /** One Execution (agent session) that reached a terminal status. */
  $ai_trace: [
    '$ai_trace_id',
    '$ai_span_name',
    '$ai_model',
    '$ai_provider',
    '$ai_input_tokens',
    '$ai_output_tokens',
    '$ai_cache_read_input_tokens',
    '$ai_total_cost_usd',
    '$ai_latency',
    '$ai_is_error',
    'harness',
    'outcome',
    'error_class',
    'model_call_count',
    'tool_call_count',
    'delegation_depth',
    'execution_id',
    'run_id',
    'issue_id',
  ],
  'projects.issue.created': [
    'issue_id',
    'project_id',
    'actor_type',
    'source',
    'has_parent',
  ],
  'projects.plan.imported': [
    'plan_id',
    'run_id',
    'issue_id',
    'project_id',
    'item_count',
    'problem_count',
  ],
  'projects.agent.delegation_started': [
    'execution_id',
    'run_id',
    'harness',
    '$ai_model',
    'role',
  ],
  'projects.agent.execution_completed': [
    'execution_id',
    'run_id',
    'issue_id',
    'harness',
    '$ai_model',
    'role',
    'outcome',
    'error_class',
    'duration_seconds',
  ],
} as const satisfies Record<string, readonly string[]>

export type TelemetryEventName = keyof typeof TELEMETRY_EVENTS

export type TelemetryValue = string | number | boolean

export type TelemetryProperties<E extends TelemetryEventName> = Partial<
  Record<(typeof TELEMETRY_EVENTS)[E][number], TelemetryValue | null>
>

/** Context the client adds to every event; also allowlisted. */
export const TELEMETRY_CONTEXT_PROPERTIES = [
  'app',
  'edition',
  'environment',
  '$groups',
  '$process_person_profile',
  '$lib',
] as const

const MAX_STRING_LENGTH = 200

/**
 * Keeps only the event's listed properties with scalar values. Strings longer
 * than an identifier, objects, arrays, `null` and non-finite numbers are
 * dropped, so a caller cannot smuggle content through an allowed name.
 */
export function toTelemetryProperties<E extends TelemetryEventName>(
  event: E,
  properties: TelemetryProperties<E>
): Record<string, TelemetryValue> {
  const allowed = new Set<string>(TELEMETRY_EVENTS[event])
  const kept: Record<string, TelemetryValue> = {}
  for (const [key, value] of Object.entries(properties)) {
    if (!allowed.has(key)) continue
    if (typeof value === 'boolean') kept[key] = value
    else if (typeof value === 'number' && Number.isFinite(value))
      kept[key] = value
    else if (
      typeof value === 'string' &&
      value.length > 0 &&
      value.length <= MAX_STRING_LENGTH
    )
      kept[key] = value
  }
  return kept
}

const ERROR_CLASS = /^[a-z0-9][a-z0-9_.:-]{0,63}$/i

/**
 * Reduces a failure to a short class (`429`, `quota_exhausted`). Anything that
 * looks like free text becomes `unclassified`, because termination reasons and
 * status messages can quote agent output.
 */
export function toErrorClass(value: string | null | undefined): string | null {
  if (value == null || value === '') return null
  const trimmed = value.trim()
  return ERROR_CLASS.test(trimmed) ? trimmed.toLowerCase() : 'unclassified'
}
