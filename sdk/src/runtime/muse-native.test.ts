import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { runtimeEventIngestSchema } from './envelope.js'
import {
  computeObserverHealth,
  DEFAULT_OBSERVER_HEALTH_POLICY,
} from './capabilities.js'
import {
  isSupportedMuseVersion,
  mapMuseRecords,
  MUSE_CLASS_INTERNAL,
  MUSE_CLASS_MODEL,
  MUSE_CLASS_QUOTA,
  MUSE_CLASS_SESSION,
  MUSE_CLASS_SUBAGENT,
  MUSE_CLASS_TOOL,
  MUSE_NATIVE_CAPABILITIES,
  type MuseMapperContext,
} from './muse-native.js'

const fixtures = join(
  dirname(fileURLToPath(import.meta.url)),
  '__fixtures__',
  'muse'
)

function load(name: string): unknown[] {
  return JSON.parse(readFileSync(join(fixtures, name), 'utf8')) as unknown[]
}

function contextFor(records: unknown[]): MuseMapperContext {
  const first = (records[0] ?? {}) as {
    stream?: { id?: unknown }
  }
  const streamId =
    typeof first.stream?.id === 'string' ? first.stream.id : 'native_1'
  return {
    organizationId: 'org_1',
    credentialId: 'rtcred_1',
    externalSessionId: streamId,
    projectId: 'prj_1',
    harnessVersion: '1.4.8',
  }
}

describe('isSupportedMuseVersion', () => {
  it('maps 1.4.x fixture builds and fails closed otherwise', () => {
    expect(isSupportedMuseVersion('1.4.8')).toBe(true)
    expect(isSupportedMuseVersion('1.4.0')).toBe(true)
    expect(isSupportedMuseVersion('1.5.0')).toBe(false)
    expect(isSupportedMuseVersion('2.0.0')).toBe(false)
    expect(isSupportedMuseVersion(null)).toBe(false)
    expect(isSupportedMuseVersion('next')).toBe(false)
  })
})

describe('mapMuseRecords session lifecycle', () => {
  it('maps a real open + clean end into session brackets', () => {
    const records = load('session-lifecycle.json')
    const result = mapMuseRecords(contextFor(records), records)
    expect(result.malformed).toBe(0)
    expect(result.unrecognizedClasses).toEqual([])
    expect(result.events.map((event) => event.kind)).toEqual([
      'session.started',
      'session.ended',
    ])
    expect(result.events[0]?.safeAttributes).toMatchObject({
      resumed: false,
    })
    expect(result.events[1]?.safeAttributes).toMatchObject({
      exitReason: 'clean',
    })
    expect(
      typeof result.events[1]?.safeAttributes.uptimeMs
    ).toBe('number')
    expect(result.recognizedClasses).toEqual([
      MUSE_CLASS_SESSION,
      MUSE_CLASS_SESSION,
    ])
  })

  it('marks resumed sessions without reusing the old binding', () => {
    const records = load('session-resumed.json')
    const result = mapMuseRecords(contextFor(records), records)
    expect(result.events.map((event) => event.kind)).toEqual([
      'session.started',
    ])
    expect(result.events[0]?.safeAttributes).toMatchObject({
      resumed: true,
    })
  })
})

describe('mapMuseRecords turns and models', () => {
  it('maps a real turn bracket with model timing and token usage', () => {
    const records = load('turn-bracket.json')
    const result = mapMuseRecords(contextFor(records), records)
    expect(result.malformed).toBe(0)
    const kinds = result.events.map((event) => event.kind)
    expect(kinds).toContain('turn.started')
    expect(kinds).toContain('model.started')
    expect(kinds).toContain('model.completed')
    expect(kinds).toContain('turn.completed')
    const completed = result.events.find(
      (event) => event.kind === 'model.completed'
    )
    expect(completed?.safeAttributes).toMatchObject({
      model: 'muse-spark-1.3-contributor',
    })
    expect(
      typeof completed?.safeAttributes.inputTokens
    ).toBe('number')
    expect(
      typeof completed?.safeAttributes.outputTokens
    ).toBe('number')
    const turnIds = new Set(
      result.events.map((event) => event.turnId)
    )
    expect(turnIds.size).toBe(1)
  })

  it('never carries prompt text or content markers into envelopes', () => {
    const records = load('turn-bracket.json')
    const result = mapMuseRecords(contextFor(records), records)
    const serialized = JSON.stringify(result.events)
    expect(serialized).not.toContain('redacted')
    expect(serialized).not.toContain('prompt')
  })

  it('fails closed on an unknown terminal value', () => {
    const records = load('turn-bracket.json')
    const terminal = (records as Record<string, unknown>[]).find(
      (record) =>
        ((record.payload as Record<string, unknown>).event as Record<string, unknown>)
          ?.kind === 'terminal'
    )
    const event = (terminal?.payload as Record<string, unknown>)
      .event as Record<string, unknown>
    event.terminal = 'stalled-forever'
    const result = mapMuseRecords(contextFor(records), records)
    expect(
      result.events.some((item) => item.kind === 'turn.completed')
    ).toBe(false)
    expect(result.unrecognizedClasses).toContain('muse.turn:stalled-forever')
    expect(
      result.warnings.some(
        (warning) => warning.code === 'unmapped-muse-terminal'
      )
    ).toBe(true)
  })
})

