import { describe, expect, it } from 'vitest'

import {
  TELEMETRY_CONTEXT_PROPERTIES,
  TELEMETRY_EVENTS,
  toErrorClass,
  toTelemetryProperties,
} from './product-telemetry.catalog.js'

/**
 * D14: Projects AI events carry metadata, never content. This list is the
 * reviewed allowlist. Adding a property to the catalog fails this test until
 * it is reviewed and added here too.
 */
const REVIEWED_ALLOWLIST: Record<string, readonly string[]> = {
  $ai_generation: [
    '$ai_cache_read_input_tokens',
    '$ai_http_status',
    '$ai_input_tokens',
    '$ai_is_error',
    '$ai_latency',
    '$ai_model',
    '$ai_output_tokens',
    '$ai_provider',
    '$ai_span_id',
    '$ai_total_cost_usd',
    '$ai_trace_id',
    'error_class',
    'execution_id',
    'harness',
    'issue_id',
    'run_id',
  ],
  $ai_trace: [
    '$ai_cache_read_input_tokens',
    '$ai_input_tokens',
    '$ai_is_error',
    '$ai_latency',
    '$ai_model',
    '$ai_output_tokens',
    '$ai_provider',
    '$ai_span_name',
    '$ai_total_cost_usd',
    '$ai_trace_id',
    'delegation_depth',
    'error_class',
    'execution_id',
    'harness',
    'issue_id',
    'model_call_count',
    'outcome',
    'run_id',
    'tool_call_count',
  ],
  'projects.agent.delegation_started': [
    '$ai_model',
    'execution_id',
    'harness',
    'role',
    'run_id',
  ],
  'projects.agent.execution_completed': [
    '$ai_model',
    'duration_seconds',
    'error_class',
    'execution_id',
    'harness',
    'issue_id',
    'outcome',
    'role',
    'run_id',
  ],
  'projects.issue.created': [
    'actor_type',
    'has_parent',
    'issue_id',
    'project_id',
    'source',
  ],
  'projects.plan.imported': [
    'issue_id',
    'item_count',
    'plan_id',
    'problem_count',
    'project_id',
    'run_id',
  ],
}

/** Names that would carry prompts, transcripts, tool payloads, code or paths. */
const CONTENT_PATTERN =
  /input$|output|prompt|transcript|message|content|text|body|markdown|summary|title|description|note|reason|(^|_)(path|paths|file|files)(_|$)|code$|diff|tool_(input|result|args)|arguments|query|url|email|author|user_name/i

describe('product telemetry property allowlist', () => {
  it('matches the reviewed allowlist exactly', () => {
    const actual = Object.fromEntries(
      Object.entries(TELEMETRY_EVENTS).map(([event, properties]) => [
        event,
        [...properties].sort(),
      ])
    )
    expect(actual).toEqual(REVIEWED_ALLOWLIST)
  })

  it('never lists a content field on any event', () => {
    for (const [event, properties] of Object.entries(TELEMETRY_EVENTS)) {
      for (const property of properties) {
        const isTokenCount = /_tokens$/.test(property)
        expect(
          !isTokenCount && CONTENT_PATTERN.test(property),
          `${event}.${property} looks like a content field`
        ).toBe(false)
      }
    }
    for (const property of TELEMETRY_CONTEXT_PROPERTIES)
      expect(CONTENT_PATTERN.test(property)).toBe(false)
  })

  it('never sets $ai_input, $ai_output or their state variants', () => {
    const all = new Set<string>(Object.values(TELEMETRY_EVENTS).flat())
    for (const forbidden of [
      '$ai_input',
      '$ai_output',
      '$ai_input_state',
      '$ai_output_state',
      '$ai_output_choices',
      '$ai_tools',
    ])
      expect(all.has(forbidden)).toBe(false)
  })

  it('drops unknown names and non-scalar or long values', () => {
    const kept = toTelemetryProperties('$ai_generation', {
      $ai_model: 'claude-sonnet',
      $ai_input_tokens: 12,
      $ai_is_error: false,
      harness: 'x'.repeat(201),
      run_id: null,
      $ai_latency: Number.NaN,
      // @ts-expect-error -- not an allowed property
      $ai_input: [{ role: 'user', content: 'secret prompt' }],
      // @ts-expect-error -- not an allowed property
      transcript: 'full transcript',
    })
    expect(kept).toEqual({
      $ai_model: 'claude-sonnet',
      $ai_input_tokens: 12,
      $ai_is_error: false,
    })
  })

  it('drops objects passed under an allowed name', () => {
    const kept = toTelemetryProperties('projects.issue.created', {
      issue_id: { title: 'Private issue title' } as unknown as string,
    })
    expect(kept).toEqual({})
  })
})

describe('toErrorClass', () => {
  it('keeps short classes and hides free text', () => {
    expect(toErrorClass('429')).toBe('429')
    expect(toErrorClass('Quota_Exhausted')).toBe('quota_exhausted')
    expect(toErrorClass('Agent said: cannot open /src/secret.ts')).toBe(
      'unclassified'
    )
    expect(toErrorClass(null)).toBeNull()
    expect(toErrorClass('')).toBeNull()
  })
})
