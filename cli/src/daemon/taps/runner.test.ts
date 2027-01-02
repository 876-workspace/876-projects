import { appendFile, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readState } from '@876/projects/agent-session-state'
import type {
  RuntimeEventIngest,
  RuntimeEventKind,
} from '@876/projects/runtime/envelope'
import type { HookEvent } from '../../integration/hook-normalize.js'
import { createClaudeStreamParser } from './claude-stream.js'
import { TapRunner, type TapRunnerOptions, type TapSink } from './runner.js'
import type { ParsedLine, ParsedTapEvent, StreamParser } from './types.js'

const realSetTimeout = globalThis.setTimeout

async function waitFor(
  predicate: () => boolean | Promise<boolean>
): Promise<void> {
  for (let i = 0; i < 400; i++) {
    if (await predicate()) return
    await new Promise<void>((resolve) => realSetTimeout(resolve, 5))
  }
  throw new Error('Timed out waiting for tap runner I/O')
}

interface SyntheticLineSpec {
  taps?: Array<{
    kind: RuntimeEventKind
    itemId?: string
    toolName?: string
  }>
  hooks?: HookEvent[]
  nativeSessionId?: string
  terminal?: boolean
  unknown?: boolean
}

function makeSyntheticParser(): {
  parser: StreamParser
  getParsedCount: () => number
} {
  let parsedCount = 0
  return {
    getParsedCount: () => parsedCount,
    parser: {
      push(line: string): ParsedLine {
        parsedCount += 1
        const spec = JSON.parse(line) as SyntheticLineSpec
        const at = Math.floor(Date.now() / 1000)
        const taps: ParsedTapEvent[] = (spec.taps ?? []).map((item) => ({
          kind: item.kind,
          at,
          nativeSessionId: spec.nativeSessionId ?? 'native-session',
          ...(item.itemId ? { itemId: item.itemId } : {}),
          attrs: item.toolName ? { toolName: item.toolName } : {},
        }))
        return {
          taps,
          hooks: spec.hooks ?? [],
          ...(spec.nativeSessionId
            ? { nativeSessionId: spec.nativeSessionId }
            : {}),
          ...(spec.terminal ? { terminal: line } : {}),
          ...(spec.unknown ? { unknown: true } : {}),
        }
      },
    },
  }
}

