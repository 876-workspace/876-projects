import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { createAgyStreamParser } from './agy-stream.js'

const fixturePath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '__fixtures__/agy-stream.jsonl'
)

const NOW_MS = 1_700_000_000_000
const NOW_S = Math.floor(NOW_MS / 1000)

function readFixtureLines(): string[] {
  return readFileSync(fixturePath, 'utf8').trimEnd().split('\n')
}

describe('createAgyStreamParser', () => {
  it('parses agy-stream.jsonl into the expected runtime taps, hooks, and privacy-safe attrs', () => {
    const lines = readFixtureLines()
    expect(lines).toHaveLength(12)

    const parser = createAgyStreamParser({
      cwd: '/repo',
      now: () => NOW_MS,
    })

    const results = lines.map((line) => parser.push(line))
    const allTaps = results.flatMap((res) => res.taps)

    expect(allTaps.map((tap) => tap.kind)).toEqual([
      'session.started',
      'turn.started',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'tool.started',
      'tool.completed',
      'model.completed',
      'turn.completed',
      'quota.exhausted',
    ])

    // Session id is learned once from init and propagated to every tap.
    expect(results[0]?.nativeSessionId).toBe(
      '6442bc07-7845-4f48-9f03-6e56f943962a'
    )
    for (const res of results.slice(1)) {
      expect(res.nativeSessionId).toBeUndefined()
    }
    for (const tap of allTaps) {
      expect(tap.nativeSessionId).toBe('6442bc07-7845-4f48-9f03-6e56f943962a')
      expect(tap.at).toBe(NOW_S)
    }

    // Streaming delta line without usage emits nothing; result and AGY_ERROR mark terminal.
    expect(results[8]).toEqual({ taps: [], hooks: [] })
    expect(results[10]?.terminal).toBe(lines[10])
    expect(results[11]?.terminal).toBe(lines[11])
    for (const res of results.slice(0, 10)) {
      expect(res.terminal).toBeUndefined()
    }

    // One record per step with usage; the result only checks their sum.
    expect(
      results.flatMap(({ usage }) =>
        usage
          ? [
              [
                usage.id,
                usage.inputTokens,
                usage.cachedInputTokens,
                usage.outputTokens,
              ],
            ]
          : []
      )
    ).toEqual([
      ['1', 10834, 0, 35],
      ['3', 10961, 8789, 46],
      ['5', 12379, 8932, 1],
    ])
    expect(results[10]).toMatchObject({
      harnessTotalTokens: 16453 + 17721 + 82,
    })

    // Hook events remain local and omit shell commands / output.
    expect(results[0]?.hooks).toEqual([
      {
        kind: 'session-start',
        nativeId: '6442bc07-7845-4f48-9f03-6e56f943962a',
        model: 'gemini-3.8-flash-low',
      },
    ])
    expect(results[3]?.hooks).toEqual([
      {
        kind: 'tool',
        nativeId: '6442bc07-7845-4f48-9f03-6e56f943962a',
        toolName: 'run_command',
        toolInput: {},
        toolResponse: undefined,
        toolUseId: 'step-2',
      },
    ])
    expect(results[6]?.hooks).toEqual([
      {
        kind: 'tool',
        nativeId: '6442bc07-7845-4f48-9f03-6e56f943962a',
        toolName: 'read_file',
        toolInput: { path: '/repo/package.json' },
        toolResponse: undefined,
        toolUseId: 'step-4',
      },
    ])

    expect(allTaps[0]?.attrs).toEqual({ model: 'gemini-3.8-flash-low' })
    expect(allTaps[1]).toMatchObject({
      kind: 'turn.started',
      turnId: 't1',
      attrs: {},
    })
    expect(allTaps[2]?.attrs).toEqual({
      model: 'gemini-3.8-flash-low',
      tokensIn: 10834,
      tokensOut: 35,
      tokensCached: 0,
      durationMs: 1671,
    })
    expect(allTaps[3]).toMatchObject({
      kind: 'tool.started',
      turnId: 't1',
      itemId: 'step-2',
      attrs: { toolName: 'run_command', commandCategory: 'running' },
    })
    expect(allTaps[4]).toMatchObject({
      kind: 'tool.completed',
      turnId: 't1',
      itemId: 'step-2',
      attrs: { toolName: 'run_command', status: 'completed', durationMs: 45 },
    })
    expect(allTaps[5]?.attrs).toEqual({
      model: 'gemini-3.8-flash-low',
      tokensIn: 10961,
      tokensOut: 46,
      tokensCached: 8789,
      durationMs: 1537,
    })
    expect(allTaps[6]).toMatchObject({
      kind: 'tool.started',
      turnId: 't1',
      itemId: 'step-4',
      attrs: {
        toolName: 'read_file',
        commandCategory: 'reading',
        filePaths: ['package.json'],
      },
    })
    expect(allTaps[7]).toMatchObject({
      kind: 'tool.completed',
      turnId: 't1',
      itemId: 'step-4',
      attrs: { toolName: 'read_file', status: 'completed', durationMs: 30 },
    })
    expect(allTaps[8]?.attrs).toEqual({
      model: 'gemini-3.8-flash-low',
      tokensIn: 12379,
      tokensOut: 1,
      tokensCached: 8932,
      durationMs: 1620,
    })
    expect(allTaps[9]).toMatchObject({
      kind: 'turn.completed',
      turnId: 't1',
      attrs: { stopReason: 'success', durationMs: 4966 },
    })
    expect(allTaps[10]).toMatchObject({
      kind: 'quota.exhausted',
      attrs: { resetsAt: NOW_S + 20 * 3600 + 48 * 60 },
    })
    expect(allTaps[10]?.turnId).toBeUndefined()

    // Never leak scrubbed text ("x") or workspace root paths into tap attributes.
    for (const tap of allTaps) {
      for (const value of Object.values(tap.attrs)) {
        if (typeof value === 'string') {
          expect(value).not.toBe('x')
          expect(value.startsWith('/')).toBe(false)
        } else if (Array.isArray(value)) {
          for (const entry of value) {
            expect(entry).not.toBe('x')
            expect(entry.startsWith('/')).toBe(false)
          }
        }
      }
    }
  })

  it('deduplicates repeated agent_response step usage and falls back to result usage when steps omitted it', () => {
    const parser = createAgyStreamParser({ cwd: '/repo', now: () => NOW_MS })

    parser.push(
      JSON.stringify({
        event: 'init',
        conversation_id: 'conv-1',
        init: { model: 'gemini-3.8-pro' },
      })
    )
    const firstDone = parser.push(
      JSON.stringify({
        event: 'step_update',
        step_update: {
          step_index: 1,
          state: 'DONE',
          step_type: 'agent_response',
          duration_seconds: 1.2,
          usage: {
            input_tokens: 100,
            output_tokens: 20,
            cache_read_tokens: 50,
          },
        },
      })
    )
    const duplicateStep = parser.push(
      JSON.stringify({
        event: 'step_update',
        step_update: {
          step_index: 1,
          state: 'DONE',
          step_type: 'agent_response',
          usage: {
            input_tokens: 100,
            output_tokens: 20,
            cache_read_tokens: 50,
          },
        },
      })
    )
    const turnOneResult = parser.push(
      JSON.stringify({
        event: 'result',
        result: {
          status: 'SUCCESS',
          duration_seconds: 1.3,
          usage: {
            input_tokens: 100,
            output_tokens: 20,
            cache_read_tokens: 50,
          },
        },
      })
    )

    expect(firstDone.taps.map((t) => t.kind)).toEqual([
      'turn.started',
      'model.completed',
    ])
    expect(duplicateStep.taps).toEqual([])
    expect(turnOneResult.taps.map((t) => t.kind)).toEqual(['turn.completed'])

    // Turn 2 has no agent_response usage, so result.usage emits model.completed before turn.failed.
    parser.push(
      JSON.stringify({
        event: 'step_update',
        step_update: {
          step_index: 2,
          state: 'ACTIVE',
          step_type: 'agent_response',
          text_delta: 'thinking...',
        },
      })
    )
    const turnTwoResult = parser.push(
      JSON.stringify({
        event: 'result',
        result: {
          status: 'ERROR',
          is_error: true,
          duration_ms: 850,
          total_cost_usd: 0.04,
          usage: {
            input_tokens: 400,
            output_tokens: 10,
            cache_read_tokens: 25,
          },
        },
      })
    )

    expect(turnTwoResult.taps).toMatchObject([
      {
        kind: 'model.completed',
        turnId: 't2',
        attrs: {
          model: 'gemini-3.8-pro',
          tokensIn: 425,
          tokensOut: 10,
          tokensCached: 25,
        },
      },
      {
        kind: 'turn.failed',
        turnId: 't2',
        attrs: {
          stopReason: 'error',
          durationMs: 850,
          costUsd: 0.04,
        },
      },
    ])
    expect(turnTwoResult.terminal).toBeTruthy()
  })

  it('takes the usage of the result only when no step had any', () => {
    const result = (usage: object) =>
      createAgyStreamParser({ cwd: '/repo', now: () => NOW_MS }).push(
        JSON.stringify({ event: 'result', result: { status: 'x', usage } })
      )
    const alone = result({
      input_tokens: 100,
      output_tokens: 20,
      thinking_tokens: 15,
      cache_read_tokens: 50,
      total_tokens: 120,
    })
    expect(alone.harnessTotalTokens).toBeUndefined()
    expect(alone.usage).toMatchObject({
      id: 'run',
      grain: 'session-total',
      inputTokens: 150,
      cachedInputTokens: 50,
      outputTokens: 20,
      reasoningTokens: 15,
    })
    // A run that failed to sign in reports zeros, which is no usage.
    expect(
      result({ input_tokens: 0, output_tokens: 0, cache_read_tokens: 0 }).usage
    ).toBeUndefined()
  })

  it('sanitizes tool paths, derives activity categories, and handles tool failure states without leaking payloads', () => {
    const parser = createAgyStreamParser({ cwd: '/repo', now: () => NOW_MS })
    parser.push(
      JSON.stringify({
        event: 'init',
        conversation_id: 'conv-tools',
        init: { model: 'gemini-3.8-flash' },
      })
    )

    const editStart = parser.push(
      JSON.stringify({
        event: 'step_update',
        step_update: {
          step_index: 1,
          state: 'ACTIVE',
          step_type: 'tool',
          tool_name: 'replace_file_content',
          tool_info: {
            parameters: {
              TargetFile: '/repo/src/app.ts',
              ReplacementContent: 'secret code',
            },
          },
        },
      })
    )
    expect(editStart.taps[1]).toMatchObject({
      kind: 'tool.started',
      itemId: 'step-1',
      attrs: {
        toolName: 'replace_file_content',
        commandCategory: 'editing',
        filePaths: ['src/app.ts'],
      },
    })

    const externalRead = parser.push(
      JSON.stringify({
        event: 'step_update',
        step_update: {
          step_index: 2,
          state: 'ACTIVE',
          step_type: 'tool',
          tool_name: 'grep_search',
          tool_info: {
            parameters: {
              Path: '/etc/hosts',
              Query: 'sensitive-pattern',
            },
          },
        },
      })
    )
    expect(externalRead.taps[0]).toMatchObject({
      kind: 'tool.started',
      itemId: 'step-2',
      attrs: {
        toolName: 'grep_search',
        commandCategory: 'searching',
        filePaths: ['hosts'],
      },
    })

    const failedCmd = parser.push(
      JSON.stringify({
        event: 'step_update',
        step_update: {
          step_index: 3,
          state: 'ACTIVE',
          step_type: 'tool',
          tool_name: 'run_command',
          tool_info: {
            parameters: { CommandLine: 'check-secret /secret/token.txt' },
          },
        },
      })
    )
    const failedDone = parser.push(
      JSON.stringify({
        event: 'step_update',
        step_update: {
          step_index: 3,
          state: 'DONE',
          step_type: 'tool',
          tool_name: 'run_command',
          duration_seconds: 0.25,
          tool_info: {
            exit_code: 2,
            output: 'secret-token-value',
          },
        },
      })
    )
    const cancelledDone = parser.push(
      JSON.stringify({
        event: 'step_update',
        step_update: {
          step_index: 2,
          state: 'CANCELLED',
          step_type: 'tool',
          tool_name: 'grep_search',
        },
      })
    )

    expect(failedCmd.taps[0]?.attrs).toEqual({
      toolName: 'run_command',
      commandCategory: 'running',
    })
    expect(failedDone.taps[0]).toMatchObject({
      kind: 'tool.failed',
      itemId: 'step-3',
      attrs: { toolName: 'run_command', status: 'failed', durationMs: 250 },
    })
    expect(cancelledDone.taps[0]).toMatchObject({
      kind: 'tool.failed',
      itemId: 'step-2',
      attrs: { toolName: 'grep_search', status: 'cancelled' },
    })

    const serialized = JSON.stringify([
      editStart,
      externalRead,
      failedCmd,
      failedDone,
    ])
    expect(serialized).not.toContain('secret code')
    expect(serialized).not.toContain('sensitive-pattern')
    expect(serialized).not.toContain('token.txt')
    expect(serialized).not.toContain('secret-token-value')
  })

  it('handles AGY_ERROR quota and non-quota lines plus malformed or huge NDJSON safely', () => {
    const parser = createAgyStreamParser({ cwd: '/repo', now: () => NOW_MS })

    expect(parser.push('')).toEqual({ taps: [], hooks: [] })
    expect(parser.push('not-json')).toEqual({ taps: [], hooks: [] })
    expect(parser.push('[1, 2, 3]')).toEqual({ taps: [], hooks: [] })
    expect(parser.push('null')).toEqual({ taps: [], hooks: [] })

    const unknownEvent = parser.push(
      JSON.stringify({ event: 'debug_trace', conversation_id: 'conv-err' })
    )
    expect(unknownEvent).toEqual({
      taps: [],
      hooks: [],
      nativeSessionId: 'conv-err',
      unknown: true,
    })

    const hugeLine = JSON.stringify({
      event: 'step_update',
      step_update: {
        step_index: 1,
        state: 'ACTIVE',
        step_type: 'agent_response',
        text_delta: 'a'.repeat(1_200_000),
      },
    })
    const hugeRes = parser.push(hugeLine)
    expect(hugeRes.taps.map((t) => t.kind)).toEqual(['turn.started'])
    expect(JSON.stringify(hugeRes)).not.toContain('aaaaaaaa')

    const midTurnQuota = parser.push(
      'AGY_ERROR: {"short_error":"RESOURCE_EXHAUSTED (code 429): Quota resets in 2h15m"}'
    )
    expect(midTurnQuota.taps).toMatchObject([
      {
        kind: 'quota.exhausted',
        nativeSessionId: 'conv-err',
        turnId: 't1',
        attrs: { resetsAt: NOW_S + 2 * 3600 + 15 * 60 },
      },
    ])
    expect(midTurnQuota.terminal).toContain('AGY_ERROR:')

    const nonQuotaError = parser.push(
      'AGY_ERROR: {"short_error":"INTERNAL: network lost"}'
    )
    expect(nonQuotaError.taps).toEqual([])
    expect(nonQuotaError.terminal).toBe(
      'AGY_ERROR: {"short_error":"INTERNAL: network lost"}'
    )
  })
  it('forwards the native update_steps checklist as a hook, and nothing else about tool input', () => {
    const parser = createAgyStreamParser({ cwd: '/repo', now: () => NOW_MS })
    const step = (state: string, index: number) =>
      JSON.stringify({
        event: 'step_update',
        step_update: {
          conversation_id: 'c1',
          step_index: index,
          state,
          step_type: 'tool',
          tool_name: 'update_steps',
          tool_info: {
            name: 'update_steps',
            parameters: {
              steps: [
                { title: 'Read the brief', status: 'done' },
                { title: 'Fix the hook', status: 'in_progress' },
                { title: 'Ship it', status: 'pending' },
              ],
              secret: 'never forwarded',
            },
          },
        },
      })
    parser.push(
      JSON.stringify({ event: 'init', conversation_id: 'c1', init: {} })
    )
    const active = parser.push(step('ACTIVE', 2))
    expect(active.hooks).toEqual([
      expect.objectContaining({
        kind: 'tool',
        toolName: 'update_steps',
        toolInput: {
          steps: [
            { title: 'Read the brief', status: 'done' },
            { title: 'Fix the hook', status: 'in_progress' },
            { title: 'Ship it', status: 'pending' },
          ],
        },
      }),
    ])
    // A checklist that is only ever seen finished still syncs once.
    const doneOnly = parser.push(step('DONE', 3))
    expect(doneOnly.hooks).toHaveLength(1)
    expect(JSON.stringify(doneOnly.hooks)).not.toContain('never forwarded')
    const finished = parser.push(step('DONE', 2))
    expect(finished.hooks).toEqual([])
  })
})
