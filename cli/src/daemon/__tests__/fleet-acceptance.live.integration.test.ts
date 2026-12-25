/**
 * Acceptance cases for live capture: what the daemon can see of a running
 * agent (README: cli/src/daemon/__tests__/acceptance/README.md, rows L1–L7).
 *
 * Each recorded harness fixture is replayed through its real parser and the
 * real tap runner into the real outbox. Real child processes stand in for
 * harnesses and write the fixtures to their output; nothing starts a harness.
 */
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { daemonPaths } from '@876/projects/agent-daemon'
import type { RuntimeEventIngest } from '@876/projects/runtime/envelope'
import type { TapLevel } from '@876/projects/runtime/tap'

import type { HookEvent } from '../../integration/hook-normalize.js'
import { handleHookEvent } from '../../integration/hook-run.js'
import type { HookSessionApi } from '../../integration/hook-client.js'
import { Engine, type EngineOptions } from '../engine.js'
import { LAUNCH_SETTLE_MS } from '../exit-reasons.js'
import { Journal } from '../journal.js'
import type { ObservedProcess, ProcessTable, RawProcess } from '../observer.js'
import { Outbox, type QueuedOp } from '../outbox.js'
import { emptyState } from '../state.js'
import { createAgyStreamParser } from '../taps/agy-stream.js'
import { createTranscriptAttacher } from '../taps/attach.js'
import { createClaudeStreamParser } from '../taps/claude-stream.js'
import { createClaudeTranscriptParser } from '../taps/claude-transcript.js'
import { createCodexRolloutParser } from '../taps/codex-rollout.js'
import { createCodexStreamParser } from '../taps/codex-stream.js'
import { ObserverTokens } from '../taps/observer-tokens.js'
import { TapRunner, type TapSink } from '../taps/runner.js'
import type { StreamParser } from '../taps/types.js'
import type { DelegationApi } from '../delegations.js'

vi.setConfig({ testTimeout: 30_000 })

const HERE = dirname(fileURLToPath(import.meta.url))
const FIXTURES = resolve(HERE, '../taps/__fixtures__')
const fixtureLines = (name: string) =>
  readFileSync(join(FIXTURES, name), 'utf8').trimEnd().split('\n')

let home: string
let cwd: string
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), '876-acceptance-live-'))
  cwd = mkdtempSync(join(tmpdir(), '876-acceptance-live-cwd-'))
})
afterEach(async () => {
  vi.restoreAllMocks()
  await new Promise((r) => setTimeout(r, 300))
  rmSync(home, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  })
  rmSync(cwd, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
})

type Replay = {
  events: RuntimeEventIngest[]
  hooks: HookEvent[]
  kinds: string[]
}
/** Writes lines to a file, tails it once with a real runner and returns what the runner sent. */
async function replay(
  lines: string[],
  parser: StreamParser,
  options: {
    provenance?: 'stream' | 'transcript'
    level?: TapLevel
    harness?: 'claude-code' | 'codex' | 'agy'
    nativeSessionId?: string
  } = {}
): Promise<Replay> {
  const file = join(home, `replay-${Math.random().toString(16).slice(2)}.jsonl`)
  writeFileSync(file, `${lines.join('\n')}\n`)
  const events: RuntimeEventIngest[] = []
  const hooks: HookEvent[] = []
  const sink: TapSink = {
    ensureObserver: async () => ({ observerId: 'obs_1' }),
    enqueue: async (_observerId, batch) => {
      events.push(...batch)
    },
    handleHook: async (_harness, event) => {
      hooks.push(event)
    },
  }
  const runner = new TapRunner({
    executionId: 'exe_1',
    harness: options.harness ?? 'claude-code',
    harnessVersion: '1.0.0',
    organizationId: 'org_1',
    projectId: 'prj_1',
    file,
    cwd: '/repo',
    level: options.level ?? 'tool-metadata',
    provenance: options.provenance ?? 'stream',
    parser,
    sink,
    ...(options.nativeSessionId
      ? { nativeSessionId: options.nativeSessionId }
      : {}),
    homeDir: home,
    now: () => 1_800_000_000_000,
  })
  await runner.stop({ endClass: 'ok', at: 1_800_000_000 })
  return { events, hooks, kinds: events.map((event) => event.kind) }
}

