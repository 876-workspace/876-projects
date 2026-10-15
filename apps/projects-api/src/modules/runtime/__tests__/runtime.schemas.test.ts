import { describe, expect, it } from 'vitest'
import {
  claimBindingBodySchema,
  ingestEventsBodySchema,
  mintObserverCredentialBodySchema,
  observerHeartbeatBodySchema,
  registerObserverBodySchema,
} from '../runtime.schemas.js'

describe('runtime schemas', () => {
  it('accepts observer registration with capabilities', () => {
    expect(
      registerObserverBodySchema.parse({
        projectId: 'prj_1',
        externalSessionId: 'native_1',
        harnessKey: 'claude-code',
        capabilities: [{ kind: 'tool.*', expected: true, source: 'otlp' }],
      }).harnessKey
    ).toBe('claude-code')
  })

  it('rejects unknown registration keys', () => {
    expect(() =>
      registerObserverBodySchema.parse({
        externalSessionId: 'native_1',
        harnessKey: 'claude-code',
        organizationId: 'org_forged',
      })
    ).toThrow()
  })

  it('bounds credential TTL and heartbeat counters', () => {
    expect(
      mintObserverCredentialBodySchema.parse({ ttlSeconds: 60 }).ttlSeconds
    ).toBe(60)
    expect(() =>
      mintObserverCredentialBodySchema.parse({ ttlSeconds: 30 })
    ).toThrow()
    expect(() =>
      observerHeartbeatBodySchema.parse({ recognizedEventsTotal: -1 })
    ).toThrow()
  })

  it('accepts a claim and a bounded ingest batch', () => {
    expect(
      claimBindingBodySchema.parse({ executionId: 'agex_1' }).executionId
    ).toBe('agex_1')
    const event = {
      sourceEventId: 'src_1',
      credentialId: 'rtcred_1',
      occurredAt: 1000,
      organizationId: 'org_1',
      externalSessionId: 'native_1',
      harnessKey: 'claude-code',
      source: 'otlp',
      kind: 'turn.started',
    }
    expect(
      ingestEventsBodySchema.parse({ events: [event] }).events
    ).toHaveLength(1)
    expect(() => ingestEventsBodySchema.parse({ events: [] })).toThrow()
  })
})