describe('mapMuseRecords tools', () => {
  it('maps a real tool lifecycle once; batch records stay silent', () => {
    const records = load('tool-success.json')
    const result = mapMuseRecords(contextFor(records), records)
    expect(result.malformed).toBe(0)
    expect(result.events.map((event) => event.kind)).toEqual([
      'tool.started',
      'tool.completed',
    ])
    expect(result.events[0]?.safeAttributes).toEqual({
      toolName: 'read_file',
    })
    expect(result.events[0]?.turnId).toBe(result.events[1]?.turnId)
    expect(result.events[0]?.nativeItemId).toBe(
      result.events[1]?.nativeItemId
    )
    expect(
      result.recognizedClasses.filter(
        (klass) => klass === MUSE_CLASS_TOOL
      ).length
    ).toBe(3)
    expect(
      result.recognizedClasses.filter(
        (klass) => klass === MUSE_CLASS_INTERNAL
      ).length
    ).toBe(2)
  })

  it('maps tool failure without storing the reason text', () => {
    const records = load('tool-failure.json')
    const result = mapMuseRecords(contextFor(records), records)
    expect(result.events.map((event) => event.kind)).toEqual([
      'tool.started',
      'tool.failed',
    ])
    expect(JSON.stringify(result.events)).not.toContain('redacted')
    expect(
      result.events.some((event) => event.kind === 'quota.exhausted')
    ).toBe(false)
  })

  it('emits quota.exhausted from failure text without storing it', () => {
    const records = load('tool-failure.json') as Record<string, unknown>[]
    const failed = records.find(
      (record) =>
        ((record.payload as Record<string, unknown>).event as Record<string, unknown>)
          ?.kind === 'failed'
    )
    const event = (failed?.payload as Record<string, unknown>)
      .event as Record<string, unknown>
    event.reason = 'Error 429: Too Many Requests, quota exceeded for model'
    const result = mapMuseRecords(contextFor(records), records)
    expect(result.events.map((item) => item.kind)).toEqual([
      'tool.started',
      'tool.failed',
      'quota.exhausted',
    ])
    const quota = result.events.find(
      (item) => item.kind === 'quota.exhausted'
    )
    expect(quota?.safeAttributes).toEqual({ failedClass: MUSE_CLASS_TOOL })
    expect(JSON.stringify(result.events)).not.toContain('429')
    expect(result.recognizedClasses).toContain(MUSE_CLASS_QUOTA)
  })

  it('counts cancelled tools without inventing an outcome', () => {
    const records = load('tool-success.json') as Record<string, unknown>[]
    const completed = records.find(
      (record) =>
        ((record.payload as Record<string, unknown>).event as Record<string, unknown>)
          ?.kind === 'completed'
    )
    const event = (completed?.payload as Record<string, unknown>)
      .event as Record<string, unknown>
    event.kind = 'cancelled'
    const result = mapMuseRecords(contextFor(records), records)
    expect(result.events.map((item) => item.kind)).toEqual(['tool.started'])
    expect(result.recognizedClasses).toContain(MUSE_CLASS_TOOL)
  })

  it('joins task kinds across batches through the returned map', () => {
    const records = load('tool-success.json')
    const first = mapMuseRecords(contextFor(records), records.slice(0, 1))
    expect(first.events).toEqual([])
    expect(Object.keys(first.taskKinds).length).toBe(1)
    const rest = mapMuseRecords(
      contextFor(records),
      records.slice(1),
      first.taskKinds
    )
    expect(rest.events.map((event) => event.kind)).toEqual([
      'tool.started',
      'tool.completed',
    ])
  })

  it('maps a failed model task to model.failed', () => {
    const records = load('tool-failure.json') as Record<string, unknown>[]
    const proposed = records.find(
      (record) =>
        ((record.payload as Record<string, unknown>).event as Record<string, unknown>)
          ?.kind === 'proposed'
    )
    const event = (proposed?.payload as Record<string, unknown>)
      .event as Record<string, unknown>
    event.task_kind = 'model.meta.response'
    const result = mapMuseRecords(contextFor(records), records)
    expect(result.events.map((item) => item.kind)).toEqual(['model.failed'])
    expect(result.recognizedClasses).toContain(MUSE_CLASS_MODEL)
  })
})

