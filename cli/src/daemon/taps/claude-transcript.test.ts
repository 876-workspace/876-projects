import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { applyTaskTool } from '../../integration/hook-normalize.js'
import type { TapAttributes } from '@876/projects/runtime/tap'

import {
  agentIdFromTranscriptPath,
  createClaudeTranscriptParser,
} from './claude-transcript.js'
import type { ParsedLine, ParsedTapEvent } from './types.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const MAIN_FIXTURE = readFileSync(
  join(HERE, '__fixtures__', 'claude-transcript.jsonl'),
  'utf8'
)
  .trimEnd()
  .split('\n')
const SUBAGENT_FIXTURE = readFileSync(
  join(HERE, '__fixtures__', 'claude-subagent.jsonl'),
  'utf8'
)
  .trimEnd()
  .split('\n')

function parseAll(
  lines: string[],
  opts: Parameters<typeof createClaudeTranscriptParser>[0] = { cwd: '/repo' }
) {
  const parser = createClaudeTranscriptParser(opts)
  const results: ParsedLine[] = []
  const taps: ParsedTapEvent[] = []
  for (const line of lines) {
    const parsed = parser.push(line)
    results.push(parsed)
    taps.push(...parsed.taps)
  }
  return { results, taps }
}

function assertPrivacySafe(taps: ParsedTapEvent[]) {
  for (const tap of taps) {
    const attrs = tap.attrs as Record<string, unknown>
    for (const [key, value] of Object.entries(attrs)) {
      if (key === 'toolName' || key === 'title') continue
      expect(JSON.stringify(value)).not.toContain('"x"')
    }
    if (tap.attrs.filePaths) {
      for (const filePath of tap.attrs.filePaths) {
        expect(filePath.startsWith('/')).toBe(false)
      }
    }
  }
}

