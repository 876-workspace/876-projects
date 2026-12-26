import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { deriveToolActivity } from '../../integration/hook-activity.js'
import { mapNativeTodos } from '../../integration/hook-normalize.js'
import { createCodexStreamParser } from './codex-stream.js'
import type { ParsedLine, ParsedTapEvent } from './types.js'

const FIXTURE_LINES = readFileSync(
  new URL('./__fixtures__/codex-exec.jsonl', import.meta.url),
  'utf8'
)
  .trimEnd()
  .split('\n')

function parseAll(
  lines: string[],
  options = { cwd: '/repo', now: () => 1_794_712_920 }
): {
  results: ParsedLine[]
  taps: ParsedTapEvent[]
} {
  const parser = createCodexStreamParser(options)
  const results = lines.map((line) => parser.push(line))
  return {
    results,
    taps: results.flatMap((result) => result.taps),
  }
}

describe('createCodexStreamParser', () => {
  it('maps the full codex-exec fixture into the expected tap sequence', () => {
    const { results, taps } = parseAll(FIXTURE_LINES)

    expect(taps.map((tap) => tap.kind)).toEqual([
      'session.started',
      'turn.started',
      'tool.started',
      'tool.completed',
      'tool.started',
      'tool.failed',
      'tool.started',
      'tool.completed',
      'tool.started',
      'tool.completed',
      'subagent.started',
      'subagent.completed',
      'model.completed',
      'turn.completed',
      'turn.started',
      'quota.exhausted',
      'turn.failed',
    ])

    expect(results[0]?.nativeSessionId).toBe(
      '019a0000-0000-7000-8000-000000000001'
    )
    expect(results[0]?.hooks).toEqual([
      {
        kind: 'session-start',
        nativeId: '019a0000-0000-7000-8000-000000000001',
      },
    ])
    expect(
      results.slice(1).every((result) => result.nativeSessionId === undefined)
    ).toBe(true)

    // Reasoning (lines 3-4) and agent_message (lines 18-19) emit nothing.
    for (const silentIndex of [2, 3, 17, 18]) {
      expect(results[silentIndex]).toEqual({ taps: [], hooks: [] })
    }

    expect(results[21]?.terminal).toBe(FIXTURE_LINES[21])
    expect(results[22]?.terminal).toBe(FIXTURE_LINES[22])
  })

  it('maps command, file_change, mcp, collab, and usage attributes accurately', () => {
    const { taps } = parseAll(FIXTURE_LINES)

    expect(taps[2]).toEqual({
      kind: 'tool.started',
      at: 1_794_712_920,
      nativeSessionId: '019a0000-0000-7000-8000-000000000001',
      turnId: 't1',
      itemId: 'item_2',
      attrs: { toolName: 'shell', commandCategory: 'running' },
    })
    expect(taps[5]).toEqual({
      kind: 'tool.failed',
      at: 1_794_712_920,
      nativeSessionId: '019a0000-0000-7000-8000-000000000001',
      turnId: 't1',
      itemId: 'item_3',
      attrs: { toolName: 'shell', status: 'failed' },
    })
    expect(taps[6]).toEqual({
      kind: 'tool.started',
      at: 1_794_712_920,
      nativeSessionId: '019a0000-0000-7000-8000-000000000001',
      turnId: 't1',
      itemId: 'item_4',
      attrs: {
        toolName: 'apply_patch',
        commandCategory: 'editing',
        filePaths: ['cli/src/index.ts', 'cli/src/other.ts'],
      },
    })
    expect(taps[8]).toEqual({
      kind: 'tool.started',
      at: 1_794_712_920,
      nativeSessionId: '019a0000-0000-7000-8000-000000000001',
      turnId: 't1',
      itemId: 'item_5',
      attrs: { toolName: '876.projects_read' },
    })
    expect(taps[10]).toEqual({
      kind: 'subagent.started',
      at: 1_794_712_920,
      nativeSessionId: '019a0000-0000-7000-8000-000000000001',
      nativeAgentId: 'item_7',
      turnId: 't1',
      attrs: {},
    })
    expect(taps[11]).toEqual({
      kind: 'subagent.completed',
      at: 1_794_712_920,
      nativeSessionId: '019a0000-0000-7000-8000-000000000001',
      nativeAgentId: 'item_7',
      turnId: 't1',
      attrs: { status: 'completed' },
    })
    expect(taps[12]).toEqual({
      kind: 'model.completed',
      at: 1_794_712_920,
      nativeSessionId: '019a0000-0000-7000-8000-000000000001',
      turnId: 't1',
      attrs: { tokensIn: 1500, tokensOut: 180, tokensCached: 600 },
    })
    expect(taps[13]).toEqual({
      kind: 'turn.completed',
      at: 1_794_712_920,
      nativeSessionId: '019a0000-0000-7000-8000-000000000001',
      turnId: 't1',
      attrs: {},
    })
    expect(taps[15]).toEqual({
      kind: 'quota.exhausted',
      at: 1_794_712_920,
      nativeSessionId: '019a0000-0000-7000-8000-000000000001',
      turnId: 't2',
      attrs: {},
    })
    expect(taps[16]).toEqual({
      kind: 'turn.failed',
      at: 1_794_712_920,
      nativeSessionId: '019a0000-0000-7000-8000-000000000001',
      turnId: 't2',
      attrs: {},
    })
  })

  it('marks the first open item of a recorded todo_list as current', () => {
    const parser = createCodexStreamParser({ cwd: '/repo', now: () => 5000 })
    const lines = FIXTURE_LINES.filter((line) => line.includes('"todo_list"'))

    const statuses = lines.map((line) => {
      const hook = parser.push(line).hooks[0]
      if (hook?.kind !== 'tool') throw new Error('Expected a todo hook')
      const { plan } = hook.toolInput as { plan: { status: string }[] }
      return plan.map((item) => item.status)
    })

    expect(statuses).toEqual([
      ['in_progress', 'pending'],
      ['completed', 'in_progress'],
      ['completed', 'completed'],
    ])
  })

  it('converts todo_list updates into update_plan hooks with mapped statuses', () => {
    const parser = createCodexStreamParser({
      cwd: '/repo',
      nativeSessionId: 'thread-todos',
      now: () => 5000,
    })

    const started = parser.push(
      JSON.stringify({
        type: 'item.started',
        item: {
          id: 'todo_1',
          type: 'todo_list',
          items: [
            { text: 'Inspect source', completed: true },
            { text: 'Write tests', completed: false },
          ],
        },
      })
    )
    const updated = parser.push(
      JSON.stringify({
        type: 'item.updated',
        item: {
          id: 'todo_1',
          type: 'todo_list',
          items: [
            { text: 'Inspect source', completed: true },
            { text: 'Write tests', status: 'in_progress', completed: false },
          ],
        },
      })
    )

    expect(started.taps).toEqual([])
    expect(updated.taps).toEqual([])

    const hook = updated.hooks[0]
    if (!hook || hook.kind !== 'tool') {
      throw new Error('Expected update_plan tool hook')
    }
    expect(hook).toEqual({
      kind: 'tool',
      nativeId: 'thread-todos',
      toolName: 'update_plan',
      toolInput: {
        plan: [
          { step: 'Inspect source', status: 'completed' },
          { step: 'Write tests', status: 'in_progress' },
        ],
      },
      toolResponse: undefined,
      toolUseId: 'todo_1',
    })
    expect(mapNativeTodos(hook.toolName, hook.toolInput)).toEqual([
      { title: 'Inspect source', status: 'done' },
      { title: 'Write tests', status: 'in_progress' },
    ])
  })

  it('derives program categories and basename edits without exposing private inputs', () => {
    const parser = createCodexStreamParser({
      cwd: '/repo',
      nativeSessionId: 'thread-privacy',
      now: () => 6000,
    })

    const reasoning = parser.push(
      JSON.stringify({
        type: 'item.started',
        item: {
          id: 'r1',
          type: 'reasoning',
          text: 'private reasoning content',
        },
      })
    )
    const command = parser.push(
      JSON.stringify({
        type: 'item.started',
        item: {
          id: 'c1',
          type: 'command_execution',
          command:
            'pnpm vitest run src/private.test.ts sk_live_12345678901234567890',
        },
      })
    )
    const edit = parser.push(
      JSON.stringify({
        type: 'item.started',
        item: {
          id: 'f1',
          type: 'file_change',
          changes: [
            { path: '/workspace/project/private/secret.ts', kind: 'update' },
          ],
        },
      })
    )
    const message = parser.push(
      JSON.stringify({
        type: 'item.completed',
        item: {
          id: 'm1',
          type: 'agent_message',
          text: 'customer private data',
        },
      })
    )

    expect(reasoning).toEqual({ taps: [], hooks: [] })
    expect(message).toEqual({ taps: [], hooks: [] })

    expect(command.taps[0]?.attrs).toEqual({
      toolName: 'shell',
      commandCategory: 'running',
    })
    expect(edit.taps[0]?.attrs).toEqual({
      toolName: 'apply_patch',
      commandCategory: 'editing',
      filePaths: ['secret.ts'],
    })

    const cmdHook = command.hooks[0]
    const editHook = edit.hooks[0]
    if (
      !cmdHook ||
      cmdHook.kind !== 'tool' ||
      !editHook ||
      editHook.kind !== 'tool'
    ) {
      throw new Error('Expected tool hooks for command and file_change')
    }
    const derivedCmd = deriveToolActivity(cmdHook.toolName, cmdHook.toolInput)
    const derivedEdit = deriveToolActivity(
      editHook.toolName,
      editHook.toolInput
    )
    expect(derivedCmd).toEqual({
      text: 'Running a package script',
      kind: 'running',
    })
    expect(derivedEdit).toEqual({
      text: 'Editing secret.ts',
      kind: 'editing',
    })

    const serialized = JSON.stringify([
      command.taps,
      edit.taps,
      derivedCmd,
      derivedEdit,
    ])
    for (const privateValue of [
      'private reasoning content',
      'vitest run',
      'workspace/project',
      'customer private data',
      'sk_live_',
    ]) {
      expect(serialized).not.toContain(privateValue)
    }
  })

  it('marks non-zero exit codes or mcp errors as tool.failed and keeps non-quota errors out of quota.exhausted', () => {
    const parser = createCodexStreamParser({
      cwd: '/repo',
      nativeSessionId: 'thread-err',
      now: () => 7000,
    })

    parser.push(JSON.stringify({ type: 'turn.started' }))
    parser.push(
      JSON.stringify({
        type: 'item.started',
        item: { id: 'cmd_nz', type: 'command_execution', command: 'false' },
      })
    )
    const cmdDone = parser.push(
      JSON.stringify({
        type: 'item.completed',
        item: { id: 'cmd_nz', type: 'command_execution', exit_code: 2 },
      })
    )
    parser.push(
      JSON.stringify({
        type: 'item.started',
        item: {
          id: 'mcp_err',
          type: 'mcp_tool_call',
          server: '876',
          tool: 'ping',
        },
      })
    )
    const mcpDone = parser.push(
      JSON.stringify({
        type: 'item.completed',
        item: {
          id: 'mcp_err',
          type: 'mcp_tool_call',
          server: '876',
          tool: 'ping',
          error: { message: 'boom' },
        },
      })
    )
    const netError = parser.push(
      JSON.stringify({ type: 'error', message: 'stream disconnected' })
    )

    expect(cmdDone.taps[0]).toMatchObject({
      kind: 'tool.failed',
      itemId: 'cmd_nz',
      attrs: { toolName: 'shell', status: 'failed' },
    })
    expect(mcpDone.taps[0]).toMatchObject({
      kind: 'tool.failed',
      itemId: 'mcp_err',
      attrs: { toolName: '876.ping', status: 'failed' },
    })
    expect(netError).toEqual({
      taps: [],
      hooks: [],
      terminal: JSON.stringify({
        type: 'error',
        message: 'stream disconnected',
      }),
    })
  })

  it('ignores invalid json and flags unknown event types', () => {
    const parser = createCodexStreamParser({ cwd: '/repo', now: () => 8000 })

    expect(parser.push('')).toEqual({ taps: [], hooks: [] })
    expect(parser.push('not-json')).toEqual({ taps: [], hooks: [] })
    expect(parser.push('null')).toEqual({ taps: [], hooks: [] })
    expect(parser.push(JSON.stringify({ type: 'future.event' }))).toEqual({
      taps: [],
      hooks: [],
      unknown: true,
    })
  })
})
