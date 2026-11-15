import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { createCodexRolloutParser } from './codex-rollout.js'
import type { ParsedLine, ParsedTapEvent } from './types.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const FIXTURE_LINES = readFileSync(
  join(HERE, '__fixtures__', 'codex-rollout.jsonl'),
  'utf8'
)
  .trimEnd()
  .split('\n')

function parseAll(lines: string[], cwd = '/repo') {
  const parser = createCodexRolloutParser({ cwd })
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

describe('codex-rollout parser', () => {
  it('parses codex-rollout.jsonl cleanly with turns, tools, tokens, and sanitized paths', () => {
    const { results, taps } = parseAll(FIXTURE_LINES)

    expect(results.some((r) => r.unknown)).toBe(false)
    expect(results[0]?.nativeSessionId).toBe(
      '019a0000-0000-7000-8000-000000000099'
    )
    expect(results.slice(1).every((r) => r.nativeSessionId === undefined)).toBe(
      true
    )

    expect(taps.map((tap) => tap.kind)).toEqual([
      'session.started',
      'turn.started',
      'tool.started',
      'model.completed',
      'tool.completed',
      'tool.started',
      'tool.completed',
      'tool.started',
      'tool.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'turn.completed',
      'turn.started',
      'tool.started',
      'tool.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'turn.completed',
    ])

    expect(taps[0]).toEqual({
      kind: 'session.started',
      at: Math.floor(Date.parse('2026-11-15T03:20:00.000Z') / 1000),
      nativeSessionId: '019a0000-0000-7000-8000-000000000099',
      attrs: { model: 'gpt-5.4-mini' },
    })
    expect(taps[1]).toMatchObject({
      kind: 'turn.started',
      turnId: 'turn_1',
    })
    expect(taps[2]).toMatchObject({
      kind: 'tool.started',
      turnId: 'turn_1',
      itemId: 'call_1',
      attrs: { toolName: 'exec_command', commandCategory: 'running' },
    })
    expect(taps[3]).toEqual({
      kind: 'model.completed',
      at: Math.floor(Date.parse('2026-11-15T03:20:01.300Z') / 1000),
      nativeSessionId: '019a0000-0000-7000-8000-000000000099',
      turnId: 'turn_1',
      attrs: {
        model: 'gpt-5.4-mini',
        tokensIn: 500,
        tokensOut: 60,
        tokensCached: 100,
      },
    })
    expect(taps[5]).toMatchObject({
      kind: 'tool.started',
      itemId: 'call_2',
      attrs: {
        toolName: 'read_file',
        commandCategory: 'reading',
        filePaths: ['package.json'],
      },
    })
    expect(taps[7]).toMatchObject({
      kind: 'tool.started',
      itemId: 'call_3',
      attrs: { toolName: 'update_plan' },
    })
    expect(taps[9]).toMatchObject({
      kind: 'tool.started',
      itemId: 'call_4',
      attrs: { toolName: 'apply_patch', commandCategory: 'editing' },
    })
    expect(taps[12]).toMatchObject({
      kind: 'turn.completed',
      turnId: 'turn_1',
    })
    expect(taps[13]).toMatchObject({
      kind: 'turn.started',
      turnId: 'turn_2',
    })
    expect(taps[18]?.attrs).toEqual({
      model: 'gpt-5.4-mini',
      tokensIn: 700,
      tokensOut: 60,
      tokensCached: 300,
    })

    // Hooks: session-start + single identity (second identical turn_context skipped) + tools
    expect(results[0]?.hooks).toEqual([
      {
        kind: 'session-start',
        nativeId: '019a0000-0000-7000-8000-000000000099',
        model: 'gpt-5.4-mini',
      },
    ])
    expect(results[1]?.hooks).toEqual([
      {
        kind: 'identity',
        nativeId: '019a0000-0000-7000-8000-000000000099',
        model: 'gpt-5.4-mini',
        effort: 'low',
      },
    ])
    expect(results[20]?.hooks).toEqual([])
    expect(results[12]?.hooks).toEqual([
      {
        kind: 'tool',
        nativeId: '019a0000-0000-7000-8000-000000000099',
        toolName: 'update_plan',
        toolInput: { plan: [{ step: 'x', status: 'in_progress' }] },
        toolResponse: undefined,
        toolUseId: 'call_3',
      },
    ])

    assertPrivacySafe(taps)
  })

  it('deduplicates repeated token_count totals, ignores null info, and maps failures/compactions', () => {
    const parser = createCodexRolloutParser({ cwd: '/repo', now: () => 4000 })
    parser.push(
      JSON.stringify({
        type: 'session_meta',
        payload: { id: 'cx-1', model: 'gpt-5.4-mini' },
      })
    )
    parser.push(
      JSON.stringify({
        type: 'event_msg',
        payload: { type: 'task_started', turn_id: 'turn_a' },
      })
    )
    expect(
      parser.push(
        JSON.stringify({
          type: 'event_msg',
          payload: { type: 'token_count', info: null },
        })
      ).taps
    ).toEqual([])

    const tok1 = parser.push(
      JSON.stringify({
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
            last_token_usage: { input_tokens: 10, output_tokens: 5 },
          },
        },
      })
    )
    const tokDup = parser.push(
      JSON.stringify({
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
            last_token_usage: { input_tokens: 10, output_tokens: 5 },
          },
        },
      })
    )
    expect(tok1.taps.map((t) => t.kind)).toEqual(['model.completed'])
    expect(tokDup.taps).toEqual([])

    const patch = parser.push(
      JSON.stringify({
        type: 'response_item',
        payload: {
          type: 'custom_tool_call',
          call_id: 'c_patch',
          name: 'apply_patch',
          input: '*** Begin Patch\n*** Update File: /repo/cli/src/a.ts\n*** End Patch',
        },
      })
    )
    expect(patch.taps[0]?.attrs).toEqual({
      toolName: 'apply_patch',
      commandCategory: 'editing',
      filePaths: ['cli/src/a.ts'],
    })

    const patchFail = parser.push(
      JSON.stringify({
        type: 'response_item',
        payload: {
          type: 'custom_tool_call_output',
          call_id: 'c_patch',
          status: 'failed',
          output: 'patch conflict',
        },
      })
    )
    expect(patchFail.taps[0]).toMatchObject({
      kind: 'tool.failed',
      itemId: 'c_patch',
      attrs: { toolName: 'apply_patch', status: 'failed' },
    })

    const compacted = parser.push(
      JSON.stringify({
        type: 'event_msg',
        payload: { type: 'context_compacted' },
      })
    )
    expect(compacted.taps.map((t) => t.kind)).toEqual(['compaction.completed'])
    expect(compacted.hooks).toEqual([{ kind: 'post-compact', nativeId: 'cx-1' }])

    const aborted = parser.push(
      JSON.stringify({
        type: 'event_msg',
        payload: { type: 'turn_aborted', turn_id: 'turn_a' },
      })
    )
    expect(aborted.taps[0]).toMatchObject({
      kind: 'turn.cancelled',
      turnId: 'turn_a',
      attrs: { status: 'cancelled' },
    })
  })

  it('handles unknown/malformed lines and keeps secrets out of 1MB+ lines', () => {
    const parser = createCodexRolloutParser({ cwd: '/repo', now: () => 5000 })
    expect(parser.push('  ')).toEqual({ taps: [], hooks: [] })
    expect(parser.push('not-json')).toEqual({ taps: [], hooks: [], unknown: true })
    expect(parser.push(JSON.stringify({ type: 'other', payload: {} }))).toEqual({
      taps: [],
      hooks: [],
      unknown: true,
    })

    const giant = 'Z'.repeat(1_100_000)
    const msg = parser.push(
      JSON.stringify({
        type: 'event_msg',
        payload: { type: 'user_message', message: `SECRET_PROMPT ${giant}` },
      })
    )
    const fn = parser.push(
      JSON.stringify({
        type: 'response_item',
        payload: {
          type: 'function_call',
          name: 'exec_command',
          arguments: JSON.stringify({ cmd: 'echo SECRET_EXEC' }),
          call_id: 'c1',
        },
      })
    )
    const fnOut = parser.push(
      JSON.stringify({
        type: 'response_item',
        payload: {
          type: 'function_call_output',
          call_id: 'c1',
          output: 'SECRET_STDOUT',
        },
      })
    )
    const serialized = JSON.stringify([...msg.taps, ...fn.taps, ...fnOut.taps])
    for (const secret of ['SECRET_PROMPT', 'SECRET_EXEC', 'SECRET_STDOUT']) {
      expect(serialized).not.toContain(secret)
    }
  })
})