describe('mapMuseRecords subagents', () => {
  it('maps spawn + result without summaries or objectives', () => {
    const records = load('subagent-lifecycle.json')
    const result = mapMuseRecords(contextFor(records), records)
    expect(result.malformed).toBe(0)
    expect(result.events.map((event) => event.kind)).toEqual([
      'subagent.started',
      'subagent.completed',
    ])
    expect(result.events[0]?.safeAttributes).toMatchObject({
      role: 'projects-tracker',
      depth: 1,
    })
    expect(result.events[1]?.safeAttributes).toMatchObject({
      reportOutcome: 'reported',
    })
    expect(JSON.stringify(result.events)).not.toContain('redacted')
    expect(result.recognizedClasses).toContain(MUSE_CLASS_SUBAGENT)
  })
})

describe('mapMuseRecords guards', () => {
  it('ignores harness noise without events or warnings', () => {
    const records = load('harness-noise.json')
    const result = mapMuseRecords(contextFor(records), records)
    expect(result.events).toEqual([])
    expect(result.malformed).toBe(0)
    expect(result.unrecognizedClasses).toEqual([])
    expect(result.warnings).toEqual([])
    expect(
      result.recognizedClasses.every(
        (klass) => klass === MUSE_CLASS_INTERNAL
      )
    ).toBe(true)
  })

  it('fails a whole batch closed on an unsupported build', () => {
    const records = load('tool-success.json')
    const context = { ...contextFor(records), harnessVersion: '1.5.0' }
    const result = mapMuseRecords(context, records)
    expect(result.events).toEqual([])
    expect(result.malformed).toBe(records.length)
    expect(
      result.warnings.some(
        (warning) => warning.code === 'unsupported-harness-version'
      )
    ).toBe(true)
  })

  it('rejects records from a foreign session as malformed', () => {
    const records = load('tool-success.json')
    const context = { ...contextFor(records), externalSessionId: 'other' }
    const result = mapMuseRecords(context, records)
    expect(result.events).toEqual([])
    expect(result.malformed).toBe(records.length)
  })

  it('counts corrupt records as malformed, never ingested', () => {
    const records = load('tool-success.json')
    const context = contextFor(records)
    const result = mapMuseRecords(context, [
      null,
      'nope',
      { payload_type: 'runtime.session' },
      ...records,
    ])
    expect(result.malformed).toBe(3)
    expect(result.events.map((event) => event.kind)).toEqual([
      'tool.started',
      'tool.completed',
    ])
  })

  it('drives blind detection when nothing is recognized', () => {
    const now = 2_000_000
    expect(
      computeObserverHealth(
        {
          now,
          stats: {
            recognizedEventsTotal: 0,
            recognizedByClass: {},
            malformedEventsTotal: 0,
            lastHeartbeatAt: now,
            lastRecognizedEventAt: null,
          },
          capabilities: MUSE_NATIVE_CAPABILITIES,
          corroboration: {
            hasMcpActivity: true,
            hasProcessActivity: false,
            hasOpenTurn: false,
          },
          startedAt: now - 600,
          stoppedAt: null,
        },
        { ...DEFAULT_OBSERVER_HEALTH_POLICY, tBlind: 60 }
      )
    ).toBe('blind')
  })

  it('emits envelopes that satisfy the ingest contract', () => {
    for (const name of [
      'session-lifecycle.json',
      'turn-bracket.json',
      'tool-success.json',
      'tool-failure.json',
      'subagent-lifecycle.json',
    ]) {
      const records = load(name)
      const result = mapMuseRecords(contextFor(records), records)
      for (const event of result.events) {
        expect(() =>
          runtimeEventIngestSchema.parse(event)
        ).not.toThrow()
        expect(event.source).toBe('native-log')
        expect(event.harnessKey).toBe('muse-code')
      }
    }
  })
})
