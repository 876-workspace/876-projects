import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { createClaudeStreamParser } from './claude-stream.js'
import type { ParsedLine, ParsedTapEvent } from './types.js'

const FIXTURE_LINES = readFileSync(
  new URL('./__fixtures__/claude-stream.jsonl', import.meta.url),
  'utf8'
)
  .trimEnd()
  .split('\n')

function parseAll(
  lines: string[],
  options = { cwd: '/repo', now: () => 1_763_176_920 }
): {
  results: ParsedLine[]
  taps: ParsedTapEvent[]
} {
  const parser = createClaudeStreamParser(options)
  const results = lines.map((line) => parser.push(line))
  return {
    results,
    taps: results.flatMap((result) => result.taps),
  }
}

describe('createClaudeStreamParser', () => {
  it('maps the full claude-stream fixture into the expected tap sequence', () => {
    const { results, taps } = parseAll(FIXTURE_LINES)

    expect(taps.map((tap) => tap.kind)).toEqual([
      'session.started',
      'turn.started',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'tool.failed',
      'model.completed',
      'tool.started',
      'subagent.started',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.completed',
      'subagent.completed',
      'compaction.completed',
      'model.completed',
      'turn.completed',
      'turn.started',
      'model.completed',
      'quota.exhausted',
      'turn.failed',
    ])

    expect(results[0]?.nativeSessionId).toBe(
      '11111111-1111-4111-8111-111111111111'
    )
    expect(
      results.slice(1).every((result) => result.nativeSessionId === undefined)
    ).toBe(true)
    expect(results[15]?.terminal).toBe(FIXTURE_LINES[15])
    expect(results[18]?.terminal).toBe(FIXTURE_LINES[18])
    expect(results[12]?.hooks).toEqual([
      {
        kind: 'post-compact',
        nativeId: '11111111-1111-4111-8111-111111111111',
      },
    ])
    expect(results[13]?.taps).toEqual([])
    expect(results[13]?.unknown).toBeUndefined()
  })

  it('extracts session, model, tool, turn, compaction, and quota attributes accurately', () => {
    const { taps } = parseAll(FIXTURE_LINES)

    expect(taps[0]).toEqual({
      kind: 'session.started',
      at: 1_763_176_920,
      nativeSessionId: '11111111-1111-4111-8111-111111111111',
      attrs: { model: 'claude-fable-5-2' },
    })
    expect(taps[1]).toEqual({
      kind: 'turn.started',
      at: 1_794_712_921,
      nativeSessionId: '11111111-1111-4111-8111-111111111111',
      turnId: 't1',
      attrs: {},
    })
    expect(taps[2]).toEqual({
      kind: 'model.completed',
      at: 1_794_712_921,
      nativeSessionId: '11111111-1111-4111-8111-111111111111',
      turnId: 't1',
      attrs: {
        model: 'claude-fable-5-2',
        tokensIn: 520,
        tokensOut: 25,
        tokensCached: 100,
      },
    })
    expect(taps[6]).toEqual({
      kind: 'tool.started',
      at: 1_794_712_923,
      nativeSessionId: '11111111-1111-4111-8111-111111111111',
      turnId: 't1',
      itemId: 'toolu_edit_1',
      attrs: {
        toolName: 'Edit',
        commandCategory: 'editing',
        filePaths: ['cli/src/index.ts'],
      },
    })
    expect(taps[7]).toEqual({
      kind: 'tool.failed',
      at: 1_794_712_923,
      nativeSessionId: '11111111-1111-4111-8111-111111111111',
      turnId: 't1',
      itemId: 'toolu_edit_1',
      attrs: {
        toolName: 'Edit',
        status: 'failed',
      },
    })
    expect(taps[19]).toEqual({
      kind: 'turn.completed',
      at: 1_763_176_920,
      nativeSessionId: '11111111-1111-4111-8111-111111111111',
      turnId: 't1',
      attrs: {
        stopReason: 'success',
        durationMs: 7200,
        costUsd: 0.0042,
      },
    })
    expect(taps[20]?.turnId).toBe('t2')
    expect(taps[22]).toEqual({
      kind: 'quota.exhausted',
      at: 1_763_176_920,
      nativeSessionId: '11111111-1111-4111-8111-111111111111',
      turnId: 't2',
      attrs: { resetsAt: 1_763_290_800 },
    })
  })

  it('propagates nativeAgentId across sub-agent taps and emits lifecycle hooks in order', () => {
    const { results, taps } = parseAll(FIXTURE_LINES)

    const subagentTaps = taps.filter(
      (tap) => tap.nativeAgentId === 'toolu_agent_1'
    )
    expect(subagentTaps.map((tap) => tap.kind)).toEqual([
      'subagent.started',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'subagent.completed',
    ])

    // Tool hook precedes agent-launch so Agent tool pre-registration is preserved.
    expect(results[6]?.hooks.map((hook) => hook.kind)).toEqual([
      'identity',
      'tool',
      'agent-launch',
    ])
    expect(results[6]?.hooks[2]).toEqual({
      kind: 'agent-launch',
      nativeId: '11111111-1111-4111-8111-111111111111',
      toolUseId: 'toolu_agent_1',
      description: 'x',
      subagentType: 'Explore',
      model: 'fable',
    })
    expect(results[7]?.hooks).toEqual([
      {
        kind: 'subagent-start',
        nativeId: '11111111-1111-4111-8111-111111111111',
        agentId: 'toolu_agent_1',
        agentType: 'Explore',
      },
    ])
    expect(results[8]?.hooks).toEqual([
      {
        kind: 'identity',
        nativeId: '11111111-1111-4111-8111-111111111111',
        model: 'claude-fable-5-2',
        agentId: 'toolu_agent_1',
      },
      {
        kind: 'tool',
        nativeId: '11111111-1111-4111-8111-111111111111',
        toolName: 'Read',
        toolInput: { file_path: '/repo/package.json' },
        toolResponse: undefined,
        toolUseId: 'toolu_sub_read_1',
        agentId: 'toolu_agent_1',
      },
    ])
    expect(results[11]?.hooks).toEqual([
      {
        kind: 'subagent-stop',
        nativeId: '11111111-1111-4111-8111-111111111111',
        agentId: 'toolu_agent_1',
      },
    ])
  })

  it('emits only one model.completed per distinct message id across multiple content blocks', () => {
    const parser = createClaudeStreamParser({
      cwd: '/repo',
      nativeSessionId: 'sess-1',
      now: () => 1000,
    })

    const first = parser.push(
      JSON.stringify({
        type: 'assistant',
        message: {
          id: 'msg_dup',
          model: 'claude-fable-5-2',
          content: [
            { type: 'thinking', thinking: 'secret thought' },
            { type: 'text', text: 'visible answer' },
            { type: 'tool_use', id: 'tool_1', name: 'Read', input: { file_path: '/repo/a.ts' } },
          ],
          usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 5 },
        },
      })
    )
    const second = parser.push(
      JSON.stringify({
        type: 'assistant',
        message: {
          id: 'msg_dup',
          model: 'claude-fable-5-2',
          content: [
            { type: 'tool_use', id: 'tool_2', name: 'Read', input: { file_path: '/repo/b.ts' } },
          ],
          usage: { input_tokens: 10, output_tokens: 30, cache_read_input_tokens: 5 },
        },
      })
    )

    expect(first.nativeSessionId).toBeUndefined()
    expect(first.taps.map((tap) => tap.kind)).toEqual([
      'turn.started',
      'model.completed',
      'tool.started',
    ])
    expect(second.taps.map((tap) => tap.kind)).toEqual(['tool.started'])
    expect(second.hooks.map((hook) => hook.kind)).toEqual(['tool'])
  })

  it('never leaks scrubbed prompt, command, output, or thinking values into tap attributes', () => {
    const { taps } = parseAll(FIXTURE_LINES)

    for (const tap of taps) {
      for (const [key, value] of Object.entries(tap.attrs)) {
        if (key === 'toolName' || key === 'title') continue
        expect(value).not.toBe('x')
        if (Array.isArray(value)) {
          for (const item of value) {
            expect(item).not.toBe('x')
            expect(item).not.toMatch(/^\//)
          }
        }
      }
    }
  })

  it('normalizes paths under cwd to relative, outside paths to basename, and handles apply_patch', () => {
    const parser = createClaudeStreamParser({
      cwd: '/repo',
      nativeSessionId: 'sess-paths',
      now: () => 2000,
    })

    const parsed = parser.push(
      JSON.stringify({
        type: 'assistant',
        message: {
          id: 'msg_paths',
          model: 'claude-fable-5-2',
          content: [
            {
              type: 'tool_use',
              id: 't_outside',
              name: 'Edit',
              input: { file_path: '/repo-other/secret/key.ts' },
            },
            {
              type: 'tool_use',
              id: 't_escape',
              name: 'Read',
              input: { path: '../outside/notes.md' },
            },
            {
              type: 'tool_use',
              id: 't_patch',
              name: 'apply_patch',
              input: {
                patch: [
                  '*** Begin Patch',
                  '*** Update File: /repo/cli/src/main.ts',
                  '*** Add File: /tmp/scratch/temp.ts',
                  '*** End Patch',
                ].join('\n'),
              },
            },
          ],
        },
      })
    )

    const toolTaps = parsed.taps.filter((tap) => tap.kind === 'tool.started')
    expect(toolTaps[0]?.attrs.filePaths).toEqual(['key.ts'])
    expect(toolTaps[1]?.attrs.filePaths).toEqual(['notes.md'])
    expect(toolTaps[2]?.attrs.filePaths).toEqual(['cli/src/main.ts', 'temp.ts'])
    expect(toolTaps[2]?.attrs.commandCategory).toBe('editing')
  })

  it('supports Task tool sub-agent lifecycle and falls back when result lacks open tool entry', () => {
    const parser = createClaudeStreamParser({
      cwd: '/repo',
      nativeSessionId: 'sess-task',
      now: () => 3000,
    })

    const startTask = parser.push(
      JSON.stringify({
        type: 'assistant',
        message: {
          id: 'm1',
          model: 'claude-fable-5-2',
          content: [
            {
              type: 'tool_use',
              id: 'tool_task_1',
              name: 'Task',
              input: { description: 'inspect', subagent_type: 'Plan' },
            },
          ],
        },
      })
    )
    const endTask = parser.push(
      JSON.stringify({
        type: 'user',
        message: {
          role: 'user',
          content: [
            { type: 'tool_result', tool_use_id: 'tool_task_1', is_error: false },
            { type: 'tool_result', tool_use_id: 'tool_missing', is_error: true },
          ],
        },
      })
    )

    expect(startTask.hooks.map((hook) => hook.kind)).toEqual([
      'tool',
      'agent-launch',
    ])
    expect(endTask.taps.map((tap) => tap.kind)).toEqual([
      'tool.completed',
      'subagent.completed',
      'tool.failed',
    ])
    expect(endTask.taps[1]?.nativeAgentId).toBe('tool_task_1')
    expect(endTask.taps[2]?.attrs.toolName).toBeUndefined()
    expect(endTask.hooks).toEqual([
      { kind: 'subagent-stop', nativeId: 'sess-task', agentId: 'tool_task_1' },
    ])
  })

  it('handles invalid json, unknown types, and 1 MB+ lines safely', () => {
    const parser = createClaudeStreamParser({
      cwd: '/repo',
      nativeSessionId: 'sess-big',
      now: () => 4000,
    })

    expect(parser.push('')).toEqual({ taps: [], hooks: [] })
    expect(parser.push('{not-json')).toEqual({ taps: [], hooks: [] })
    expect(parser.push('[1, 2, 3]')).toEqual({ taps: [], hooks: [] })

    const unknown = parser.push(JSON.stringify({ type: 'future_event' }))
    expect(unknown).toEqual({ taps: [], hooks: [], unknown: true })

    const hugePayload = 'a'.repeat(1_100_000)
    const bigResult = parser.push(
      JSON.stringify({
        type: 'assistant',
        message: {
          id: 'msg_big',
          model: 'claude-fable-5-2',
          content: [
            { type: 'text', text: hugePayload },
            {
              type: 'tool_use',
              id: 'tool_big',
              name: 'Bash',
              input: { command: hugePayload },
            },
          ],
        },
      })
    )

    expect(bigResult.taps.map((tap) => tap.kind)).toEqual([
      'turn.started',
      'tool.started',
    ])
    expect(JSON.stringify(bigResult.taps)).not.toContain('aaaa')
  })
})
