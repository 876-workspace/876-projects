import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { runtimeEventIngestSchema } from './envelope.js'
import {
  CLINE_CLASS_MESSAGE,
  CLINE_CLASS_SESSION,
  CLINE_CLASS_TOOL,
  isSupportedClineVersion,
  mapClineSnapshot,
  type ClineMapperContext,
} from './cline-native.js'

const corpus = JSON.parse(
  readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      '__fixtures__',
      'cline',
      'native-store.json'
    ),
    'utf8'
  )
) as {
  session: Record<string, unknown> & { session_id: string }
  messagesEnvelope: Record<string, unknown>
  failedSession: Record<string, unknown>
  provenance: string
}

function context(): ClineMapperContext {
  return {
    organizationId: 'org_1',
    credentialId: 'rtcred_1',
    externalSessionId: corpus.session.session_id,
    projectId: 'prj_1',
    harnessVersion: '3.0.68',
  }
}

describe('isSupportedClineVersion', () => {
  it('maps 3.0.x and fails closed otherwise', () => {
    expect(isSupportedClineVersion('3.0.68')).toBe(true)
    expect(isSupportedClineVersion('3.1.0')).toBe(false)
    expect(isSupportedClineVersion('2.9.9')).toBe(false)
    expect(isSupportedClineVersion(null)).toBe(false)
    expect(isSupportedClineVersion('next')).toBe(false)
  })
})

describe('mapClineSnapshot', () => {
  it('maps a real session file into brackets with usage metadata', () => {
    const result = mapClineSnapshot(context(), {
      session: corpus.session,
    })
    expect(result.malformed).toBe(0)
    expect(result.events.map((event) => event.kind)).toEqual([
      'session.started',
      'session.ended',
    ])
    expect(result.events[0]?.safeAttributes.model).toContain('mimo')
    expect(result.events[1]?.safeAttributes).toMatchObject({
      status: 'completed',
    })
    expect(typeof result.events[1]?.safeAttributes.inputTokens).toBe(
      'number'
    )
    expect(result.recognizedClasses).toContain(CLINE_CLASS_SESSION)
  })

  it('maps a failed session end without inventing a Run outcome', () => {
    const failed = corpus.failedSession
    const result = mapClineSnapshot(
      {
        ...context(),
        externalSessionId: failed.session_id as string,
      },
      { session: failed }
    )
    expect(result.events.map((event) => event.kind)).toEqual([
      'session.started',
      'session.ended',
    ])
    expect(result.events[1]?.safeAttributes).toMatchObject({
      status: 'failed',
      exitCode: 1,
    })
  })

  it('pairs real tool_use/tool_result blocks into brackets', () => {
    const result = mapClineSnapshot(context(), {
      messages: corpus.messagesEnvelope,
    })
    expect(result.malformed).toBe(0)
    const kinds = result.events.map((event) => event.kind)
    expect(kinds).toContain('tool.started')
    expect(kinds).toContain('tool.completed')
    const started = result.events.filter(
      (event) => event.kind === 'tool.started'
    )
    const completed = result.events.filter(
      (event) => event.kind === 'tool.completed'
    )
    // The 14-message window cuts one pair; every completion must
    // still match a start observed in the same window.
    expect(started.length).toBeGreaterThan(0)
    const startedIds = new Set(started.map((event) => event.nativeItemId))
    for (const event of completed) {
      expect(startedIds.has(event.nativeItemId)).toBe(true)
    }
    for (const event of [...started, ...completed]) {
      expect(typeof event.safeAttributes.toolName).toBe('string')
      expect(event.turnId).toBeNull()
    }
    expect(JSON.stringify(result.events)).not.toContain('redacted')
    expect(result.recognizedClasses).toContain(CLINE_CLASS_TOOL)
    expect(result.recognizedClasses).toContain(CLINE_CLASS_MESSAGE)
  })

  it('maps error tool results to tool.failed from the flag only', () => {
    const envelope = JSON.parse(
      JSON.stringify(corpus.messagesEnvelope)
    ) as {
      messages: {
        content: ({ type: string; is_error?: boolean } | string)[]
      }[]
    }
    const target = envelope.messages
      .flatMap((message) =>
        Array.isArray(message.content) ? message.content : []
      )
      .find(
        (block): block is { type: string; is_error?: boolean } =>
          typeof block !== 'string' && block.type === 'tool_result'
      )
    expect(target).toBeDefined()
    target!.is_error = true
    const result = mapClineSnapshot(context(), { messages: envelope })
    expect(
      result.events.some((event) => event.kind === 'tool.failed')
    ).toBe(true)
  })

  it('rejects foreign-session files as malformed', () => {
    const result = mapClineSnapshot(
      { ...context(), externalSessionId: 'other' },
      { session: corpus.session, messages: corpus.messagesEnvelope }
    )
    expect(
      result.events.some((event) => event.kind === 'session.started')
    ).toBe(false)
    expect(result.malformed).toBeGreaterThan(0)
  })

  it('fails closed on an unsupported CLI', () => {
    const result = mapClineSnapshot(
      { ...context(), harnessVersion: '2.0.0' },
      { session: corpus.session }
    )
    expect(result.events).toEqual([])
    expect(
      result.warnings.some(
        (warning) => warning.code === 'unsupported-harness-version'
      )
    ).toBe(true)
  })

  it('emits envelopes that satisfy the ingest contract', () => {
    const result = mapClineSnapshot(context(), {
      session: corpus.session,
      messages: corpus.messagesEnvelope,
    })
    expect(result.events.length).toBeGreaterThan(0)
    for (const event of result.events) {
      expect(() => runtimeEventIngestSchema.parse(event)).not.toThrow()
      expect(event.source).toBe('native-log')
      expect(event.harnessKey).toBe('cline')
    }
  })
})
