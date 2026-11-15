import { describe, expect, it } from 'vitest'
import { isTier0Clean } from './content-policy.js'
import { runtimeEventIngestSchema } from './envelope.js'
import {
  DEFAULT_TAP_LEVEL,
  END_CLASSES,
  filterForLevel,
  TAP_LEVELS,
  toRuntimeIngest,
  type TapEvent,
  type TapIngestContext,
} from './tap.js'

function makeContext(
  overrides: Partial<TapIngestContext> = {}
): TapIngestContext {
  return {
    organizationId: 'org_1',
    credentialId: 'rtcred_1',
    projectId: 'prj_1',
    harnessKey: 'claude-code',
    harnessVersion: '2.1.296',
    ...overrides,
  }
}

function makeEvent(overrides: Partial<TapEvent> = {}): TapEvent {
  return {
    kind: 'tool.started',
    at: 1_700_000_000,
    nativeSessionId: 'sess_native_1',
    turnId: 't1',
    itemId: 'toolu_1',
    provenance: 'stream',
    sourceKey: '128:0',
    attrs: {
      toolName: 'Edit',
      commandCategory: 'editing',
      filePaths: ['src/index.ts'],
    },
    ...overrides,
  }
}

const GROUP_EVENTS: Record<string, TapEvent> = {
  session: makeEvent({
    kind: 'session.started',
    turnId: undefined,
    itemId: undefined,
    sourceKey: '0:0',
    attrs: { model: 'claude-sonnet-4-6' },
  }),
  turn: makeEvent({
    kind: 'turn.completed',
    itemId: undefined,
    sourceKey: '64:0',
    attrs: {
      stopReason: 'end_turn',
      durationMs: 1250,
      costUsd: 0.012,
    },
  }),
  tool: makeEvent({
    kind: 'tool.started',
    sourceKey: '128:0',
    attrs: {
      toolName: 'Edit',
      commandCategory: 'editing',
      filePaths: ['src/app.ts'],
    },
  }),
  model: makeEvent({
    kind: 'model.completed',
    itemId: undefined,
    sourceKey: '192:0',
    attrs: {
      model: 'claude-sonnet-4-6',
      tokensIn: 120,
      tokensOut: 45,
      tokensCached: 80,
    },
  }),
  subagent: makeEvent({
    kind: 'subagent.started',
    nativeAgentId: 'toolu_agent_1',
    itemId: 'toolu_agent_1',
    sourceKey: '256:0',
    attrs: {
      role: 'Explore',
      title: 'Inspect API routes',
    },
  }),
  quota: makeEvent({
    kind: 'quota.exhausted',
    itemId: undefined,
    sourceKey: '320:0',
    attrs: {
      resetsAt: 1_700_003_600,
    },
  }),
}

describe('tap constants', () => {
  it('exposes expected tap levels, default, and end classes', () => {
    expect(TAP_LEVELS).toEqual(['off', 'lifecycle', 'tool-metadata'])
    expect(DEFAULT_TAP_LEVEL).toBe('tool-metadata')
    expect(END_CLASSES).toEqual([
      'ok',
      'quota',
      'auth',
      'oom',
      'killed',
      'crash',
    ])
  })
})

