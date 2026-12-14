import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { runtimeEventIngestSchema } from './envelope.js'
import {
  isSupportedOpencodeVersion,
  mapOpencodeSnapshot,
  OPENCODE_CLASS_BUS,
  OPENCODE_CLASS_MESSAGE,
  OPENCODE_CLASS_MODEL,
  OPENCODE_CLASS_SESSION,
  OPENCODE_CLASS_TOOL,
  OPENCODE_CLASS_TURN,
  type OpencodeMapperContext,
  type OpencodeStoreSnapshot,
} from './opencode-native.js'

const corpus = JSON.parse(
  readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      '__fixtures__',
      'opencode',
      'native-store.json'
    ),
    'utf8'
  )
) as {
  session: { id: string }
  toolParts: NonNullable<OpencodeStoreSnapshot['parts']>
  stepParts: NonNullable<OpencodeStoreSnapshot['parts']>
  messages: OpencodeStoreSnapshot['messages']
  events: OpencodeStoreSnapshot['events']
  provenance: string
}

function context(): OpencodeMapperContext {
  return {
    organizationId: 'org_1',
    credentialId: 'rtcred_1',
    externalSessionId: corpus.session.id,
    projectId: 'prj_1',
    harnessVersion: '2.0.27',
  }
}

describe('isSupportedOpencodeVersion', () => {
  it('maps 2.0.x and 2.1.x, and fails closed otherwise', () => {
    expect(isSupportedOpencodeVersion('2.0.27')).toBe(true)
    expect(isSupportedOpencodeVersion('2.1.0')).toBe(true)
    expect(isSupportedOpencodeVersion('2.1.4')).toBe(true)
    expect(isSupportedOpencodeVersion('2.2.0')).toBe(false)
    expect(isSupportedOpencodeVersion('2.1garbage')).toBe(false)
    expect(isSupportedOpencodeVersion('1.18.35')).toBe(false)
    expect(isSupportedOpencodeVersion(null)).toBe(false)
    expect(isSupportedOpencodeVersion('next')).toBe(false)
  })
})

describe('mapOpencodeSnapshot', () => {
  it('maps a real session row with model attribution', () => {
    const result = mapOpencodeSnapshot(context(), {
      session: corpus.session,
    })
    expect(result.malformed).toBe(0)
    expect(result.events.map((event) => event.kind)).toEqual([
      'session.started',
    ])
    expect(result.events[0]?.safeAttributes).toMatchObject({
      agent: 'build',
    })
    expect(result.events[0]?.safeAttributes.model).toContain('muse-spark')
    expect(result.recognizedClasses).toContain(OPENCODE_CLASS_SESSION)
  })

  it('emits a session model on 2.1.4 using the native row mapping', () => {
    const result = mapOpencodeSnapshot(
      { ...context(), harnessVersion: '2.1.4' },
      { session: { ...corpus.session, model: '{"id":"muse-spark","providerID":"opencode"}' } }
    )
    expect(result.warnings).toEqual([])
    expect(result.events).toEqual([
      expect.objectContaining({
        harnessVersion: '2.1.4',
        kind: 'session.started',
        safeAttributes: expect.objectContaining({
          model: 'muse-spark',
          provider: 'opencode',
        }),
      }),
    ])
  })

  it('expands real tool parts into brackets without content', () => {
    const result = mapOpencodeSnapshot(context(), {
      parts: corpus.toolParts.slice(0, 3),
    })
    expect(result.malformed).toBe(0)
    expect(result.events.map((event) => event.kind)).toEqual([
      'tool.started',
      'tool.completed',
      'tool.started',
      'tool.completed',
      'tool.started',
      'tool.completed',
    ])
    for (const event of result.events) {
      expect(typeof event.safeAttributes.toolName).toBe('string')
      expect(event.turnId).toBeTruthy()
    }
    expect(JSON.stringify(result.events)).not.toContain('redacted')
    expect(result.recognizedClasses).toContain(OPENCODE_CLASS_TOOL)
  })

  it('maps error tool parts to tool.failed', () => {
    const errored = corpus.toolParts.filter(
      (part) =>
        (part as unknown as { data: { state: { status: string } } }).data
          .state.status === 'error'
    )
    expect(errored.length).toBeGreaterThan(0)
    const errorSession =
      (errored[0] as unknown as { session_id: string }).session_id ?? ''
    const result = mapOpencodeSnapshot(
      { ...context(), externalSessionId: errorSession },
      { parts: errored }
    )
    expect(result.events.map((event) => event.kind)).toEqual([
      'tool.started',
      'tool.failed',
    ])
  })

  it('pairs step parts into turn brackets with model usage', () => {
    const result = mapOpencodeSnapshot(context(), {
      parts: corpus.stepParts,
    })
    expect(result.malformed).toBe(0)
    const kinds = result.events.map((event) => event.kind)
    expect(kinds).toContain('turn.started')
    expect(kinds).toContain('turn.completed')
    expect(kinds).toContain('model.completed')
    const model = result.events.find(
      (event) => event.kind === 'model.completed'
    )
    expect(typeof model?.safeAttributes.inputTokens).toBe('number')
    expect(typeof model?.safeAttributes.outputTokens).toBe('number')
    const started = result.events.find(
      (event) => event.kind === 'turn.started'
    )
    const completed = result.events.find(
      (event) => event.kind === 'turn.completed'
    )
    expect(started?.turnId).toBe(completed?.turnId)
    expect(result.recognizedClasses).toContain(OPENCODE_CLASS_TURN)
    expect(result.recognizedClasses).toContain(OPENCODE_CLASS_MODEL)
  })

  it('counts messages and bus rows without emitting duplicates', () => {
    const result = mapOpencodeSnapshot(context(), {
      messages: corpus.messages,
      events: corpus.events,
    })
    expect(result.events).toEqual([])
    expect(result.malformed).toBe(0)
    expect(result.unrecognizedClasses).toEqual([])
    expect(result.recognizedClasses).toContain(OPENCODE_CLASS_MESSAGE)
    expect(result.recognizedClasses).toContain(OPENCODE_CLASS_BUS)
  })

  it('rejects foreign-session rows as malformed', () => {
    const result = mapOpencodeSnapshot(
      { ...context(), externalSessionId: 'ses_other' },
      corpus
    )
    expect(result.events).toEqual([])
    expect(result.malformed).toBeGreaterThan(0)
  })

  it('fails closed on an unsupported build', () => {
    const result = mapOpencodeSnapshot(
      { ...context(), harnessVersion: '1.18.35' },
      corpus
    )
    expect(result.events).toEqual([])
    expect(
      result.warnings.some(
        (warning) => warning.code === 'unsupported-harness-version'
      )
    ).toBe(true)
  })

  it('emits envelopes that satisfy the ingest contract', () => {
    const result = mapOpencodeSnapshot(context(), {
      session: corpus.session,
      parts: [...corpus.toolParts.slice(0, 3), ...corpus.stepParts],
      messages: corpus.messages,
      events: corpus.events,
    })
    expect(result.events.length).toBeGreaterThan(0)
    for (const event of result.events) {
      expect(() => runtimeEventIngestSchema.parse(event)).not.toThrow()
      expect(event.source).toBe('native-log')
      expect(event.harnessKey).toBe('opencode')
    }
  })
})
