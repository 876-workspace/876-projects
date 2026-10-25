import { describe, expect, it } from 'vitest'
import { isSupportedCodexVersion, mapCodexScope } from './codex-otlp.js'
import type { OtlpScopeRecords, OtlpSpan } from './otlp-records.js'
import type { OtlpMapperContext } from './otlp-shared.js'

const context: OtlpMapperContext = {
  organizationId: 'org_1',
  credentialId: 'rtcred_1',
  externalSessionId: 'thread_1',
  projectId: 'prj_1',
  harnessKey: 'codex-cli',
  harnessVersion: '0.162.1',
}

function span(overrides: Partial<OtlpSpan> = {}): OtlpSpan {
  return {
    traceId: 'trace1',
    spanId: 'span1',
    parentSpanId: null,
    name: 'codex.tool.call',
    startTimeUnixNano: 1_000_000_000_000n,
    endTimeUnixNano: 1_002_000_000_000n,
    attributes: {},
    status: { code: 1, message: null },
    ...overrides,
  }
}

function scope(spans: OtlpSpan[]): OtlpScopeRecords {
  return {
    scopeName: 'codex',
    scopeVersion: '0.162.1',
    resource: {
      attributes: {
        'service.name': 'codex-cli',
        'service.version': '0.162.1',
        'thread.id': 'thread_1',
      },
    },
    spans,
    logs: [],
  }
}

describe('isSupportedCodexVersion', () => {
  it('maps 0.162.x and fails closed otherwise', () => {
    expect(isSupportedCodexVersion('0.162.1')).toBe(true)
    expect(isSupportedCodexVersion('0.163.0')).toBe(false)
    expect(isSupportedCodexVersion(null)).toBe(false)
  })
})

describe('mapCodexScope', () => {
  it('expands tool calls with turn correlation', () => {
    const result = mapCodexScope(
      context,
      scope([
        span({
          attributes: { 'tool.name': 'shell', 'turn.id': 'turn_3' },
        }),
      ])
    )
    expect(result.events.map((event) => event.kind)).toEqual([
      'tool.started',
      'tool.completed',
    ])
    expect(result.events[0]?.turnId).toBe('turn_3')
    expect(result.events[0]?.safeAttributes).toEqual({ toolName: 'shell' })
  })

  it('keeps quota visible on model errors without storing messages', () => {
    const result = mapCodexScope(
      context,
      scope([
        span({
          name: 'codex.api_request',
          attributes: { 'gen_ai.request.model': 'gpt-6.1-sol' },
          status: { code: 2, message: 'quota exceeded for today' },
        }),
      ])
    )
    expect(result.events.map((event) => event.kind)).toEqual([
      'model.started',
      'model.failed',
      'quota.exhausted',
    ])
    expect(JSON.stringify(result.events)).not.toContain('quota exceeded')
  })

  it('brackets headless sessions through exec spans', () => {
    const result = mapCodexScope(
      context,
      scope([span({ name: 'codex.exec', spanId: 'exec9' })])
    )
    expect(result.events.map((event) => event.kind)).toEqual([
      'session.started',
      'session.ended',
    ])
  })

  it('maps approval requests with decisions', () => {
    const result = mapCodexScope(
      context,
      scope([
        span({
          name: 'codex.approval.requested',
          attributes: { decision: 'accept' },
        }),
      ])
    )
    expect(result.events.map((event) => event.kind)).toEqual([
      'approval.requested',
      'approval.decided',
    ])
  })

  it('warns on unmapped codex spans without fabricating events', () => {
    const result = mapCodexScope(
      context,
      scope([span({ name: 'codex.exec_server.restart' })])
    )
    expect(result.events).toEqual([])
    expect(result.warnings).toEqual([
      { code: 'unmapped-codex-span', detail: 'codex.exec_server.restart' },
    ])
  })

  it('fails closed on unsupported versions', () => {
    const result = mapCodexScope(
      { ...context, harnessVersion: '0.163.0' },
      scope([span()])
    )
    expect(result.events).toEqual([])
    expect(result.warnings[0]?.code).toBe('unsupported-harness-version')
  })
})