describe('claude-transcript parser', () => {
  it('parses claude-transcript.jsonl cleanly with exact tap order, tokens, paths, and subagent correlation', () => {
    const { results, taps } = parseAll(MAIN_FIXTURE)

    expect(results.some((r) => r.unknown)).toBe(false)
    expect(results[1]?.nativeSessionId).toBe(
      '11111111-1111-4111-8111-111111111111'
    )
    expect(results.slice(2).every((r) => r.nativeSessionId === undefined)).toBe(
      true
    )

    expect(taps.map((tap) => tap.kind)).toEqual([
      'session.started',
      'turn.started',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'subagent.started',
      'tool.completed',
      'subagent.completed',
      'model.completed',
      'turn.completed',
      'turn.started',
      'model.completed',
      'tool.started',
      'tool.failed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'compaction.completed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'turn.completed',
    ])

    // First assistant message (msg_t1) emits model.completed once across 3 lines.
    const firstModel = taps[2]
    expect(firstModel).toEqual({
      kind: 'model.completed',
      at: Math.floor(Date.parse('2026-11-15T03:20:02.000Z') / 1000),
      nativeSessionId: '11111111-1111-4111-8111-111111111111',
      turnId: 'uuid-u0',
      attrs: {
        model: 'claude-fable-5-2',
        tokensIn: 450,
        tokensOut: 20,
        tokensCached: 100,
      },
    })

    // Sanitized repo-relative file paths
    expect(taps[6]?.attrs).toEqual({
      toolName: 'Read',
      commandCategory: 'reading',
      filePaths: ['package.json'],
    })
    expect(taps[9]?.attrs).toEqual({
      toolName: 'Grep',
      commandCategory: 'searching',
      filePaths: ['cli/src'],
    })
    expect(taps[12]?.attrs).toEqual({
      toolName: 'Glob',
      commandCategory: 'searching',
      filePaths: ['cli'],
    })
    expect(taps[15]?.attrs).toEqual({
      toolName: 'Edit',
      commandCategory: 'editing',
      filePaths: ['cli/src/index.ts'],
    })

    // Agent tool_use + progress agent_progress + tool_result correlation
    expect(taps[19]).toEqual({
      kind: 'subagent.started',
      at: Math.floor(Date.parse('2026-11-15T03:20:10.000Z') / 1000),
      nativeSessionId: '11111111-1111-4111-8111-111111111111',
      nativeAgentId: 'a1b2c3d4',
      turnId: 'uuid-u0',
      attrs: { role: 'Explore', title: 'x' },
    })
    expect(taps[21]).toEqual({
      kind: 'subagent.completed',
      at: Math.floor(Date.parse('2026-11-15T03:20:12.000Z') / 1000),
      nativeSessionId: '11111111-1111-4111-8111-111111111111',
      nativeAgentId: 'a1b2c3d4',
      turnId: 'uuid-u0',
      attrs: { status: 'completed' },
    })
    expect(results[14]?.hooks.map((h) => h.kind)).toEqual([
      'identity',
      'tool',
      'agent-launch',
    ])
    expect(results[15]?.hooks).toEqual([
      {
        kind: 'subagent-start',
        nativeId: '11111111-1111-4111-8111-111111111111',
        agentId: 'a1b2c3d4',
        agentType: 'Explore',
      },
    ])
    expect(results[16]?.hooks).toEqual([
      {
        kind: 'subagent-stop',
        nativeId: '11111111-1111-4111-8111-111111111111',
        agentId: 'a1b2c3d4',
      },
    ])

    // Turn boundaries via the answer's stop reason + compact_boundary + <synthetic> skipped
    expect(taps[23]).toMatchObject({
      kind: 'turn.completed',
      turnId: 'uuid-u0',
      attrs: {},
    })
    expect(taps[27]).toMatchObject({
      kind: 'tool.failed',
      turnId: 'uuid-u7',
      itemId: 'toolu_tr_7',
      attrs: { toolName: 'Read', status: 'failed' },
    })
    expect(taps[31]).toMatchObject({
      kind: 'compaction.completed',
      turnId: 'uuid-u7',
      attrs: {},
    })
    expect(results[24]?.hooks).toEqual([
      { kind: 'post-compact', nativeId: '11111111-1111-4111-8111-111111111111' },
    ])
    expect(results[25]?.taps).toEqual([])
    expect(results[25]?.hooks).toEqual([])
    expect(taps[36]).toMatchObject({
      kind: 'turn.completed',
      turnId: 'uuid-u7',
      attrs: {},
    })

    assertPrivacySafe(taps)
  })

  it('starts a new turn at the next prompt when the last one never ended', () => {
    const parser = createClaudeTranscriptParser({ cwd: '/repo' })
    const line = (uuid: string, type: string, content: unknown) =>
      parser.push(
        JSON.stringify({
          type,
          uuid,
          sessionId: 's',
          timestamp: '2026-11-15T03:20:00.000Z',
          message: { role: type, content },
        })
      ).taps
    const turns = [
      ...line('p1', 'user', 'first'),
      ...line('a1', 'assistant', [{ type: 'text', text: 'working' }]),
      ...line('p2', 'user', 'second'),
      ...line('i1', 'user', [
        { type: 'text', text: '[Request interrupted by user]' },
      ]),
    ].flatMap((tap) =>
      tap.kind.startsWith('turn.') ? [`${tap.kind} ${tap.turnId}`] : []
    )
    expect(turns).toEqual([
      'turn.started p1',
      'turn.completed p1',
      'turn.started p2',
      'turn.cancelled p2',
    ])
  })

  it('parses claude-subagent.jsonl with nativeAgentId on all events and omits session.started', () => {
    const subPath =
      '/home/user/.claude/projects/-repo/11111111-1111-4111-8111-111111111111/subagents/agent-a1b2c3d4.jsonl'
    expect(agentIdFromTranscriptPath(subPath)).toBe('a1b2c3d4')

    const { results, taps } = parseAll(SUBAGENT_FIXTURE, {
      cwd: '/repo',
      transcriptPath: subPath,
    })

    expect(results.some((r) => r.unknown)).toBe(false)
    expect(results[0]?.nativeSessionId).toBe(
      '11111111-1111-4111-8111-111111111111'
    )
    expect(taps.some((tap) => tap.kind === 'session.started')).toBe(false)
    expect(taps.every((tap) => tap.nativeAgentId === 'a1b2c3d4')).toBe(true)

    expect(taps.map((tap) => tap.kind)).toEqual([
      'turn.started',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'tool.failed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'turn.completed',
    ])

    expect(taps[0]).toMatchObject({
      kind: 'turn.started',
      nativeAgentId: 'a1b2c3d4',
      turnId: 'uuid-su0',
    })
    expect(taps[taps.length - 1]).toMatchObject({
      kind: 'turn.completed',
      nativeAgentId: 'a1b2c3d4',
      turnId: 'uuid-su0',
      attrs: {},
    })

    // Also infers agentId from isSidechain line metadata when transcriptPath is omitted.
    const { taps: sidechainOnlyTaps } = parseAll(SUBAGENT_FIXTURE)
    expect(sidechainOnlyTaps.every((tap) => tap.nativeAgentId === 'a1b2c3d4')).toBe(
      true
    )
    expect(
      sidechainOnlyTaps.some((tap) => tap.kind === 'session.started')
    ).toBe(false)

    assertPrivacySafe(taps)
  })

  it('deduplicates repeated agent_progress, ignores non-agent progress, and handles unknown/invalid lines', () => {
    const parser = createClaudeTranscriptParser({ cwd: '/repo', now: () => 5000 })

    expect(parser.push('   ')).toEqual({ taps: [], hooks: [] })
    expect(parser.push('{bad-json')).toEqual({
      taps: [],
      hooks: [],
      unknown: true,
    })
    expect(
      parser.push(JSON.stringify({ type: 'unrecognized_record', sessionId: 's1' }))
    ).toEqual({
      taps: [],
      hooks: [],
      nativeSessionId: 's1',
      unknown: true,
    })

    const progressOther = parser.push(
      JSON.stringify({
        type: 'progress',
        sessionId: 's1',
        parentToolUseID: 't_bash',
        data: { type: 'bash_progress' },
      })
    )
    expect(progressOther.unknown).toBeUndefined()

    const firstProgress = parser.push(
      JSON.stringify({
        type: 'progress',
        sessionId: 's1',
        parentToolUseID: 't_ag',
        data: { type: 'agent_progress', agentId: 'sub_1' },
      })
    )
    const repeatProgress = parser.push(
      JSON.stringify({
        type: 'progress',
        sessionId: 's1',
        parentToolUseID: 't_ag',
        data: { type: 'agent_progress', agentId: 'sub_1' },
      })
    )
    expect(firstProgress.taps.map((t) => t.kind)).toEqual(['subagent.started'])
    expect(repeatProgress.taps).toEqual([])
  })

  it('never leaks prompt text, thinking, commands, or tool outputs into tap attributes and parses 1MB+ lines', () => {
    const parser = createClaudeTranscriptParser({ cwd: '/repo', now: () => 2000 })
    const big = 'B'.repeat(1_200_000)

    const userRes = parser.push(
      JSON.stringify({
        type: 'user',
        sessionId: 'sess-priv',
        isSidechain: false,
        message: { role: 'user', content: `SECRET_USER ${big}` },
      })
    )
    const assistantRes = parser.push(
      JSON.stringify({
        type: 'assistant',
        sessionId: 'sess-priv',
        isSidechain: false,
        message: {
          id: 'msg-priv',
          model: 'claude-fable-5-2',
          content: [
            { type: 'thinking', thinking: 'SECRET_THINKING' },
            { type: 'text', text: 'SECRET_ASSISTANT' },
            {
              type: 'tool_use',
              id: 't1',
              name: 'Bash',
              input: { command: 'curl SECRET_COMMAND_TOKEN' },
            },
          ],
          usage: { input_tokens: 10, output_tokens: 5 },
        },
      })
    )
    const toolResult = parser.push(
      JSON.stringify({
        type: 'user',
        sessionId: 'sess-priv',
        isSidechain: false,
        message: {
          role: 'user',
          content: [
            { type: 'tool_result', tool_use_id: 't1', content: 'SECRET_OUT' },
          ],
        },
      })
    )

    const serialized = JSON.stringify([
      ...userRes.taps,
      ...assistantRes.taps,
      ...toolResult.taps,
    ])
    for (const marker of [
      'SECRET_USER',
      'SECRET_THINKING',
      'SECRET_ASSISTANT',
      'SECRET_COMMAND_TOKEN',
      'SECRET_OUT',
    ]) {
      expect(serialized).not.toContain(marker)
    }
    const startedAttrs: TapAttributes | undefined = assistantRes.taps.find(
      (t) => t.kind === 'tool.started'
    )?.attrs
    expect(startedAttrs).toEqual({
      toolName: 'Bash',
      commandCategory: 'running',
    })
  })
})

