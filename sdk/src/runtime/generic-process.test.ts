import { describe, expect, it } from 'vitest'
import { runtimeEventIngestSchema } from './envelope.js'
import {
  GENERIC_CLASS_HEARTBEAT,
  GENERIC_CLASS_SESSION,
  mapProcessObservations,
  type GenericMapperContext,
} from './generic-process.js'

function context(): GenericMapperContext {
  return {
    organizationId: 'org_1',
    credentialId: 'rtcred_1',
    externalSessionId: 'native_1',
    projectId: 'prj_1',
    harnessKey: 'gemini',
    harnessVersion: null,
  }
}

describe('mapProcessObservations', () => {
  it('maps a process lifecycle into session brackets', () => {
    const result = mapProcessObservations(context(), [
      { phase: 'started', pid: 4242, at: 1000, externalSessionId: 'native_1' },
      { phase: 'heartbeat', pid: 4242, at: 1060, externalSessionId: 'native_1' },
      {
        phase: 'exited',
        pid: 4242,
        at: 1120,
        externalSessionId: 'native_1',
        exitCode: 0,
      },
    ])
    expect(result.malformed).toBe(0)
    expect(result.events.map((event) => event.kind)).toEqual([
      'session.started',
      'observer.heartbeat',
      'session.ended',
    ])
    expect(result.events[2]?.safeAttributes).toMatchObject({
      pid: 4242,
      exitCode: 0,
    })
    expect(result.events[0]?.harnessKey).toBe('gemini')
    expect(result.recognizedClasses).toContain(GENERIC_CLASS_SESSION)
    expect(result.recognizedClasses).toContain(GENERIC_CLASS_HEARTBEAT)
  })

  it('records signals without inventing a semantic outcome', () => {
    const result = mapProcessObservations(context(), [
      {
        phase: 'exited',
        pid: 99,
        at: 2000,
        externalSessionId: 'native_1',
        exitCode: null,
        signal: 'SIGKILL',
      },
    ])
    expect(result.events.map((event) => event.kind)).toEqual([
      'session.ended',
    ])
    expect(result.events[0]?.safeAttributes).toMatchObject({
      signal: 'SIGKILL',
    })
  })

  it('rejects foreign-session observations as malformed', () => {
    const result = mapProcessObservations(context(), [
      { phase: 'started', pid: 1, at: 1000, externalSessionId: 'native_2' },
      null,
      { phase: 'started', pid: -5, at: 1000, externalSessionId: 'native_1' },
      { phase: 'napped', pid: 1, at: 1000, externalSessionId: 'native_1' },
    ])
    expect(result.events).toEqual([])
    expect(result.malformed).toBe(4)
  })

  it('emits envelopes that satisfy the ingest contract', () => {
    const result = mapProcessObservations(context(), [
      { phase: 'started', pid: 7, at: 3000, externalSessionId: 'native_1' },
    ])
    for (const event of result.events) {
      expect(() => runtimeEventIngestSchema.parse(event)).not.toThrow()
      expect(event.source).toBe('process')
    }
  })
})
