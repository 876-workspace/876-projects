import { describe, expect, it } from 'vitest'
import { isSupportedClaudeVersion, mapClaudeScope } from './claude-otlp.js'
import type { OtlpScopeRecords, OtlpSpan } from './otlp-records.js'
import type { OtlpMapperContext } from './otlp-shared.js'

const context: OtlpMapperContext = {
  organizationId: 'org_1',
  credentialId: 'rtcred_1',
  externalSessionId: 'native_1',
  projectId: 'prj_1',
  harnessKey: 'claude-code',
  harnessVersion: '2.1.296',
}

function span(overrides: Partial<OtlpSpan> = {}): OtlpSpan {
  return {
    traceId: 'trace1',
    spanId: 'span1',
    parentSpanId: null,
    name: 'claude_code.tool',
    startTimeUnixNano: 1_000_000_000_000n,
    endTimeUnixNano: 1_002_000_000_000n,
    attributes: {},
    status: { code: 1, message: null },
    ...overrides,
  }
}

function scope(spans: OtlpSpan[]): OtlpScopeRecords {
  return {
    scopeName: 'claude-code',
    scopeVersion: '2.1.296',
    resource: {
      attributes: {
        'service.name': 'claude-code',
        'service.version': '2.1.296',
        'session.id': 'native_1',
      },
    },
    spans,
    logs: [],
  }
}

describe('isSupportedClaudeVersion', () => {
  it('maps 2.1.x and fails closed otherwise', () => {
    expect(isSupportedClaudeVersion('2.1.296')).toBe(true)
    expect(isSupportedClaudeVersion('2.1.0')).toBe(true)
    expect(isSupportedClaudeVersion('2.2.0')).toBe(false)
    expect(isSupportedClaudeVersion('3.0.0')).toBe(false)
    expect(isSupportedClaudeVersion(null)).toBe(false)
    expect(isSupportedClaudeVersion('next')).toBe(false)
  })
})

describe('mapClaudeScope', () => {
  it('expands a tool span into start/complete with the tool name', () => {
    const result = mapClaudeScope(
      context,
      scope([
        span({
          name: 'claude_code.tool',
          attributes: { tool_name: 'Bash', tool_name_safe: 'bash' },
        }),
      ])
    )
    expect(result.events.map((event) => event.kind)).toEqual([
      'tool.started',
      'tool.completed',
    ])
    expect(result.events[0]?.occurredAt).toBe(1000)
    expect(result.events[1]?.occurredAt).toBe(1002)
    expect(result.events[0]?.safeAttributes).toEqual({ toolName: 'bash' })
    expect(result.events[1]?.parentEventId).toBe(
      result.events[0]?.sourceEventId
    )
    expect(result.recognizedClasses).toEqual(['claude_code.tool'])
  })

  it('brackets turns through interaction spans', () => {
    const result = mapClaudeScope(
      context,
      scope([span({ name: 'claude_code.interaction', spanId: 'turn9' })])
    )
    expect(result.events.map((event) => event.kind)).toEqual([
      'turn.started',
      'turn.completed',
    ])
    expect(result.events[0]?.turnId).toBe('turn9')
  })

  it('maps approval spans with the recorded decision', () => {
    const result = mapClaudeScope(
      context,
      scope([
        span({
          name: 'claude_code.tool.blocked_on_user',
          attributes: { decision: 'accept' },
        }),
      ])
    )
    expect(result.events.map((event) => event.kind)).toEqual([
      'approval.requested',
      'approval.decided',
    ])
    expect(result.events[0]?.safeAttributes).toEqual({ decision: 'accept' })
  })

  it('emits a quota event for rate-limited model spans', () => {
    const result = mapClaudeScope(
      context,
      scope([
        span({
          name: 'claude_code.llm_request',
          attributes: {
            'gen_ai.request.model': 'opus',
            'http.status_code': 429,
          },
          status: { code: 2, message: 'rate limited' },
        }),
      ])
    )
    expect(result.events.map((event) => event.kind)).toEqual([
      'model.started',
      'model.failed',
      'quota.exhausted',
    ])
    expect(result.events[0]?.safeAttributes).toEqual({
      model: 'opus',
      requestedModel: 'opus',
    })
  })

  it('counts hook and execution spans without fabricating work', () => {
    const result = mapClaudeScope(
      context,
      scope([
        span({ name: 'claude_code.hook' }),
        span({ name: 'claude_code.tool.execution', spanId: 'span2' }),
      ])
    )
    expect(result.events).toEqual([])
    expect(result.recognizedClasses).toEqual([
      'claude_code.hook',
      'claude_code.tool.execution',
    ])
  })

  it('warns on unmapped claude spans and counts foreign spans', () => {
    const result = mapClaudeScope(
      context,
      scope([
        span({ name: 'claude_code.future_thing' }),
        span({ name: 'http.client', spanId: 'span3' }),
      ])
    )
    expect(result.events).toEqual([])
    expect(result.warnings).toEqual([
      { code: 'unmapped-claude-span', detail: 'claude_code.future_thing' },
    ])
    expect(result.unrecognizedClasses).toEqual([
      'claude_code.future_thing',
      'http.client',
    ])
  })

  it('fails closed on unsupported versions', () => {
    const result = mapClaudeScope(
      { ...context, harnessVersion: '2.2.0' },
      scope([span()])
    )
    expect(result.events).toEqual([])
    expect(result.warnings[0]?.code).toBe('unsupported-harness-version')
    expect(result.malformed).toBe(1)
  })
})