it('replays successful native task results once and keeps their original agent', () => {
  const assistant = (id: string, name: string, input: unknown) =>
    JSON.stringify({
      sessionId: 'root',
      type: 'assistant',
      isSidechain: true,
      agentId: 'child',
      message: { content: [{ type: 'tool_use', id, name, input }] },
    })
  const result = (id: string, content: string) =>
    JSON.stringify({
      sessionId: 'root',
      type: 'user',
      message: { content: [{ type: 'tool_result', tool_use_id: id, content }] },
    })
  const lines = [
    assistant('a', 'TaskCreate', { subject: 'First' }),
    result('a', 'Task #41 created'),
    result('a', 'Task #41 created'),
    assistant('b', 'TaskCreate', { subject: 'Second' }),
    result('b', 'Task #52 created'),
    assistant('c', 'TaskUpdate', { taskId: '41', status: 'completed' }),
    result('c', 'OK'),
  ]
  let tasks: NonNullable<ReturnType<typeof applyTaskTool>> = []
  for (let pass = 0; pass < 2; pass++) {
    const parser = createClaudeTranscriptParser({ cwd: '/repo' })
    const events = lines
      .flatMap((line) => parser.push(line).hooks)
      .filter((event) => event.kind === 'tool')
    expect(events).toHaveLength(3)
    for (const event of events) {
      expect(event.agentId).toBe('child')
      tasks = applyTaskTool(
        event.toolName,
        event.toolInput,
        event.toolResponse,
        tasks
      )!
    }
    expect(tasks).toEqual([
      { id: '41', title: 'First', status: 'done' },
      { id: '52', title: 'Second', status: 'pending' },
    ])
  }
})
