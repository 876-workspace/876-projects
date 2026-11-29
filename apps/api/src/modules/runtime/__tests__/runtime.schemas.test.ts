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

  it('rejects blank whitespace-only observer registration strings', () => {
    const blankSession = registerObserverBodySchema.safeParse({
      externalSessionId: '   ',
      harnessKey: 'claude-code',
    })
    expect(blankSession.success).toBe(false)
    if (!blankSession.success) {
      expect(blankSession.error.issues[0]?.path).toEqual(['externalSessionId'])
    }

    const blankHarness = registerObserverBodySchema.safeParse({
      externalSessionId: 'native_1',
      harnessKey: '  ',
    })
    expect(blankHarness.success).toBe(false)
    if (!blankHarness.success) {
      expect(blankHarness.error.issues[0]?.path).toEqual(['harnessKey'])
    }

    const blankAdapter = registerObserverBodySchema.safeParse({
      externalSessionId: 'native_1',
      harnessKey: 'claude-code',
      adapterInstanceId: ' ',
    })
    expect(blankAdapter.success).toBe(false)
    if (!blankAdapter.success) {
      expect(blankAdapter.error.issues[0]?.path).toEqual(['adapterInstanceId'])
    }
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

  it('accepts optional machineId and harnessVersion on observer registration and binding claim', () => {
    expect(
      registerObserverBodySchema.parse({
        externalSessionId: 'native_t3',
        harnessKey: 'codex-cli',
        harnessVersion: '0.12.0',
        machineId: 'mach_1',
      })
    ).toMatchObject({
      harnessVersion: '0.12.0',
      machineId: 'mach_1',
    })
    expect(
      claimBindingBodySchema.parse({
        executionId: 'agex_1',
        machineId: 'mach_1',
        harnessVersion: '0.12.0',
      })
    ).toMatchObject({
      executionId: 'agex_1',
      machineId: 'mach_1',
      harnessVersion: '0.12.0',
    })
  })
})
