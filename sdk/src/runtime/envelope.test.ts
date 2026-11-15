import { describe, expect, it } from 'vitest'
import {
  isApprovalKind,
  isModelKind,
  isObserverKind,
  isSessionBoundaryKind,
  isToolKind,
  isTurnBoundaryKind,
  isWorkEvidenceKind,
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
  it('accepts an unbound envelope with nullable execution identity', () => {
    expect(runtimeEventEnvelopeSchema.parse(envelope).executionId).toBeNull()
  })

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
  it('accepts the client shape without server-stamped fields', () => {
    const parsed = runtimeEventIngestSchema.parse({
      sourceEventId: 'src_1',
      credentialId: 'rtcred_1',
      occurredAt: 1000,
      organizationId: 'org_1',
      externalSessionId: 'native_1',
      harnessKey: 'claude-code',
      source: 'otlp',
      kind: 'turn.started',
    })
    expect(parsed.safeAttributes).toEqual({})
    expect(
      runtimeEventIngestSchema.parse({
        sourceEventId: 'src_t3',
        credentialId: 'rtcred_1',
        occurredAt: 1000,
        organizationId: 'org_1',
        externalSessionId: 'thread_1',
        harnessKey: 'codex-cli',
        source: 't3',
        kind: 'tool.started',
      }).source
    ).toBe('t3')
  })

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

describe('kind guards', () => {
  it('classifies boundary, work, and observer classes', () => {
    expect(isSessionBoundaryKind('session.ended')).toBe(true)
    expect(isTurnBoundaryKind('turn.failed')).toBe(true)
    expect(isApprovalKind('approval.requested')).toBe(true)
    expect(isModelKind('model.completed')).toBe(true)
    expect(isToolKind('tool.failed')).toBe(true)
    expect(isObserverKind('observer.heartbeat')).toBe(true)
    expect(isWorkEvidenceKind('tool.completed')).toBe(true)
    expect(isWorkEvidenceKind('subagent.started')).toBe(true)
    expect(isWorkEvidenceKind('observer.heartbeat')).toBe(false)
    expect(isWorkEvidenceKind('session.idle')).toBe(false)
  })
})