describe('TapRunner', () => {
  const dirs: string[] = []
  const runners: TapRunner[] = []

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'Date',
      ],
    })
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
  })

  afterEach(async () => {
    for (const runner of runners.splice(0)) {
      await runner.stop({ endClass: 'ok', at: Date.now() })
    }
    vi.useRealTimers()
    for (const dir of dirs.splice(0)) {
      await rm(dir, { recursive: true, force: true })
    }
  })

  async function setup(
    overrides: Partial<TapRunnerOptions> & {
      sink?: TapSink
    } = {}
  ) {
    const dir = await mkdtemp(join(tmpdir(), 'tap-runner-'))
    dirs.push(dir)
    const file = overrides.file ?? join(dir, 'stream.jsonl')
    const batches: RuntimeEventIngest[][] = []
    const hookCalls: HookEvent[] = []
    let observerAvailable = true
    const ensureObserver = vi.fn(async () =>
      observerAvailable ? { observerId: 'obs_1' } : null
    )
    const enqueue = vi.fn(
      async (_observerId: string, events: RuntimeEventIngest[]) => {
        batches.push(events)
      }
    )
    const handleHook = vi.fn(async (_harness: string, event: HookEvent) => {
      hookCalls.push(event)
    })
    const sink: TapSink = overrides.sink ?? {
      ensureObserver,
      enqueue,
      handleHook,
    }
    const synthetic = makeSyntheticParser()
    const runner = new TapRunner({
      executionId: 'exec_1',
      harness: 'claude-code',
      harnessVersion: '1.0.0',
      organizationId: 'org_1',
      projectId: 'prj_1',
      file,
      cwd: dir,
      level: 'tool-metadata',
      provenance: 'stream',
      parser: synthetic.parser,
      sink,
      nativeSessionId: 'native_1',
      homeDir: dir,
      ...overrides,
    })
    runners.push(runner)
    return {
      dir,
      file,
      runner,
      batches,
      hookCalls,
      ensureObserver,
      enqueue,
      handleHook,
      getParsedCount: synthetic.getParsedCount,
      setObserverAvailable: (available: boolean) => {
        observerAvailable = available
      },
    }
  }

  it('batches appended lines from two writes into one ordered batch and marks session tapped', async () => {
    const ctx = await setup()
    await writeFile(
      ctx.file,
      `${JSON.stringify({ taps: [{ kind: 'turn.started' }] })}\n`
    )
    ctx.runner.start()

    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => vi.getTimerCount() === 2)
    expect(ctx.batches).toHaveLength(0)

    const tappedState = await readState(ctx.dir, 'native_1')
    expect(tappedState?.tapped).toEqual({
      by: 'stream',
      at: Date.now(),
    })

    await appendFile(
      ctx.file,
      `${JSON.stringify({ taps: [{ kind: 'tool.started', toolName: 'Bash', itemId: 'item_1' }] })}\n`
    )
    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => ctx.getParsedCount() === 2)
    expect(ctx.batches).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(29_000)
    await waitFor(() => ctx.batches.length === 1)

    expect(ctx.ensureObserver).toHaveBeenCalledTimes(1)
    expect(ctx.ensureObserver).toHaveBeenCalledWith('native_1')
    expect(ctx.batches).toHaveLength(1)
    expect(ctx.batches[0]!.map((event) => event.kind)).toEqual([
      'turn.started',
      'tool.started',
    ])
  })

  it('accepts live output lines without a transcript file', async () => {
    const ctx = await setup()

    await ctx.runner.feed(JSON.stringify({ taps: [{ kind: 'turn.started' }] }))
    await ctx.runner.stop({ endClass: 'ok', at: Date.now() })

    expect(ctx.batches.flat()).toContainEqual(
      expect.objectContaining({ kind: 'turn.started' })
    )
  })

  it('registers a new observer for the events after its observer stopped', async () => {
    const ctx = await setup()
    ctx.ensureObserver
      .mockResolvedValueOnce({ observerId: 'obs_1' })
      .mockResolvedValueOnce({ observerId: 'obs_2' })

    await ctx.runner.feed(JSON.stringify({ taps: [{ kind: 'turn.started' }] }))
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(() => ctx.batches.length === 1)
    ctx.runner.forgetObserver()
    await ctx.runner.feed(
      JSON.stringify({ taps: [{ kind: 'turn.completed' }] })
    )
    await ctx.runner.stop({ endClass: 'ok', at: Date.now() })

    expect(ctx.ensureObserver).toHaveBeenCalledTimes(2)
    expect(ctx.enqueue.mock.calls.map(([observerId]) => observerId)).toEqual([
      'obs_1',
      'obs_2',
    ])
  })

  it('produces identical sourceEventIds when re-reading the same bytes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'tap-reread-'))
    dirs.push(dir)
    const file = join(dir, 'claude.jsonl')
    const fixedNow = () => new Date('2026-01-01T00:00:00Z').getTime()
    const line1 = JSON.stringify({
      type: 'system',
      subtype: 'init',
      session_id: 'native_same',
      model: 'claude-sonnet-4-6',
    })
    const line2 = JSON.stringify({
      type: 'assistant',
      session_id: 'native_same',
      message: {
        content: [
          {
            type: 'tool_use',
            id: 'tool_1',
            name: 'Read',
            input: { file_path: join(dir, 'src/a.ts') },
          },
        ],
      },
    })
    await writeFile(file, `${line1}\n${line2}\n`)

    const runOnce = async () => {
      const sent: RuntimeEventIngest[] = []
      const runner = new TapRunner({
        executionId: 'exec_1',
        harness: 'claude-code',
        harnessVersion: null,
        organizationId: 'org_1',
        projectId: null,
        file,
        cwd: dir,
        level: 'tool-metadata',
        provenance: 'stream',
        parser: createClaudeStreamParser({
          cwd: dir,
          nativeSessionId: 'native_same',
          now: fixedNow,
        }),
        sink: {
          ensureObserver: async () => ({ observerId: 'obs_1' }),
          enqueue: async (_id, events) => {
            sent.push(...events)
          },
          handleHook: async () => {},
        },
        nativeSessionId: 'native_same',
        homeDir: dir,
        now: fixedNow,
      })
      await runner.stop({ endClass: 'ok', at: fixedNow() })
      return sent.map((event) => event.sourceEventId)
    }

    const firstIds = await runOnce()
    const secondIds = await runOnce()
    expect(firstIds.length).toBeGreaterThanOrEqual(3)
    expect(secondIds).toEqual(firstIds)
  })

  it('splits 201 events into batches of 200 and 1', async () => {
    const ctx = await setup()
    const lines = Array.from({ length: 201 }, (_, i) =>
      JSON.stringify({
        taps: [
          {
            kind: 'tool.started' as const,
            toolName: 'Read',
            itemId: `i_${i}`,
          },
        ],
      })
    ).join('\n')
    await writeFile(ctx.file, `${lines}\n`)
    ctx.runner.start()

    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => ctx.batches.length >= 1 && vi.getTimerCount() === 2)
    expect(ctx.batches).toHaveLength(1)
    expect(ctx.batches[0]).toHaveLength(200)

    // Once the observer is known, a small batch goes out within a minute.
    await vi.advanceTimersByTimeAsync(58_000)
    expect(ctx.batches).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(2_000)
    await waitFor(() => ctx.batches.length === 2)
    expect(ctx.batches).toHaveLength(2)
    expect(ctx.batches[1]).toHaveLength(1)
  })

  it.each([
    ['claude-code' as const, ['Agent']],
    ['codex' as const, ['Bash', 'Agent']],
  ])(
    'hands the tool calls of %s on only where the mirror does not read them',
    async (harness, expected) => {
      const ctx = await setup({ level: 'off', harness })
      const call = (toolName: string): HookEvent => ({
        kind: 'tool',
        nativeId: 'native_1',
        toolName,
        toolInput: {},
        toolResponse: undefined,
      })
      await writeFile(
        ctx.file,
        JSON.stringify({ hooks: [call('Bash'), call('Agent')] })
      )

      await ctx.runner.stop({ endClass: 'ok', at: Date.now() })

      expect(
        ctx.hookCalls.map((event) => event.kind === 'tool' && event.toolName)
      ).toEqual(expected)
    }
  )

  it('runs handleHook on level off without calling ensureObserver or enqueue', async () => {
    const ctx = await setup({ level: 'off' })
    const hook: HookEvent = {
      kind: 'prompt',
      nativeId: 'native_1',
      prompt: 'hi',
    }
    const terminalLine = JSON.stringify({
      taps: [{ kind: 'turn.completed' }],
      hooks: [hook],
      unknown: true,
      terminal: true,
    })
    await writeFile(
      ctx.file,
      `${JSON.stringify({ unknown: true })}\n${JSON.stringify({ unknown: true })}\n${terminalLine}`
    )

    const result = await ctx.runner.stop({ endClass: 'ok', at: Date.now() })
    expect(result.terminal).toBe(terminalLine)
    expect(ctx.handleHook).toHaveBeenCalledWith('claude-code', hook)
    expect(ctx.ensureObserver).not.toHaveBeenCalled()
    expect(ctx.enqueue).not.toHaveBeenCalled()
  })

  it('switches to lifecycle and emits one volume-cap warning above 5,000 events per 24h', async () => {
    const ctx = await setup()
    const tenTools = Array.from({ length: 10 }, (_, idx) => ({
      kind: 'tool.started' as const,
      toolName: 'Bash',
      itemId: `b_${idx}`,
    }))
    const burst = Array.from({ length: 500 }, () =>
      JSON.stringify({ taps: tenTools })
    ).join('\n')
    const extraTool = JSON.stringify({
      taps: [{ kind: 'tool.started', toolName: 'Bash', itemId: 'over_1' }],
    })
    const postCapToolAndTurn = JSON.stringify({
      taps: [
        { kind: 'tool.started', toolName: 'Bash', itemId: 'over_2' },
        { kind: 'turn.completed' },
      ],
    })
    await writeFile(ctx.file, `${burst}\n${extraTool}\n${postCapToolAndTurn}\n`)

    await ctx.runner.stop({ endClass: 'ok', at: Date.now() })
    const all = ctx.batches.flat()
    const warnings = all.filter((event) => event.kind === 'observer.warning')
    expect(warnings).toHaveLength(1)
    expect(warnings[0]!.safeAttributes).toMatchObject({
      stopReason: 'volume-cap',
    })
    const toolEvents = all.filter((event) => event.kind === 'tool.started')
    expect(toolEvents).toHaveLength(5_000)
    expect(all.some((event) => event.kind === 'turn.completed')).toBe(true)
    expect(all.some((event) => event.kind === 'session.ended')).toBe(true)
  })

  it('resets the volume-cap window after 24 hours', async () => {
    let currentNowMs = new Date('2026-01-01T00:00:00Z').getTime()
    const ctx = await setup({ now: () => currentNowMs })
    const tenTools = Array.from({ length: 10 }, (_, idx) => ({
      kind: 'tool.started' as const,
      toolName: 'Read',
      itemId: `r_${idx}`,
    }))
    const batch = Array.from({ length: 300 }, () =>
      JSON.stringify({ taps: tenTools })
    ).join('\n')
    await writeFile(ctx.file, `${batch}\n`)
    ctx.runner.start()

    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => ctx.batches.flat().length === 3_000)

    currentNowMs += 24 * 60 * 60 * 1_000 + 1_000
    await appendFile(ctx.file, `${batch}\n`)
    await vi.advanceTimersByTimeAsync(29_000)
    await waitFor(() => ctx.batches.flat().length === 6_000)

    const warnings = ctx.batches
      .flat()
      .filter((event) => event.kind === 'observer.warning')
    expect(warnings).toHaveLength(0)
  })

  it('emits one unknown-format warning after three consecutive unknown lines', async () => {
    const ctx = await setup()
    await writeFile(
      ctx.file,
      [
        JSON.stringify({ unknown: true }),
        JSON.stringify({ unknown: true }),
        JSON.stringify({ taps: [{ kind: 'turn.started' }] }),
        JSON.stringify({ unknown: true }),
        JSON.stringify({ unknown: true }),
        JSON.stringify({ unknown: true }),
        JSON.stringify({ unknown: true }),
        JSON.stringify({ unknown: true }),
        JSON.stringify({ unknown: true }),
      ].join('\n') + '\n'
    )

    await ctx.runner.stop({ endClass: 'ok', at: Date.now() })
    const warnings = ctx.batches
      .flat()
      .filter((event) => event.kind === 'observer.warning')
    expect(warnings).toHaveLength(1)
    expect(warnings[0]!.safeAttributes).toMatchObject({
      stopReason: 'unknown-format',
    })
  })

  it('flushes final incomplete line on stop, returns terminal line, and emits session.ended with endClass', async () => {
    const ctx = await setup({ nativeSessionId: undefined })
    const terminalLine = JSON.stringify({
      nativeSessionId: 'native_codex_1',
      taps: [{ kind: 'turn.failed' }],
      terminal: true,
    })
    await writeFile(ctx.file, terminalLine)

    const result = await ctx.runner.stop({
      endClass: 'quota',
      at: 1_700_000_123_456,
    })
    expect(result).toEqual({ terminal: terminalLine })

    const all = ctx.batches.flat()
    expect(all.map((event) => event.kind)).toEqual([
      'turn.failed',
      'session.ended',
    ])
    const ended = all[1]!
    expect(ended.externalSessionId).toBe('native_codex_1')
    expect(ended.occurredAt).toBe(1_700_000_123)
    expect(ended.safeAttributes).toEqual({
      endClass: 'quota',
      provenance: 'stream',
    })
  })

  it('buffers up to 2,000 events while ensureObserver returns null and drops oldest', async () => {
    const ctx = await setup()
    ctx.setObserverAvailable(false)
    const lines = Array.from({ length: 2_050 }, (_, idx) =>
      JSON.stringify({
        taps: [
          {
            kind: 'tool.started' as const,
            toolName: 'Read',
            itemId: `item_${idx + 1}`,
          },
        ],
      })
    ).join('\n')
    await writeFile(ctx.file, `${lines}\n`)
    ctx.runner.start()

    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(
      () =>
        ctx.getParsedCount() === 2_050 &&
        ctx.ensureObserver.mock.calls.length >= 1
    )
    await new Promise<void>((resolve) => realSetTimeout(resolve, 5))
    expect(ctx.batches).toHaveLength(0)

    ctx.setObserverAvailable(true)
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(() => ctx.batches.flat().length === 2_000)

    const delivered = ctx.batches.flat()
    expect(delivered).toHaveLength(2_000)
    expect(delivered[0]!.nativeItemId).toBe('item_51')
    expect(delivered.at(-1)!.nativeItemId).toBe('item_2050')
  })

  it('swallows missing file errors and handleHook rejections without throwing out of timers', async () => {
    const ctx = await setup()
    ctx.handleHook.mockRejectedValueOnce(new Error('hook boom'))
    ctx.runner.start()

    await vi.advanceTimersByTimeAsync(1_000)
    await new Promise<void>((resolve) => realSetTimeout(resolve, 15))
    await writeFile(
      ctx.file,
      `${JSON.stringify({
        hooks: [{ kind: 'prompt', nativeId: 'native_1', prompt: 'hi' }],
        taps: [{ kind: 'turn.started' }],
      })}\n`
    )
    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => vi.getTimerCount() === 2)

    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(() => ctx.batches.length === 1)
    expect(ctx.handleHook).toHaveBeenCalledTimes(1)
    expect(ctx.batches[0]!.map((event) => event.kind)).toEqual(['turn.started'])
  })

  it('starts reading at initialOffset so prior history is not replayed', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'tap-runner-offset-'))
    dirs.push(dir)
    const file = join(dir, 'transcript.jsonl')
    const prior =
      `${JSON.stringify({ taps: [{ kind: 'session.started' }] })}\n` +
      `${JSON.stringify({ taps: [{ kind: 'tool.started', attrs: { toolName: 'PriorTool' } }] })}\n`
    await writeFile(file, prior)
    const ctx = await setup({
      file,
      provenance: 'transcript',
      initialOffset: Buffer.byteLength(prior, 'utf8'),
    })

    ctx.runner.start()
    await vi.advanceTimersByTimeAsync(1_000)
    await new Promise<void>((resolve) => realSetTimeout(resolve, 15))
    expect(ctx.getParsedCount()).toBe(0)

    const appended = `${JSON.stringify({ taps: [{ kind: 'turn.started' }] })}\n`
    await writeFile(file, `${prior}${appended}`)
    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => ctx.getParsedCount() === 1 && vi.getTimerCount() === 2)
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(() => ctx.batches.length === 1)

    expect(ctx.batches[0]!.map((event) => event.kind)).toEqual(['turn.started'])
  })

  it('invokes and awaits onModelTurnSucceeded only on real model completion or turn completion, never on synthetic errors', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'tap-model-turn-'))
    dirs.push(dir)
    const file = join(dir, 'claude.jsonl')
    const onModelTurnSucceeded = vi.fn(async () => {})
    const initLine = JSON.stringify({
      type: 'system',
      subtype: 'init',
      session_id: 'native_synth',
      model: 'claude-bogus',
    })
    const syntheticErrorAssistant = JSON.stringify({
      type: 'assistant',
      session_id: 'native_synth',
      message: {
        id: 'msg_synth',
        model: '<synthetic>',
        usage: { input_tokens: 0, output_tokens: 0 },
        content: [{ type: 'text', text: 'model not found' }],
      },
    })
    const errorResult = JSON.stringify({
      type: 'result',
      subtype: 'error_during_execution',
      is_error: true,
      result: 'There is an issue with the selected model',
      session_id: 'native_synth',
    })
    await writeFile(
      file,
      `${initLine}\n${syntheticErrorAssistant}\n${errorResult}\n`
    )

    const failedRunner = new TapRunner({
      executionId: 'exec_fail',
      harness: 'claude-code',
      harnessVersion: '2.1.330',
      organizationId: 'org_1',
      projectId: 'prj_1',
      file,
      cwd: dir,
      level: 'off',
      provenance: 'stream',
      parser: createClaudeStreamParser({
        cwd: dir,
        nativeSessionId: 'native_synth',
      }),
      sink: {
        ensureObserver: async () => ({ observerId: 'obs_1' }),
        enqueue: async () => {},
        handleHook: async () => {},
        onModelTurnSucceeded,
      },
      nativeSessionId: 'native_synth',
      homeDir: dir,
    })
    await failedRunner.stop({ endClass: 'crash', at: Date.now() })
    expect(onModelTurnSucceeded).not.toHaveBeenCalled()

    const realFile = join(dir, 'claude-ok.jsonl')
    const realAssistant = JSON.stringify({
      type: 'assistant',
      session_id: 'native_real',
      message: {
        id: 'msg_real',
        model: 'claude-sonnet-5-5',
        usage: { input_tokens: 120, output_tokens: 45 },
        content: [{ type: 'text', text: 'ok' }],
      },
    })
    await writeFile(realFile, `${initLine}\n${realAssistant}\n`)
    const okRunner = new TapRunner({
      executionId: 'exec_ok',
      harness: 'claude-code',
      harnessVersion: '2.1.330',
      organizationId: 'org_1',
      projectId: 'prj_1',
      file: realFile,
      cwd: dir,
      level: 'off',
      provenance: 'stream',
      parser: createClaudeStreamParser({
        cwd: dir,
        nativeSessionId: 'native_real',
      }),
      sink: {
        ensureObserver: async () => ({ observerId: 'obs_2' }),
        enqueue: async () => {},
        handleHook: async () => {},
        onModelTurnSucceeded,
      },
      nativeSessionId: 'native_real',
      homeDir: dir,
    })
    await okRunner.stop({ endClass: 'ok', at: Date.now() })
    expect(onModelTurnSucceeded).toHaveBeenCalledTimes(1)
  })

  it('invokes onActivity for work events and onQuotaExhausted for quota events without treating quota as activity', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'tap-quota-activity-'))
    dirs.push(dir)
    const file = join(dir, 'claude-quota.jsonl')
    const onActivity = vi.fn()
    const onQuotaExhausted = vi.fn(async () => {})
    const initLine = JSON.stringify({
      type: 'system',
      subtype: 'init',
      session_id: 'native_q',
      model: 'claude-sonnet-5-5',
    })
    const quotaLine = JSON.stringify({
      type: 'rate_limit_event',
      rate_limit_info: { status: 'rejected', resetsAt: 1800003600 },
      session_id: 'native_q',
    })
    await writeFile(file, `${initLine}\n${quotaLine}\n`)

    const runner = new TapRunner({
      executionId: 'exec_quota',
      harness: 'claude-code',
      harnessVersion: '2.1.330',
      organizationId: 'org_1',
      projectId: 'prj_1',
      file,
      cwd: dir,
      level: 'lifecycle',
      provenance: 'stream',
      parser: createClaudeStreamParser({
        cwd: dir,
        nativeSessionId: 'native_q',
      }),
      sink: {
        ensureObserver: async () => ({ observerId: 'obs_q' }),
        enqueue: async () => {},
        handleHook: async () => {},
        onActivity,
        onQuotaExhausted,
      },
      nativeSessionId: 'native_q',
      homeDir: dir,
    })

    await runner.stop({ endClass: 'quota', at: Date.now() })
    expect(onActivity).toHaveBeenCalledTimes(1)
    expect(onQuotaExhausted).toHaveBeenCalledTimes(1)
    expect(onQuotaExhausted).toHaveBeenCalledWith(
      expect.objectContaining({ resetsAt: 1800003600 })
    )
  })

  it('hands on the token total of the last result line', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'tap-total-'))
    dirs.push(dir)
    const file = join(dir, 'claude-total.jsonl')
    const result = (outputTokens: number) =>
      JSON.stringify({
        type: 'result',
        subtype: 'success',
        session_id: 'native_t',
        modelUsage: {
          'claude-opus-5-5': { inputTokens: 1, outputTokens },
        },
      })
    await writeFile(file, `${result(10)}\n${result(25)}\n`)
    const onHarnessTotal = vi.fn()
    const runner = new TapRunner({
      executionId: 'exec_total',
      harness: 'claude-code',
      harnessVersion: null,
      organizationId: 'org_1',
      projectId: 'prj_1',
      file,
      cwd: dir,
      level: 'lifecycle',
      provenance: 'stream',
      parser: createClaudeStreamParser({ cwd: dir }),
      sink: {
        ensureObserver: async () => null,
        enqueue: async () => {},
        handleHook: async () => {},
        onHarnessTotal,
      },
      homeDir: dir,
    })
    await runner.stop({ endClass: 'ok', at: Date.now() })
    expect(onHarnessTotal).toHaveBeenLastCalledWith(26)
  })
})