const PARSER_OPTIONS = { cwd: '/repo', now: () => 1_800_000_000 }
const SUITE = [
  {
    fixture: 'claude-stream.jsonl',
    harness: 'claude-code' as const,
    provenance: 'stream' as const,
    parser: () => createClaudeStreamParser(PARSER_OPTIONS),
  },
  {
    fixture: 'codex-exec.jsonl',
    harness: 'codex' as const,
    provenance: 'stream' as const,
    parser: () => createCodexStreamParser(PARSER_OPTIONS),
  },
  {
    fixture: 'agy-stream.jsonl',
    harness: 'agy' as const,
    provenance: 'stream' as const,
    parser: () => createAgyStreamParser(PARSER_OPTIONS),
  },
  {
    fixture: 'claude-transcript.jsonl',
    harness: 'claude-code' as const,
    provenance: 'transcript' as const,
    parser: () => createClaudeTranscriptParser({ cwd: '/repo' }),
  },
  {
    fixture: 'claude-subagent.jsonl',
    harness: 'claude-code' as const,
    provenance: 'transcript' as const,
    parser: () =>
      createClaudeTranscriptParser({
        cwd: '/repo',
        agentId: 'a1b2c3d4',
      } as never),
  },
  {
    fixture: 'codex-rollout.jsonl',
    harness: 'codex' as const,
    provenance: 'transcript' as const,
    parser: () => createCodexRolloutParser({ cwd: '/repo' }),
  },
]