describe('filterForLevel', () => {
  it.each(Object.entries(GROUP_EVENTS))(
    'returns null for %s event at level off',
    (_group, event) => {
      expect(filterForLevel(event, 'off')).toBeNull()
    }
  )

  it.each(['tool.started', 'tool.completed', 'tool.failed'] as const)(
    'returns null for %s at level lifecycle',
    (kind) => {
      const event = makeEvent({ kind })
      expect(filterForLevel(event, 'lifecycle')).toBeNull()
    }
  )

  it.each(['session', 'turn', 'model', 'subagent', 'quota'] as const)(
    'keeps %s event and drops tool metadata fields at level lifecycle',
    (group) => {
      const base = GROUP_EVENTS[group]
      const event: TapEvent = {
        ...base,
        attrs: {
          ...base.attrs,
          toolName: 'Bash',
          commandCategory: 'running',
          filePaths: ['src/index.ts'],
        },
      }

      const filtered = filterForLevel(event, 'lifecycle')
      expect(filtered).toEqual({
        ...base,
        attrs: base.attrs,
      })
      expect(filtered?.attrs.toolName).toBeUndefined()
      expect(filtered?.attrs.commandCategory).toBeUndefined()
      expect(filtered?.attrs.filePaths).toBeUndefined()
    }
  )

  it.each(Object.entries(GROUP_EVENTS))(
    'keeps %s event and all allowed metadata at level tool-metadata',
    (_group, event) => {
      const filtered = filterForLevel(event, 'tool-metadata')
      expect(filtered).toEqual(event)
      expect(filtered).not.toBe(event)
      expect(filtered?.attrs).not.toBe(event.attrs)
    }
  )

  it('redacts tokens in title across allowed levels', () => {
    const event = makeEvent({
      kind: 'subagent.started',
      attrs: {
        role: 'Explore',
        title: 'Check auth using ghp_1234567890abcdefghij1234',
      },
    })

    for (const level of ['lifecycle', 'tool-metadata'] as const) {
      const filtered = filterForLevel(event, level)
      expect(filtered?.attrs.title).toBe('Check auth using [redacted]')
    }
  })

  it('drops empty or whitespace-only title and caps long titles at 200 chars', () => {
    const emptyTitle = makeEvent({
      kind: 'subagent.started',
      attrs: { role: 'Explore', title: '   \n\t  ' },
    })
    expect(filterForLevel(emptyTitle, 'lifecycle')?.attrs).toEqual({
      role: 'Explore',
    })

    const longTitle = makeEvent({
      kind: 'subagent.started',
      attrs: { role: 'Explore', title: 'a '.repeat(150) },
    })
    const filtered = filterForLevel(longTitle, 'tool-metadata')
    expect(filtered?.attrs.title?.length).toBeLessThanOrEqual(200)
    expect(filtered?.attrs.title?.endsWith('…')).toBe(true)
  })

  it('drops absolute paths, .. segments, empty strings, and paths over 200 chars', () => {
    const valid200 = 'a'.repeat(200)
    const invalid201 = 'b'.repeat(201)
    const event = makeEvent({
      attrs: {
        toolName: 'Edit',
        commandCategory: 'editing',
        filePaths: [
          'src/ok.ts',
          './relative.ts',
          'src/file..name.ts',
          '/etc/passwd',
          '\\server\\share\\file.ts',
          'C:\\Users\\dev\\file.ts',
          '../escape.ts',
          'src/../escape.ts',
          '..',
          '',
          valid200,
          invalid201,
        ],
      },
    })

    const filtered = filterForLevel(event, 'tool-metadata')
    expect(filtered?.attrs.filePaths).toEqual([
      'src/ok.ts',
      './relative.ts',
      'src/file..name.ts',
      valid200,
    ])
  })

  it('caps filePaths at 20 valid entries and omits when none remain', () => {
    const manyValid = Array.from({ length: 25 }, (_, i) => `src/f${i}.ts`)
    const withInvalidFirst = makeEvent({
      attrs: {
        toolName: 'Read',
        filePaths: ['/abs/ignored.ts', ...manyValid],
      },
    })
    const capped = filterForLevel(withInvalidFirst, 'tool-metadata')
    expect(capped?.attrs.filePaths).toHaveLength(20)
    expect(capped?.attrs.filePaths?.[0]).toBe('src/f0.ts')
    expect(capped?.attrs.filePaths?.[19]).toBe('src/f19.ts')

    const onlyInvalid = makeEvent({
      attrs: {
        toolName: 'Read',
        filePaths: ['/abs/a.ts', '../b.ts'],
      },
    })
    const omitted = filterForLevel(onlyInvalid, 'tool-metadata')
    expect(omitted?.attrs).toEqual({ toolName: 'Read' })
  })
})

describe('toRuntimeIngest', () => {
  it('produces an ingest payload accepted by runtimeEventIngestSchema and Tier 0', () => {
    const event = makeEvent({
      kind: 'tool.completed',
      nativeAgentId: 'agent_9',
      attrs: {
        toolName: 'Edit',
        commandCategory: 'editing',
        filePaths: ['sdk/src/runtime/tap.ts'],
        status: 'completed',
      },
    })
    const ctx = makeContext()

    const ingest = toRuntimeIngest(event, ctx)
    const parsed = runtimeEventIngestSchema.parse(ingest)

    expect(parsed).toEqual({
      sourceEventId: 'sess_native_1:128:0',
      credentialId: 'rtcred_1',
      occurredAt: 1_700_000_000,
      organizationId: 'org_1',
      projectId: 'prj_1',
      externalSessionId: 'sess_native_1',
      harnessKey: 'claude-code',
      harnessVersion: '2.1.296',
      source: 'native-log',
      kind: 'tool.completed',
      turnId: 't1',
      nativeItemId: 'toolu_1',
      safeAttributes: {
        toolName: 'Edit',
        commandCategory: 'editing',
        filePaths: ['sdk/src/runtime/tap.ts'],
        status: 'completed',
        provenance: 'stream',
        nativeAgentId: 'agent_9',
      },
    })
    expect(isTier0Clean(parsed.safeAttributes)).toBe(true)
  })

  it('produces identical sourceEventId for equal inputs', () => {
    const ctx = makeContext()
    const first = toRuntimeIngest(makeEvent(), ctx)
    const second = toRuntimeIngest(makeEvent(), ctx)
    expect(first.sourceEventId).toBe(second.sourceEventId)
    expect(first).toEqual(second)
  })

  it.each([
    ['stream', 'native-log'],
    ['transcript', 'native-log'],
    ['hook', 'hook'],
    ['process', 'process'],
  ] as const)('maps provenance %s to source %s', (provenance, expectedSource) => {
    const ingest = toRuntimeIngest(
      makeEvent({ provenance, nativeAgentId: undefined }),
      makeContext({ projectId: null, harnessVersion: null })
    )
    const parsed = runtimeEventIngestSchema.parse(ingest)
    expect(parsed.source).toBe(expectedSource)
    expect(parsed.safeAttributes.provenance).toBe(provenance)
    expect('nativeAgentId' in parsed.safeAttributes).toBe(false)
  })

  it('floors fractional timestamps to integer occurredAt', () => {
    const ingest = toRuntimeIngest(
      makeEvent({ at: 1_700_000_000.987 }),
      makeContext()
    )
    expect(runtimeEventIngestSchema.parse(ingest).occurredAt).toBe(
      1_700_000_000
    )
  })
})
