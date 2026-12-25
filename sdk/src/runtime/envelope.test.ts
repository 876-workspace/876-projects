import { describe, expect, it } from 'vitest'
import {
  runtimeEventEnvelopeSchema,
  runtimeEventIngestSchema,
} from './envelope.js'

const envelope = {
  id: 'rtev_1',
  occurredAt: 1000,
  receivedAt: 1001,
  organizationId: 'org_1',
  projectId: 'prj_1',
  executionId: null,
  harnessSessionId: null,
  externalSessionId: 'native_1',
  bindingGeneration: 0,
  observerInstanceId: 'rtobs_1',
  harnessKey: 'claude-code',
  harnessVersion: null,
  source: 'otlp',
  kind: 'tool.completed',
  sourceEventName: 'tool.result',
  turnId: null,
  parentEventId: null,
  nativeItemId: null,
  safeAttributes: { toolName: 'bash', exitCode: 0 },
  integrity: {
    credentialId: 'rtcred_1',
    sessionBindingId: 'rtbind_1',
    transportAuthVersion: 1,
  },
} as const

describe('runtimeEventEnvelopeSchema', () => {
  it('rejects unknown event kinds', () => {
    expect(() =>
      runtimeEventEnvelopeSchema.parse({ ...envelope, kind: 'agent.vibes' })
    ).toThrow()
  })

  it('rejects unknown keys', () => {
    expect(() =>
      runtimeEventEnvelopeSchema.parse({ ...envelope, prompt: 'hi' })
    ).toThrow()
  })

  it('rejects negative binding generations', () => {
    expect(() =>
      runtimeEventEnvelopeSchema.parse({
        ...envelope,
        bindingGeneration: -1,
      })
    ).toThrow()
  })
})

describe('runtimeEventIngestSchema', () => {
  it('rejects server-stamped fields on ingest', () => {
    expect(() =>
      runtimeEventIngestSchema.parse({
        sourceEventId: 'src_1',
        credentialId: 'rtcred_1',
        occurredAt: 1000,
        organizationId: 'org_1',
        externalSessionId: 'native_1',
        harnessKey: 'claude-code',
        source: 'otlp',
        kind: 'turn.started',
        id: 'rtev_forged',
      })
    ).toThrow()
  })
})