describe('fleet acceptance: live capture', () => {
  describe('L1. every recorded harness fixture replays through its parser and runner into the expected tap-kind sequence', () => {
    it.each(SUITE.map((entry) => [entry.fixture, entry] as const))(
      '%s',
      async (name, entry) => {
        const result = await replay(fixtureLines(name), entry.parser(), {
          provenance: entry.provenance,
          harness: entry.harness,
        })
        // Whatever the harness, the sequence is a well-formed session.
        const kinds = result.kinds
        expect(kinds.length).toBeGreaterThan(0)
        expect(kinds.at(-1)).toBe('session.ended')
        // Every tool that started also ended.
        const opened = kinds.filter((kind) => kind === 'tool.started').length
        const closed = kinds.filter(
          (kind) => kind === 'tool.completed' || kind === 'tool.failed'
        ).length
        expect(closed).toBe(opened)
        expect(kinds).toEqual(SEQUENCES[name])
      }
    )
  })

  it('L2. a delegated Claude worker with two sub-agents shows both as titled children with model and end, and neither ends on its own', async () => {
    const session = '22222222-2222-4222-8222-222222222222'
    const line = (value: unknown) => JSON.stringify(value)
    const agent = (
      id: string,
      description: string,
      type: string,
      model: string
    ) =>
      line({
        type: 'assistant',
        message: {
          id: `msg_${id}`,
          model: 'claude-fable-5-2',
          content: [
            {
              type: 'tool_use',
              id,
              name: 'Agent',
              input: { description, prompt: 'p', subagent_type: type, model },
            },
          ],
          usage: { input_tokens: 10, output_tokens: 5 },
        },
        parent_tool_use_id: null,
        session_id: session,
        timestamp: '2026-11-15T03:20:10.000Z',
      })
    const started = (id: string, description: string, type: string) =>
      line({
        type: 'system',
        subtype: 'task_started',
        task_id: `task_${id}`,
        tool_use_id: id,
        description,
        task_type: 'local_agent',
        subagent_type: type,
        is_backgrounded: false,
        session_id: session,
      })
    const finished = (id: string) =>
      line({
        type: 'user',
        message: {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: id,
              content: 'done',
              is_error: false,
            },
          ],
        },
        parent_tool_use_id: null,
        session_id: session,
      })
    const lines = [
      line({
        type: 'system',
        subtype: 'init',
        cwd: '/repo',
        session_id: session,
        tools: ['Task', 'Agent'],
        mcp_servers: [],
        model: 'claude-fable-5-2',
        permissionMode: 'dontAsk',
      }),
      agent('toolu_a', 'Review the billing module', 'Explore', 'fable'),
      started('toolu_a', 'Review the billing module', 'Explore'),
      agent('toolu_b', 'Check the migration plan', 'Plan', 'sonnet'),
      started('toolu_b', 'Check the migration plan', 'Plan'),
      // Only the first sub-agent finishes: the second is still working.
      finished('toolu_a'),
    ]
    const result = await replay(
      lines,
      createClaudeStreamParser({ ...PARSER_OPTIONS, nativeSessionId: session }),
      { nativeSessionId: session }
    )
    expect(
      result.kinds.filter((kind) => kind === 'subagent.started')
    ).toHaveLength(2)
    expect(
      result.kinds.filter((kind) => kind === 'subagent.completed')
    ).toHaveLength(1)

    // The hooks the runner passes on create the children the live view lists.
    const created: {
      title: string
      parent?: unknown
      identity?: { model?: string }
    }[] = []
    const ended: string[] = []
    const updates: {
      id: string
      identity?: { model?: string }
      title?: string
    }[] = []
    let next = 0
    const api: HookSessionApi = {
      connected: async () => {},
      recover: async () => {},
      start: async (input) => {
        created.push(input as never)
        return { id: `agex_child_${++next}` }
      },
      update: async (id, input) => {
        updates.push({ id, ...(input as object) })
      },
      listWorkers: async () => [],
      unseenNotices: async () => [],
      markNoticesSeen: async () => [],
      isOpen: async () => true,
      end: async (id) => {
        ended.push(id)
      },
    }
    const { writeState } = await import('@876/projects/agent-session-state')
    await writeState(home, session, {
      harness: 'claude-code',
      sessionId: 'agex_worker',
    })
    for (const event of result.hooks)
      await handleHookEvent('claude-code', event, {
        homeDir: home,
        env: {},
        api,
      })

    // Two titled children (Claude sub-agents use their type, never free-text
    // descriptions), each with the model the worker asked for.
    expect(created).toHaveLength(2)
    expect(created.map((child) => child.title)).toEqual([
      'Explore sub-agent',
      'Plan sub-agent',
    ])
    const models = [
      ...created.map((child) => child.identity?.model),
      ...updates.map((update) => update.identity?.model),
    ].filter(Boolean)
    expect(models).toEqual(expect.arrayContaining(['fable', 'sonnet']))
    // Exactly the sub-agent that finished is ended; the other is left open.
    expect(ended).toEqual(['agex_child_1'])
    // Nothing in the daemon ends a sub-agent by timeout: the one-hour rule is
    // the server's and only applies after the parent ends (see the report).
  })

  describe('L3. a Codex worker launched by the daemon shows turns, tool items and token usage within 5 s, and its end shows class and evidence', () => {
    async function runEngine(options: {
      level: TapLevel
      lines: string[]
      harness: 'codex' | 'claude'
      exitCode?: number
      tail?: string
      failedLaunchMs?: number
    }) {
      const paths = daemonPaths(home)
      await mkdir(paths.runs, { recursive: true })
      const delivered: QueuedOp[] = []
      const outbox = new Outbox(
        paths.outbox,
        async (op) => {
          delivered.push(structuredClone(op))
          return { ok: true }
        },
        {
          now: Date.now,
          warn: () => {},
          onError: () => {},
          onDelivered: () => {},
        }
      )
      const hooks: HookEvent[] = []
      const engine = new Engine({
        homeDir: home,
        paths,
        machineId: 'machine_test',
        state: emptyState(),
        journal: new Journal(paths),
        outbox,
        api: () =>
          ({
            session: async () => ({
              children: [],
              currentTask: null,
              note: null,
              lastActivityAt: null,
              processStatus: 'connected',
              endedAt: null,
              state: 'active',
            }),
            wholeSession: async () => ({
              children: [],
              currentTask: null,
              note: null,
              lastActivityAt: null,
              processStatus: 'connected',
              endedAt: null,
              state: 'active',
            }),
            reports: async () => [],
            briefScope: async () => ({ scopePaths: [], forbiddenPaths: [] }),
          }) as never,
        log: () => {},
        timing: {
          pollMs: 20,
          scanMs: 60_000,
          heartbeatMs: 60_000,
          admissionMs: 60_000,
          startupWindowMs: 60_000,
          startupPollMs: 60_000,
          reportWaitMs: 20,
          reportPollMs: 5,
          killGraceMs: 200,
          reportStableMs: 150,
          // The fake workers end in about a second. Under 15 s without a
          // report is a failed launch; these stand in for longer runs.
          failedLaunchMs: options.failedLaunchMs ?? 0,
        },
        readMeminfo: async () => 'MemAvailable: 8388608 kB',
        readPressure: async () => 'some avg10=0.00',
        tap: {
          registerObserver: async () => ({ id: 'rtobs_1' }),
          revokeObserverCredential: async () => {},
          observerTokens: new ObserverTokens(),
          handleHook: async (_harness, event) => {
            hooks.push(event)
          },
          pollMs: 10,
        },
      } as EngineOptions)
      // The child writes each recorded line to its output, like a harness on --json.
      const script =
        `const lines=${JSON.stringify(options.lines)};let i=0;` +
        `const t=setInterval(()=>{if(i<lines.length)process.stdout.write(lines[i++]+'\\n');else{clearInterval(t);` +
        (options.tail
          ? `process.stderr.write(${JSON.stringify(options.tail)}+'\\n');`
          : '') +
        `setTimeout(()=>process.exit(${options.exitCode ?? 0}),50)}},20)`
      const launchedAt = Date.now()
      await engine.launch({
        executionId: 'exe_1',
        command: [process.execPath, '-e', script],
        env: {},
        cwd,
        harness: options.harness,
        tap: {
          harness: options.harness,
          harnessVersion: '1.0.0',
          organizationId: 'org_1',
          projectId: 'prj_1',
          level: options.level,
          ...(options.harness === 'claude'
            ? { nativeSessionId: '11111111-1111-4111-8111-111111111111' }
            : {}),
        },
      })
      await engine.start()
      const firstSeen = { toolAndTokens: null as number | null }
      const deadline = Date.now() + 20_000
      while (
        engine.state.entries['exec:exe_1']?.phase !== 'finalized' &&
        Date.now() < deadline
      ) {
        await outbox.flush()
        const events = delivered
          .filter((op) => op.kind === 'runtime-events')
          .flatMap((op) => (op.body as { events: RuntimeEventIngest[] }).events)
        if (
          firstSeen.toolAndTokens === null &&
          events.some((event) => event.kind === 'tool.started') &&
          events.some(
            (event) => typeof event.safeAttributes?.tokensIn === 'number'
          )
        )
          firstSeen.toolAndTokens = Date.now() - launchedAt
        await new Promise((r) => setTimeout(r, 20))
      }
      await outbox.flush()
      engine.stop()
      await new Promise((r) => setTimeout(r, 600))
      return { delivered, hooks, firstSeen }
    }

    it('shows turns, tools and tokens inside 5 s and ends with a class and its evidence', async () => {
      const all = fixtureLines('codex-exec.jsonl')
      // The first turn of the recorded session, which ends cleanly.
      const firstTurn = all.slice(
        0,
        all.findIndex((line) => line.includes('"turn.completed"')) + 1
      )
      const { delivered, firstSeen } = await runEngine({
        level: 'tool-metadata',
        lines: firstTurn,
        harness: 'codex',
      })
      const events = delivered
        .filter((op) => op.kind === 'runtime-events')
        .flatMap((op) => (op.body as { events: RuntimeEventIngest[] }).events)
      const kinds = new Set(events.map((event) => event.kind))
      for (const kind of [
        'turn.started',
        'tool.started',
        'tool.completed',
        'model.completed',
        'turn.completed',
      ])
        expect(kinds).toContain(kind)
      expect(
        events.some(
          (event) => typeof event.safeAttributes?.tokensIn === 'number'
        )
      ).toBe(true)
      expect(firstSeen.toolAndTokens).not.toBeNull()
      expect(firstSeen.toolAndTokens!).toBeLessThan(5000)
      const ended = events.find((event) => event.kind === 'session.ended')
      expect(ended?.safeAttributes).toMatchObject({ endClass: 'ok' })
      const update = delivered.find(
        (op) =>
          op.kind === 'runtime-update' &&
          (op.body as { runtimeStatus?: string }).runtimeStatus === 'exited'
      )
      expect(update?.body).toMatchObject({ endClass: 'ok' })
      expect(
        String((update?.body as { endNotice?: string }).endNotice)
      ).toMatch(/^876-ended: ok /)
      expect(
        String((update?.body as { endNotice?: string }).endNotice)
      ).toMatch(/evidence: .+\nwork: worktree /)
    })

    it('L6. with liveCapture off no runtime events are produced, but titles, the activity hooks and the end class still are', async () => {
      const { delivered, hooks } = await runEngine({
        level: 'off',
        lines: fixtureLines('claude-stream.jsonl').slice(0, 12),
        harness: 'claude',
      })
      expect(delivered.filter((op) => op.kind === 'runtime-events')).toEqual([])
      // Titles and activity still arrive through the hook path.
      expect(hooks.some((event) => event.kind === 'agent-launch')).toBe(true)
      expect(hooks.some((event) => event.kind === 'tool')).toBe(true)
      // And the end is still classified and delivered.
      const update = delivered.find(
        (op) =>
          op.kind === 'runtime-update' &&
          (op.body as { runtimeStatus?: string }).runtimeStatus === 'exited'
      )
      expect(update?.body).toMatchObject({ endClass: 'ok' })
    })

    it.each(['off', 'lifecycle', 'tool-metadata'] as const)(
      'L7b. %s keeps captured content out of recovery reports and exit notices',
      async (level) => {
        // 3784dbca0 puts the last harness error (the turn.failed message,
        // redacted and capped) into the recovery report for an early non-zero
        // exit. Streamed fixture text, the output tail, and agent messages are
        // not that error: they stay out of the report, the exit notice, and
        // every other delivered field. Usage-limit text stays a classified
        // cause ("quota reached"), not a copied free-text title.
        const canary = 'CANARY_PRIVATE_HARNESS_CONTENT'
        const streamed = 'CANARY_PRIVATE_STREAMED_CONTENT'
        const tail = 'CANARY_PRIVATE_OUTPUT_TAIL'
        const lines = fixtureLines('codex-exec.jsonl')
          .filter((line) => !line.includes('collab_tool_call'))
          .slice(0, 18)
          .map((line) => line.replaceAll('"x"', JSON.stringify(streamed)))
        lines.push(
          JSON.stringify({ type: 'turn.failed', error: { message: canary } })
        )
        const { delivered } = await runEngine({
          level,
          lines,
          harness: 'codex',
          exitCode: 1,
          tail,
        })
        expect(delivered.filter((op) => op.kind === 'report')).toHaveLength(1)
        const exit = delivered.find(
          (op) =>
            op.kind === 'runtime-update' &&
            (op.body as { runtimeStatus?: string }).runtimeStatus === 'exited'
        )
        expect(exit?.body).toMatchObject({ endClass: 'crash', exitCode: 1 })
        const exitBody = exit?.body as {
          endNotice?: string
          endDetail?: string
        }
        expect(exitBody.endNotice).toEqual(expect.any(String))
        expect(exitBody.endNotice).not.toContain(canary)
        expect(exitBody.endNotice).not.toContain(streamed)
        expect(exitBody.endNotice).not.toContain(tail)
        expect(exitBody.endDetail ?? '').not.toContain(canary)
        const report = delivered.find((op) => op.kind === 'report')
        const reportBody = report?.body as {
          title?: string
          bodyMarkdown?: string
        }
        expect(reportBody.title).toContain(canary)
        expect(reportBody.bodyMarkdown).toContain(canary)
        expect(reportBody.bodyMarkdown).not.toContain(streamed)
        expect(reportBody.bodyMarkdown).not.toContain(tail)
        const outsideReport = JSON.stringify(
          delivered.filter((op) => op.kind !== 'report')
        )
        expect(outsideReport).not.toContain(canary)
        expect(outsideReport).not.toContain(streamed)
        expect(JSON.stringify(delivered)).not.toContain(tail)
        expect(JSON.stringify(delivered)).not.toContain(streamed)

        const agent = 'CANARY_PRIVATE_AGENT_MESSAGE'
        const agentLines = fixtureLines('codex-exec.jsonl')
          .filter((line) => !line.includes('collab_tool_call'))
          .slice(0, 18)
          .map((line) => line.replaceAll('"x"', JSON.stringify(agent)))
        agentLines.push(
          JSON.stringify({
            type: 'item.completed',
            item: { type: 'agent_message', text: agent },
          })
        )
        const quiet = await runEngine({
          level,
          lines: agentLines,
          harness: 'codex',
          exitCode: 1,
          tail: `worker note ${agent}`,
        })
        expect(
          quiet.delivered.filter((op) => op.kind === 'report')
        ).toHaveLength(1)
        const quietExit = quiet.delivered.find(
          (op) =>
            op.kind === 'runtime-update' &&
            (op.body as { runtimeStatus?: string }).runtimeStatus === 'exited'
        )
        expect(quietExit?.body).toMatchObject({
          endClass: 'crash',
          exitCode: 1,
        })
        expect(JSON.stringify(quiet.delivered)).not.toContain(agent)

        // The same stream from a worker that ends at once: a failed launch
        // still records its end, and no streamed content.
        const atOnce = await runEngine({
          level,
          lines: agentLines,
          harness: 'codex',
          exitCode: 1,
          failedLaunchMs: LAUNCH_SETTLE_MS,
        })
        const refused = atOnce.delivered.find(
          (op) =>
            op.kind === 'runtime-update' &&
            (op.body as { runtimeStatus?: string }).runtimeStatus ===
              'startup_failed'
        )
        expect(refused?.body).toMatchObject({
          endClass: 'crash',
          endReason: 'startup-failed',
          exitCode: 1,
        })
        expect(
          atOnce.delivered.filter((op) => op.kind === 'report')
        ).toHaveLength(1)
        expect(JSON.stringify(atOnce.delivered)).not.toContain(agent)
      }
    )
  })

  it('L4. a human claude in tmux is shown as observed, with turns and tools from its transcript, and is never signalled', async () => {
    const signals = vi
      .spyOn(process, 'kill')
      .mockImplementation((() => true) as never)
    const claudeDir = join(home, '.claude', 'projects', '-repo')
    mkdirSync(claudeDir, { recursive: true })
    const transcript = join(claudeDir, 'human-session.jsonl')
    const entry = (value: object) => `${JSON.stringify(value)}\n`
    writeFileSync(
      transcript,
      entry({
        type: 'user',
        sessionId: 'human-session',
        isSidechain: false,
        message: { role: 'user', content: 'x' },
        timestamp: new Date().toISOString(),
      })
    )

    const queued: { observerId: string; events: RuntimeEventIngest[] }[] = []
    const registered: Record<string, unknown>[] = []
    const api = {
      organizationId: 'org_1',
      userId: 'usr_1',
      projects: {
        projects: {
          list: async () => ({
            data: { object: 'list', data: [{ id: 'prj_1' }], has_more: false },
            error: null,
          }),
        },
        delivery: {
          repositories: {
            list: async () => ({
              data: {
                object: 'list',
                data: [
                  { id: 'repo_1', url: 'https://github.com/acme/app.git' },
                ],
                has_more: false,
              },
              error: null,
            }),
            listByProject: async () => ({
              data: {
                object: 'list',
                data: [{ repositoryId: 'repo_1' }],
                has_more: false,
              },
              error: null,
            }),
          },
          policy: {
            retrieve: async () => ({
              data: { liveCapture: 'tool-metadata' },
              error: null,
            }),
          },
        },
      },
      launch: {
        registerObserver: async (input: Record<string, unknown>) => {
          registered.push(input)
          return { data: { id: 'obs_1' }, error: null }
        },
        revokeObserverCredential: async () => ({ data: true, error: null }),
      },
    } as unknown as DelegationApi
    const attacher = createTranscriptAttacher({
      homeDir: home,
      outbox: () => ({
        enqueue: async (_key, _executionId, op) => {
          if (op.kind === 'runtime-events') queued.push(op.body)
        },
      }),
      api: () => api,
      observerTokens: new ObserverTokens(),
      handleHook: async () => {},
      resolveRemoteUrl: async () => 'git@github.com:acme/app.git',
      pollMs: 20,
    })
    try {
      const table: ProcessTable = new Map()
      const raw: RawProcess = {
        pid: 424242,
        ppid: 424200,
        pgid: 424242,
        sid: 424200,
        startTime: '1000',
        name: 'claude',
        args: ['claude'],
        cpuSeconds: 0.1,
        cpuPercent: null,
        rssBytes: 1024,
        elapsedSeconds: 60,
        cwd: '/repo',
        env: { HOME: home },
      }
      table.set(raw.pid, raw)
      const process_: ObservedProcess = {
        pid: raw.pid,
        startTime: raw.startTime,
        harness: 'claude',
        parents: [{ pid: 424200, name: 'tmux: server' }],
        cwd: '/repo',
        cpuPercent: null,
        rssRssBytes: undefined,
        rssBytes: raw.rssBytes,
        account: null,
        executionId: null,
        protected: false,
        protectedReason: null,
      } as unknown as ObservedProcess
      await attacher.reconcile({ table, processes: [process_] })
      expect(attacher.activeCount()).toBe(1)
      // The human keeps working: a tool call and a turn end land in the transcript.
      await new Promise((r) => setTimeout(r, 100))
      const append = (value: object) =>
        writeFileSync(
          transcript,
          readFileSync(transcript, 'utf8') + entry(value)
        )
      append({
        type: 'assistant',
        sessionId: 'human-session',
        isSidechain: false,
        message: {
          id: 'msg_1',
          model: 'claude-fable-5-2',
          content: [
            {
              type: 'tool_use',
              id: 'tool_1',
              name: 'Read',
              input: { file_path: '/repo/README.md' },
            },
          ],
          usage: { input_tokens: 40, output_tokens: 12 },
        },
        timestamp: new Date().toISOString(),
      })
      append({
        type: 'system',
        subtype: 'turn_duration',
        sessionId: 'human-session',
        isSidechain: false,
        durationMs: 900,
        timestamp: new Date().toISOString(),
      })
      const deadline = Date.now() + 15_000
      while (
        Date.now() < deadline &&
        !queued.some((batch) =>
          batch.events.some((event) => event.kind === 'tool.started')
        )
      )
        await new Promise((r) => setTimeout(r, 50))
    } finally {
      await attacher.stop()
    }
    const events = queued.flatMap((batch) => batch.events)
    expect(events.some((event) => event.kind === 'tool.started')).toBe(true)
    // Observed: read from the transcript, not owned by a launch.
    expect(
      events.every((event) => event.safeAttributes?.provenance === 'transcript')
    ).toBe(true)
    expect(registered[0]).toMatchObject({
      harnessKey: 'claude-code',
      externalSessionId: 'human-session',
    })
    // The daemon never signalled the human's process, or anything else.
    expect(signals).not.toHaveBeenCalled()
  })

  it('L5. a harness without a transcript stays process-only and is never signalled', async () => {
    const signals = vi.spyOn(process, 'kill').mockImplementation(() => true)
    const api = vi.fn()
    const outbox = vi.fn()
    const raw: RawProcess = {
      pid: 424242,
      ppid: 424200,
      pgid: 424242,
      sid: 424200,
      startTime: '1000',
      name: 'cline',
      args: ['cline'],
      cpuSeconds: 0.1,
      cpuPercent: null,
      rssBytes: 1024,
      elapsedSeconds: 60,
      cwd: '/repo',
      env: { HOME: home },
    }
    const observed: ObservedProcess = {
      pid: raw.pid,
      startTime: raw.startTime,
      harness: 'cline',
      parents: [],
      cwd: raw.cwd,
      cpuPercent: null,
      rssBytes: raw.rssBytes,
      account: null,
      executionId: null,
      protected: false,
      protectedReason: null,
    }
    const attacher = createTranscriptAttacher({ homeDir: home, api, outbox })
    try {
      await attacher.reconcile({
        table: new Map([[raw.pid, raw]]),
        processes: [observed],
      })
      expect(attacher.activeCount()).toBe(0)
      expect(api).not.toHaveBeenCalled()
      expect(outbox).not.toHaveBeenCalled()
      expect(signals).not.toHaveBeenCalled()
    } finally {
      await attacher.stop()
    }
  })

  describe('L7. any tap level: no prompt, assistant text, tool argument, command line or output reaches a runtime event or the outbox', () => {
    // The recorded fixtures carry "x" wherever a harness would carry content.
    // Replace every "x" with a unique canary, so a leak is a literal string match.
    function canaried(lines: string[], fixture: string): string[] {
      let count = 0
      const walk = (value: unknown): unknown => {
        if (value === 'x')
          return `CANARY_${fixture.replace(/\W/g, '_')}_${++count}`
        if (Array.isArray(value)) return value.map(walk)
        if (value && typeof value === 'object')
          return Object.fromEntries(
            Object.entries(value).map(([key, inner]) => [key, walk(inner)])
          )
        return value
      }
      return lines.map((line) => {
        try {
          return JSON.stringify(walk(JSON.parse(line)))
        } catch {
          return line // a harness's plain-text terminal line
        }
      })
    }

    it.each(['lifecycle', 'tool-metadata'] as const)('%s', async (level) => {
      const outboxFile = join(home, `outbox-${level}.jsonl`)
      const outbox = new Outbox(
        outboxFile,
        async () => ({ ok: false, retry: true, message: 'offline' }),
        {
          now: Date.now,
          warn: () => {},
          onError: () => {},
          onDelivered: () => {},
        }
      )
      let total = 0
      for (const entry of SUITE) {
        const lines = canaried(fixtureLines(entry.fixture), entry.fixture)
        expect(lines.join('\n')).toContain('CANARY_')
        const file = join(home, `canary-${level}-${entry.fixture}`)
        writeFileSync(file, `${lines.join('\n')}\n`)
        const sink: TapSink = {
          ensureObserver: async () => ({ observerId: 'obs_1' }),
          enqueue: async (observerId, events) => {
            total += events.length
            await outbox.enqueue(
              `re:${observerId}:${entry.fixture}:${total}`,
              'exe_1',
              { kind: 'runtime-events', body: { observerId, events } }
            )
          },
          handleHook: async () => {},
        }
        const runner = new TapRunner({
          executionId: 'exe_1',
          harness: entry.harness,
          harnessVersion: '1.0.0',
          organizationId: 'org_1',
          projectId: 'prj_1',
          file,
          cwd: '/repo',
          level,
          provenance: entry.provenance,
          parser: entry.parser(),
          sink,
          homeDir: home,
        })
        await runner.stop({ endClass: 'ok', at: 1_800_000_000 })
      }
      expect(total).toBeGreaterThan(0)
      // Every line the outbox wrote to disk, and so everything it would send.
      const onDisk = await readFile(outboxFile, 'utf8')
      expect(onDisk.length).toBeGreaterThan(0)
      let titles = 0
      for (const line of onDisk.trim().split('\n')) {
        const parsed = JSON.parse(line) as {
          body: { events: RuntimeEventIngest[] }
        }
        for (const event of parsed.body.events) {
          const { title, ...attributes } = (event.safeAttributes ??
            {}) as Record<string, unknown>
          // A sub-agent's short title is the one piece of text the view shows, by design.
          if (title !== undefined) {
            expect(event.kind).toBe('subagent.started')
            titles++
          }
          expect(
            JSON.stringify({ ...event, safeAttributes: attributes })
          ).not.toContain('CANARY_')
          // No attribute carries a literal placeholder either.
          expect(JSON.stringify(attributes)).not.toMatch(/":"x"/)
        }
      }
      // Titles are the only place a canary may appear, so every other canary is accounted for.
      expect([...onDisk.matchAll(/CANARY_/g)].length).toBe(titles)
    })
  })
})

// Sequences each recorded fixture produces through its parser and the tap runner.
const SEQUENCES: Record<string, string[]> = {
  'claude-stream.jsonl': [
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
    'session.ended',
  ],
  'codex-exec.jsonl': [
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
    'session.ended',
  ],
  'agy-stream.jsonl': [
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
    'session.ended',
  ],
  'claude-transcript.jsonl': [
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
    'session.ended',
  ],
  'claude-subagent.jsonl': [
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
    'session.ended',
  ],
  'codex-rollout.jsonl': [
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
    'session.ended',
  ],
}
