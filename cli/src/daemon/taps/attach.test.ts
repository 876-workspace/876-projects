import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { writeState } from '@876/projects/agent-session-state'
import type { RuntimeEventIngest } from '@876/projects/runtime/envelope'

import type { DelegationApi } from '../delegations.js'
import type { ObservedProcess, ProcessTable, RawProcess } from '../observer.js'
import { ObserverTokens } from './observer-tokens.js'
import { createTranscriptAttacher, type TranscriptAttacher } from './attach.js'

const realSetTimeout = globalThis.setTimeout
const BASE_NOW = Date.UTC(2026, 10, 15, 4, 0, 0)

async function waitFor(predicate: () => boolean): Promise<void> {
  for (let i = 0; i < 400; i += 1) {
    if (predicate()) return
    await new Promise<void>((resolve) => realSetTimeout(resolve, 5))
  }
  throw new Error('Timed out waiting for transcript attacher I/O')
}

interface MockHarnessInput {
  pid: number
  ppid?: number
  startTime?: string
  harness: string
  cwd?: string | null
  elapsedSeconds?: number | null
  executionId?: string | null
  protectedReason?: string | null
  parents?: Array<{ pid: number; name: string }>
  name?: string
  args?: string[]
  env?: RawProcess['env']
}

function addProc(
  table: ProcessTable,
  processes: ObservedProcess[],
  input: MockHarnessInput
): ObservedProcess {
  const startTime = input.startTime ?? '1000'
  const raw: RawProcess = {
    pid: input.pid,
    ppid: input.ppid ?? 1,
    startTime,
    name: input.name ?? input.harness,
    args: input.args ?? [input.harness],
    cpuSeconds: 0.1,
    cpuPercent: null,
    rssBytes: 1024,
    elapsedSeconds:
      input.elapsedSeconds === undefined ? 10 : input.elapsedSeconds,
    cwd: input.cwd === undefined ? '/repo' : input.cwd,
    env: input.env ?? {},
  }
  table.set(raw.pid, raw)

  const observed: ObservedProcess = {
    pid: raw.pid,
    startTime,
    harness: input.harness,
    parents: input.parents ?? [],
    cwd: raw.cwd,
    cpuPercent: null,
    rssBytes: raw.rssBytes,
    account: null,
    executionId: input.executionId ?? raw.env.PROJECTS_EXECUTION_ID ?? null,
    protected: Boolean(input.protectedReason),
    protectedReason: input.protectedReason ?? null,
  }
  processes.push(observed)
  return observed
}

function makeFakeApi(overrides?: {
  liveCapture?: string | null
  policyError?: boolean
  repositories?: Array<{ id: string; url: string | null }>
  projectLinks?: Record<string, string[]>
}) {
  const registered: Array<Record<string, unknown>> = []
  const revoked: string[] = []
  let obsSeq = 0

  const repos = overrides?.repositories ?? []
  const projectLinks = overrides?.projectLinks ?? {}
  const projectIds = Object.keys(projectLinks)

  const api: DelegationApi = {
    organizationId: 'org_1',
    userId: 'usr_1',
    projects: {
      projects: {
        list: vi.fn(async () => ({
          data: {
            object: 'list' as const,
            data: projectIds.map((id) => ({ id })),
            has_more: false,
          },
          error: null,
        })),
      },
      delivery: {
        repositories: {
          list: vi.fn(async () => ({
            data: { object: 'list' as const, data: repos, has_more: false },
            error: null,
          })),
          listByProject: vi.fn(async (_org: string, projectId: string) => ({
            data: {
              object: 'list' as const,
              data: (projectLinks[projectId] ?? []).map((repositoryId) => ({
                repositoryId,
              })),
              has_more: false,
            },
            error: null,
          })),
        },
        policy: {
          retrieve: vi.fn(async () => {
            if (overrides?.policyError) {
              return { data: null, error: { message: 'denied' } }
            }
            return {
              data:
                overrides?.liveCapture === null
                  ? null
                  : { liveCapture: overrides?.liveCapture ?? 'tool-metadata' },
              error: null,
            }
          }),
        },
      },
    } as unknown as DelegationApi['projects'],
    launch: {
      registerObserver: vi.fn(async (input) => {
        registered.push(input as unknown as Record<string, unknown>)
        obsSeq += 1
        return { data: { id: `obs_${obsSeq}` }, error: null }
      }),
      revokeObserverCredential: vi.fn(async (id: string) => {
        revoked.push(id)
        return { data: true, error: null }
      }),
    } as unknown as DelegationApi['launch'],
  }

  return { api, registered, revoked }
}

describe('transcript attacher', () => {
  const dirs: string[] = []
  const activeAttachers: TranscriptAttacher[] = []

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
    vi.setSystemTime(BASE_NOW)
  })

  afterEach(async () => {
    for (const attacher of activeAttachers.splice(0)) {
      await attacher.stop()
    }
    vi.useRealTimers()
    for (const dir of dirs.splice(0)) {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('starts Claude tailing at EOF without replay, emits appended events as transcript provenance, and stops on exit', async () => {
    const home = await mkdtemp(join(tmpdir(), 'attach-claude-'))
    dirs.push(home)
    const claudeDir = join(home, '.claude', 'projects', '-repo')
    await mkdir(claudeDir, { recursive: true })

    const priorFile = join(claudeDir, 'prior-session.jsonl')
    const activeFile = join(claudeDir, 'active-session.jsonl')
    const priorContent = `${JSON.stringify({
      type: 'assistant',
      sessionId: 'active-session',
      isSidechain: false,
      message: {
        id: 'msg_prior',
        model: 'claude-fable-5-2',
        content: [
          {
            type: 'tool_use',
            id: 'tool_prior',
            name: 'Edit',
            input: { file_path: '/repo/prior.ts' },
          },
        ],
        usage: { input_tokens: 10, output_tokens: 5 },
      },
      timestamp: '2026-11-15T03:59:00.000Z',
    })}\n`

    await writeFile(priorFile, '{"type":"user","sessionId":"prior-session"}\n')
    await utimes(
      priorFile,
      (BASE_NOW - 30_000) / 1000,
      (BASE_NOW - 30_000) / 1000
    )

    await writeFile(activeFile, priorContent)
    await utimes(
      activeFile,
      (BASE_NOW - 2_000) / 1000,
      (BASE_NOW - 2_000) / 1000
    )

    const queued: Array<{
      key: string
      executionId: string
      observerId: string
      events: RuntimeEventIngest[]
    }> = []
    const hookEvents: unknown[] = []
    const { api, registered, revoked } = makeFakeApi({
      liveCapture: 'tool-metadata',
      repositories: [{ id: 'repo_1', url: 'https://github.com/acme/app.git' }],
      projectLinks: { prj_1: ['repo_1'] },
    })
    const tokens = new ObserverTokens()
    tokens.set('obs_1', {
      id: 'cred_1',
      token: 'tok',
      expiresAt: BASE_NOW + 60_000,
    })

    const attacher = createTranscriptAttacher({
      homeDir: home,
      outbox: () => ({
        enqueue: async (key, executionId, op) => {
          if (op.kind === 'runtime-events') {
            queued.push({
              key,
              executionId,
              observerId: op.body.observerId,
              events: op.body.events,
            })
          }
        },
      }),
      api: () => api,
      observerTokens: tokens,
      handleHook: async (_harness, event) => {
        hookEvents.push(event)
      },
      resolveRemoteUrl: async () => 'git@github.com:acme/app.git',
      now: () => BASE_NOW,
    })
    activeAttachers.push(attacher)

    const table: ProcessTable = new Map()
    const processes: ObservedProcess[] = []
    addProc(table, processes, {
      pid: 101,
      harness: 'claude',
      cwd: '/repo',
      elapsedSeconds: 10,
      env: { HOME: home },
    })

    await attacher.reconcile({ table, processes })
    expect(attacher.activeCount()).toBe(1)

    await vi.advanceTimersByTimeAsync(1_000)
    await new Promise<void>((resolve) => realSetTimeout(resolve, 15))
    expect(queued).toHaveLength(0)

    const appended =
      `${JSON.stringify({
        type: 'assistant',
        sessionId: 'active-session',
        isSidechain: false,
        message: {
          id: 'msg_live',
          model: 'claude-fable-5-2',
          content: [
            {
              type: 'tool_use',
              id: 'tool_live',
              name: 'Read',
              input: { file_path: '/repo/README.md' },
            },
          ],
          usage: { input_tokens: 40, output_tokens: 12 },
        },
        timestamp: '2026-11-15T04:00:01.000Z',
      })}\n` +
      `${JSON.stringify({
        type: 'system',
        subtype: 'turn_duration',
        sessionId: 'active-session',
        isSidechain: false,
        durationMs: 900,
        timestamp: '2026-11-15T04:00:02.000Z',
      })}\n`
    await writeFile(activeFile, `${priorContent}${appended}`)

    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => hookEvents.length >= 2 && vi.getTimerCount() >= 3)
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(() => queued.length === 1)

    expect(registered).toEqual([
      {
        adapterInstanceId: '101:1000',
        externalSessionId: 'active-session',
        harnessKey: 'claude-code',
        harnessVersion: null,
        projectId: 'prj_1',
      },
    ])
    const delivered = queued.flatMap((batch) => batch.events)
    expect(delivered.map((event) => event.kind)).toEqual([
      'session.started',
      'turn.started',
      'model.completed',
      'tool.started',
      'turn.completed',
    ])
    expect(
      delivered.every(
        (event) => event.safeAttributes.provenance === 'transcript'
      )
    ).toBe(true)
    expect(delivered[3]?.safeAttributes).toMatchObject({
      toolName: 'Read',
      filePaths: ['README.md'],
      provenance: 'transcript',
    })

    // Process exits -> runner stops with session.ended (endClass: ok) and revokes token.
    await attacher.reconcile({ table: new Map(), processes: [] })
    expect(attacher.activeCount()).toBe(0)
    const allEvents = queued.flatMap((batch) => batch.events)
    expect(allEvents.at(-1)).toMatchObject({
      kind: 'session.ended',
      safeAttributes: { endClass: 'ok', provenance: 'transcript' },
    })
    expect(revoked).toEqual(['cred_1'])
  })

  it('waits for the exact Claude transcript when the native session is known', async () => {
    const home = await mkdtemp(join(tmpdir(), 'attach-claude-known-'))
    dirs.push(home)
    const claudeDir = join(home, '.claude', 'projects', '-repo')
    await mkdir(claudeDir, { recursive: true })
    const other = join(claudeDir, 'other-session.jsonl')
    await writeFile(other, '{"type":"user","sessionId":"other-session"}\n')
    await utimes(other, BASE_NOW / 1000, BASE_NOW / 1000)

    const { api } = makeFakeApi()
    const attacher = createTranscriptAttacher({
      homeDir: home,
      outbox: () => null,
      api: () => api,
      handleHook: async () => {},
      now: () => BASE_NOW,
    })
    activeAttachers.push(attacher)
    const table: ProcessTable = new Map()
    const processes: ObservedProcess[] = []
    addProc(table, processes, {
      pid: 101,
      harness: 'claude',
      args: ['claude', '--session-id', 'wanted-session'],
      env: { HOME: home },
    })
    await attacher.reconcile({ table, processes })
    expect(attacher.activeCount()).toBe(0)

    const resumedDir = join(home, '.claude', 'projects', '-previous-repo')
    await mkdir(resumedDir, { recursive: true })
    await writeFile(join(resumedDir, 'wanted-session.jsonl'), '')
    await attacher.reconcile({ table, processes })
    expect(attacher.activeCount()).toBe(1)
  })

  it('skips T3 server, T3 node-wrapped children, Codex app-server, daemon-managed, and stream-tapped processes, while attaching tmux/watch sessions', async () => {
    const home = await mkdtemp(join(tmpdir(), 'attach-filter-'))
    dirs.push(home)
    const claudeDir = join(home, '.claude', 'projects', '-repo')
    await mkdir(claudeDir, { recursive: true })
    await mkdir(join(home, '.876', 'pids'), { recursive: true })

    const streamFile = join(claudeDir, 'stream-sess.jsonl')
    const tmuxFile = join(claudeDir, 'tmux-sess.jsonl')
    await writeFile(streamFile, '{"type":"user","sessionId":"stream-sess"}\n')
    await writeFile(tmuxFile, '{"type":"user","sessionId":"tmux-sess"}\n')

    await writeState(home, 'stream-sess', {
      harness: 'claude-code',
      sessionId: 'exe_stream',
      tapped: { by: 'stream', at: BASE_NOW },
    })
    await writeFile(
      join(home, '.876', 'pids', '205.json'),
      JSON.stringify({
        pid: 205,
        startTime: '1000',
        harness: 'claude-code',
        nativeSessionId: 'stream-sess',
        nativeRef: 'claude-code:stream-sess',
        executionId: 'exe_stream',
        cwd: '/repo',
        registeredAt: BASE_NOW,
      })
    )

    let tmuxHooks = 0
    const { api, registered } = makeFakeApi()
    const attacher = createTranscriptAttacher({
      homeDir: home,
      outbox: () => null,
      api: () => api,
      isManaged: (pid) => pid === 204,
      handleHook: async () => {
        tmuxHooks += 1
      },
      now: () => BASE_NOW,
    })
    activeAttachers.push(attacher)

    const table: ProcessTable = new Map()
    const processes: ObservedProcess[] = []

    // Node-wrapped T3 server ancestor (pid 200 -> child 201)
    table.set(200, {
      pid: 200,
      ppid: 1,
      startTime: '900',
      name: 'node',
      args: ['node', '/opt/t3/t3.js'],
      cpuSeconds: 0,
      cpuPercent: null,
      rssBytes: null,
      elapsedSeconds: 50,
      cwd: '/repo',
      env: {},
    })
    addProc(table, processes, {
      pid: 201,
      ppid: 200,
      harness: 'claude',
      parents: [{ pid: 200, name: 'node' }],
      env: { HOME: home },
    })
    addProc(table, processes, {
      pid: 202,
      harness: 'claude',
      protectedReason: 'T3 server',
      env: { HOME: home },
    })
    addProc(table, processes, {
      pid: 203,
      harness: 'codex',
      protectedReason: 'Codex app-server',
      env: { HOME: home },
    })
    addProc(table, processes, {
      pid: 204,
      harness: 'claude',
      executionId: 'exe_managed',
      env: { HOME: home, PROJECTS_EXECUTION_ID: 'exe_managed' },
    })
    addProc(table, processes, {
      pid: 205,
      harness: 'claude',
      executionId: 'exe_stream',
      env: { HOME: home },
    })

    // tmux / watch.register process with --session-id should attach and bind executionId!
    addProc(table, processes, {
      pid: 206,
      harness: 'claude',
      args: ['claude', '--session-id', 'tmux-sess'],
      parents: [{ pid: 199, name: 'tmux: server' }],
      protectedReason: 'attached terminal session',
      executionId: 'exe_tmux',
      env: { HOME: home, PROJECTS_EXECUTION_ID: 'exe_tmux' },
    })

    await attacher.reconcile({ table, processes })
    expect(attacher.activeCount()).toBe(1)

    await writeFile(
      tmuxFile,
      `${await readFile(tmuxFile, 'utf8')}${JSON.stringify({
        type: 'user',
        sessionId: 'tmux-sess',
        isSidechain: false,
        message: { role: 'user', content: 'x' },
      })}\n`
    )
    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => tmuxHooks >= 1 && vi.getTimerCount() >= 3)
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(() => registered.length === 1)
    expect(registered[0]).toMatchObject({
      executionId: 'exe_tmux',
      externalSessionId: 'tmux-sess',
      harnessKey: 'claude-code',
    })
  })

  it('discovers newly created subagents/ files and binds nativeAgentId', async () => {
    const home = await mkdtemp(join(tmpdir(), 'attach-subagent-'))
    dirs.push(home)
    const projectDir = join(home, '.claude', 'projects', '-repo')
    const subDir = join(projectDir, 'sess-main', 'subagents')
    await mkdir(projectDir, { recursive: true })

    const mainFile = join(projectDir, 'sess-main.jsonl')
    await writeFile(mainFile, '{"type":"user","sessionId":"sess-main"}\n')
    await utimes(mainFile, (BASE_NOW - 1_000) / 1000, (BASE_NOW - 1_000) / 1000)

    const queued: RuntimeEventIngest[] = []
    let subagentHookSeen = false
    const { api } = makeFakeApi()
    const attacher = createTranscriptAttacher({
      homeDir: home,
      outbox: () => ({
        enqueue: async (_key, _exec, op) => {
          if (op.kind === 'runtime-events') queued.push(...op.body.events)
        },
      }),
      api: () => api,
      handleHook: async (_harness, event) => {
        if ('agentId' in event && event.agentId === 'sub77') {
          subagentHookSeen = true
        }
      },
      now: () => BASE_NOW,
    })
    activeAttachers.push(attacher)

    const table: ProcessTable = new Map()
    const processes: ObservedProcess[] = []
    addProc(table, processes, {
      pid: 301,
      harness: 'claude',
      args: ['claude', '--session-id', 'sess-main'],
      elapsedSeconds: 5,
      env: { HOME: home, PROJECTS_LIVE_CAPTURE: 'tool-metadata' },
    })

    await attacher.reconcile({ table, processes })

    await mkdir(subDir, { recursive: true })
    const subFile = join(subDir, 'agent-sub77.jsonl')
    await writeFile(
      subFile,
      `${JSON.stringify({
        type: 'assistant',
        isSidechain: true,
        agentId: 'sub77',
        sessionId: 'sess-main',
        message: {
          id: 'msg_sub1',
          model: 'claude-fable-5-2',
          content: [{ type: 'thinking', thinking: 'x' }],
          usage: { input_tokens: 20, output_tokens: 10 },
        },
      })}\n`
    )

    await attacher.reconcile({ table, processes })
    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => subagentHookSeen && vi.getTimerCount() >= 4)
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(() =>
      queued.some((e) => e.safeAttributes.nativeAgentId === 'sub77')
    )

    const subEvents = queued.filter(
      (event) => event.safeAttributes.nativeAgentId === 'sub77'
    )
    expect(subEvents.map((event) => event.kind)).toEqual([
      'turn.started',
      'model.completed',
    ])
  })

  it('resolves Codex rollouts by cwd + mtime, honors hook transcriptPath, and falls back to lifecycle when policy is unreadable', async () => {
    const home = await mkdtemp(join(tmpdir(), 'attach-codex-'))
    dirs.push(home)
    const codexHome = join(home, 'custom-codex')
    const datedDir = join(codexHome, 'sessions', '2026', '11', '15')
    await mkdir(datedDir, { recursive: true })

    const otherCwdRollout = join(datedDir, 'rollout-2026-11-15-other.jsonl')
    const staleCwdRollout = join(datedDir, 'rollout-2026-11-15-stale.jsonl')
    const targetRollout = join(datedDir, 'rollout-2026-11-15-target.jsonl')
    const hookExplicitFile = join(home, 'explicit-hook-transcript.jsonl')

    await writeFile(
      otherCwdRollout,
      `${JSON.stringify({
        type: 'session_meta',
        payload: { id: 'cx-other', cwd: '/other-repo' },
      })}\n`
    )
    await writeFile(
      staleCwdRollout,
      `${JSON.stringify({
        type: 'session_meta',
        payload: { id: 'cx-stale', cwd: '/repo' },
      })}\n`
    )
    await utimes(
      staleCwdRollout,
      (BASE_NOW - 20_000) / 1000,
      (BASE_NOW - 20_000) / 1000
    )

    const initialLine = `${JSON.stringify({
      type: 'session_meta',
      payload: { id: 'cx-target', cwd: '/repo', model: 'gpt-5.4-mini' },
    })}\n`
    await writeFile(targetRollout, initialLine)
    await writeFile(
      hookExplicitFile,
      `${JSON.stringify({ type: 'user', sessionId: 'hook-sid-1' })}\n`
    )

    await writeState(home, 'hook-sid-1', {
      harness: 'claude-code',
      sessionId: 'exe_from_hook',
      ...({ transcriptPath: hookExplicitFile } as Record<string, unknown>),
    } as Parameters<typeof writeState>[2])
    await mkdir(join(home, '.876', 'pids'), { recursive: true })
    await writeFile(
      join(home, '.876', 'pids', '402.json'),
      JSON.stringify({
        pid: 402,
        startTime: '2000',
        harness: 'claude-code',
        nativeSessionId: 'hook-sid-1',
        nativeRef: 'claude-code:hook-sid-1',
        executionId: null,
        cwd: '/repo',
        registeredAt: BASE_NOW,
      })
    )

    const queued: RuntimeEventIngest[] = []
    let hookCalls = 0
    const { api, registered } = makeFakeApi({ policyError: true })
    const attacher = createTranscriptAttacher({
      homeDir: home,
      outbox: () => ({
        enqueue: async (_key, _exec, op) => {
          if (op.kind === 'runtime-events') queued.push(...op.body.events)
        },
      }),
      api: () => api,
      handleHook: async () => {
        hookCalls += 1
      },
      now: () => BASE_NOW,
    })
    activeAttachers.push(attacher)

    const table: ProcessTable = new Map()
    const processes: ObservedProcess[] = []
    addProc(table, processes, {
      pid: 401,
      startTime: '1000',
      harness: 'codex',
      cwd: '/repo',
      elapsedSeconds: 5,
      env: { HOME: home, CODEX_HOME: codexHome },
    })
    addProc(table, processes, {
      pid: 402,
      startTime: '2000',
      harness: 'claude',
      cwd: '/repo',
      elapsedSeconds: 5,
      env: { HOME: home },
    })

    await attacher.reconcile({ table, processes })
    expect(attacher.activeCount()).toBe(2)

    await writeFile(
      targetRollout,
      initialLine +
        `${JSON.stringify({
          type: 'event_msg',
          payload: { type: 'task_started', turn_id: 'turn_1' },
        })}\n` +
        `${JSON.stringify({
          type: 'response_item',
          payload: {
            type: 'function_call',
            name: 'exec_command',
            arguments: '{"cmd":"ls"}',
            call_id: 'c1',
          },
        })}\n`
    )
    await writeFile(
      hookExplicitFile,
      `${JSON.stringify({ type: 'user', sessionId: 'hook-sid-1' })}\n` +
        `${JSON.stringify({
          type: 'assistant',
          sessionId: 'hook-sid-1',
          isSidechain: false,
          message: {
            id: 'm1',
            model: 'claude-fable-5-2',
            content: [
              {
                type: 'tool_use',
                id: 'tu1',
                name: 'Read',
                input: { file_path: '/repo/a.ts' },
              },
            ],
            usage: { input_tokens: 5, output_tokens: 5 },
          },
        })}\n`
    )

    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => hookCalls >= 3 && vi.getTimerCount() >= 5)
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(
      () =>
        registered.some((r) => r.externalSessionId === 'cx-target') &&
        registered.some((r) => r.executionId === 'exe_from_hook')
    )

    // Policy error falls back to 'lifecycle' -> tool.started stripped, lifecycle kept.
    const codexEvents = queued.filter((e) =>
      e.sourceEventId.startsWith('cx-target:')
    )
    expect(codexEvents.map((e) => e.kind)).toEqual(['turn.started'])
    expect(codexEvents.some((e) => e.kind === 'tool.started')).toBe(false)
  })

  it('scopes subagent sourceEventId at offset 0:0 within 300 chars and emits a single session.ended from mainRunner', async () => {
    const home = await mkdtemp(join(tmpdir(), 'attach-subagent-scope-'))
    dirs.push(home)
    const sessionId = `sess_${'s'.repeat(120)}`
    const projectDir = join(home, '.claude', 'projects', '-repo')
    const subDir = join(projectDir, sessionId, 'subagents')
    await mkdir(subDir, { recursive: true })

    // Empty main file so main and newly created subagents all write their first event at byte offset 0.
    const mainFile = join(projectDir, `${sessionId}.jsonl`)
    await writeFile(mainFile, '')
    await utimes(mainFile, BASE_NOW / 1000, BASE_NOW / 1000)

    const enqueueKeys: string[] = []
    const queued: RuntimeEventIngest[] = []
    let seenHooks = 0
    const { api } = makeFakeApi()
    const attacher = createTranscriptAttacher({
      homeDir: home,
      outbox: () => ({
        enqueue: async (key, _exec, op) => {
          enqueueKeys.push(key)
          if (op.kind === 'runtime-events') queued.push(...op.body.events)
        },
      }),
      api: () => api,
      handleHook: async () => {
        seenHooks += 1
      },
      now: () => BASE_NOW,
    })
    activeAttachers.push(attacher)

    const table: ProcessTable = new Map()
    const processes: ObservedProcess[] = []
    addProc(table, processes, {
      pid: 501,
      harness: 'claude',
      args: ['claude', '--session-id', sessionId],
      elapsedSeconds: 5,
      env: { HOME: home, PROJECTS_LIVE_CAPTURE: 'tool-metadata' },
    })

    await attacher.reconcile({ table, processes })

    const longAgentId = `long_${'a'.repeat(185)}`
    const sub1File = join(subDir, 'agent-sub1.jsonl')
    const sub2File = join(subDir, 'agent-sub2.jsonl')
    const subLongFile = join(subDir, `agent-${longAgentId}.jsonl`)

    await writeFile(
      mainFile,
      `${JSON.stringify({
        type: 'assistant',
        sessionId,
        isSidechain: false,
        message: {
          id: 'msg_main0',
          model: 'claude-fable-5-2',
          content: [{ type: 'thinking', thinking: 't' }],
          usage: { input_tokens: 10, output_tokens: 5 },
        },
      })}\n`
    )
    const makeSubLine = (agentId: string, msgId: string) =>
      `${JSON.stringify({
        type: 'assistant',
        isSidechain: true,
        agentId,
        sessionId,
        message: {
          id: msgId,
          model: 'claude-fable-5-2',
          content: [{ type: 'thinking', thinking: 't' }],
          usage: { input_tokens: 15, output_tokens: 8 },
        },
      })}\n`

    await writeFile(sub1File, makeSubLine('sub1', 'msg_s1'))
    await writeFile(sub2File, makeSubLine('sub2', 'msg_s2'))
    await writeFile(subLongFile, makeSubLine(longAgentId, 'msg_sl'))

    await attacher.reconcile({ table, processes })
    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => seenHooks >= 4 && vi.getTimerCount() >= 9)
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(
      () =>
        enqueueKeys.length >= 4 &&
        queued.some((e) => e.safeAttributes.nativeAgentId === longAgentId)
    )

    expect(new Set(enqueueKeys).size).toBe(enqueueKeys.length)
    expect(new Set(queued.map((e) => e.sourceEventId)).size).toBe(queued.length)
    expect(queued.every((e) => e.sourceEventId.length <= 300)).toBe(true)

    const sourceIds = queued.map((e) => e.sourceEventId)
    expect(sourceIds).toContain(`${sessionId}:0:0`)
    expect(sourceIds).toContain(`${sessionId}:agent:sub1:0:0`)
    expect(sourceIds).toContain(`${sessionId}:agent:sub2:0:0`)

    // Process exits -> only mainRunner emits session.ended (subagent runners drop it).
    await attacher.reconcile({ table: new Map(), processes: [] })
    const endedEvents = queued.filter((e) => e.kind === 'session.ended')
    expect(endedEvents).toHaveLength(1)
    expect(endedEvents[0]?.sourceEventId).toBe(`${sessionId}:session:ended`)
  })

  it('skips revokeObserverCredential when observerTokens has no minted credential for observerId', async () => {
    const home = await mkdtemp(join(tmpdir(), 'attach-nocred-'))
    dirs.push(home)
    const claudeDir = join(home, '.claude', 'projects', '-repo')
    await mkdir(claudeDir, { recursive: true })

    const sessionFile = join(claudeDir, 'nocred-sess.jsonl')
    await writeFile(sessionFile, '{"type":"user","sessionId":"nocred-sess"}\n')
    await utimes(sessionFile, BASE_NOW / 1000, BASE_NOW / 1000)

    const queued: RuntimeEventIngest[] = []
    let hookSeen = false
    const { api, registered, revoked } = makeFakeApi()
    const tokens = new ObserverTokens()
    const forgetSpy = vi.spyOn(tokens, 'forget')

    const attacher = createTranscriptAttacher({
      homeDir: home,
      outbox: () => ({
        enqueue: async (_key, _exec, op) => {
          if (op.kind === 'runtime-events') queued.push(...op.body.events)
        },
      }),
      api: () => api,
      observerTokens: tokens,
      handleHook: async () => {
        hookSeen = true
      },
      now: () => BASE_NOW,
    })
    activeAttachers.push(attacher)

    const table: ProcessTable = new Map()
    const processes: ObservedProcess[] = []
    addProc(table, processes, {
      pid: 601,
      harness: 'claude',
      args: ['claude', '--session-id', 'nocred-sess'],
      elapsedSeconds: 5,
      env: { HOME: home, PROJECTS_LIVE_CAPTURE: 'tool-metadata' },
    })

    await attacher.reconcile({ table, processes })

    await writeFile(
      sessionFile,
      `${await readFile(sessionFile, 'utf8')}${JSON.stringify({
        type: 'assistant',
        sessionId: 'nocred-sess',
        isSidechain: false,
        message: {
          id: 'msg_nc1',
          model: 'claude-fable-5-2',
          content: [{ type: 'thinking', thinking: 't' }],
          usage: { input_tokens: 10, output_tokens: 5 },
        },
      })}\n`
    )
    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => hookSeen && vi.getTimerCount() >= 3)
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(() => registered.length === 1 && queued.length >= 1)

    // Exit before Outbox ever stores a minted credential in observerTokens.
    await attacher.reconcile({ table: new Map(), processes: [] })
    expect(forgetSpy).toHaveBeenCalledWith('obs_1')
    expect(revoked).toEqual([])
  })

  it('stops retrying permanent 4xx observer errors, omits null projectId, and logs once', async () => {
    const home = await mkdtemp(join(tmpdir(), 'attach-perm-err-'))
    dirs.push(home)
    const claudeDir = join(home, '.claude', 'projects', '-repo')
    await mkdir(claudeDir, { recursive: true })
    const sessionFile = join(claudeDir, 'rc-sess.jsonl')
    await writeFile(sessionFile, '{"type":"user","sessionId":"rc-sess"}\n')
    await utimes(sessionFile, BASE_NOW / 1000, BASE_NOW / 1000)

    const { api } = makeFakeApi()
    const registerMock = vi.fn<
      (input: Record<string, unknown>) => Promise<{
        data: null
        error: string
        code: string
        status: number
      }>
    >(async () => ({
      data: null,
      error:
        'The request could not be processed. | code: projects/invalid-request',
      code: 'projects/invalid-request',
      status: 400,
    }))
    ;(api.launch as { registerObserver: unknown }).registerObserver =
      registerMock
    const warns: string[] = []
    let hookSeen = false

    const attacher = createTranscriptAttacher({
      homeDir: home,
      outbox: () => ({ enqueue: async () => undefined }),
      api: () => api,
      handleHook: async () => {
        hookSeen = true
      },
      now: () => Date.now(),
      warn: (msg) => warns.push(msg),
    })
    activeAttachers.push(attacher)

    const table: ProcessTable = new Map()
    const processes: ObservedProcess[] = []
    addProc(table, processes, {
      pid: 701,
      harness: 'claude',
      args: ['claude', 'rc'],
      elapsedSeconds: 5,
      env: { HOME: home, PROJECTS_LIVE_CAPTURE: 'tool-metadata' },
    })

    await attacher.reconcile({ table, processes })

    await writeFile(
      sessionFile,
      `${await readFile(sessionFile, 'utf8')}${JSON.stringify({
        type: 'assistant',
        sessionId: 'rc-sess',
        isSidechain: false,
        message: {
          id: 'msg_rc1',
          model: 'claude-fable-5-2',
          content: [{ type: 'thinking', thinking: 't' }],
          usage: { input_tokens: 1, output_tokens: 1 },
        },
      })}\n`
    )
    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => hookSeen && vi.getTimerCount() >= 3)
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(() => registerMock.mock.calls.length === 1)
    expect(registerMock.mock.calls[0]?.[0]).not.toHaveProperty('projectId')

    // Subsequent flush cycles must NOT spam registerObserver or warnings.
    await vi.advanceTimersByTimeAsync(15_000)
    expect(registerMock).toHaveBeenCalledTimes(1)
    expect(warns).toHaveLength(1)
    expect(warns[0]).toContain('projects/invalid-request')
  })

  it('backs off exponentially on transient observer failures and logs once', async () => {
    const home = await mkdtemp(join(tmpdir(), 'attach-transient-err-'))
    dirs.push(home)
    const claudeDir = join(home, '.claude', 'projects', '-repo')
    await mkdir(claudeDir, { recursive: true })
    const sessionFile = join(claudeDir, 'tr-sess.jsonl')
    await writeFile(sessionFile, '{"type":"user","sessionId":"tr-sess"}\n')
    await utimes(sessionFile, BASE_NOW / 1000, BASE_NOW / 1000)

    const { api } = makeFakeApi()
    const registerMock = vi.fn<
      (input: Record<string, unknown>) => Promise<{
        data: null
        error: string
        code: string
        status: number
      }>
    >(async () => ({
      data: null,
      error: 'Service unavailable | code: projects/service-unavailable',
      code: 'projects/service-unavailable',
      status: 503,
    }))
    ;(api.launch as { registerObserver: unknown }).registerObserver =
      registerMock
    const warns: string[] = []
    let hookSeen = false

    const attacher = createTranscriptAttacher({
      homeDir: home,
      outbox: () => ({ enqueue: async () => undefined }),
      api: () => api,
      handleHook: async () => {
        hookSeen = true
      },
      now: () => Date.now(),
      warn: (msg) => warns.push(msg),
    })
    activeAttachers.push(attacher)

    const table: ProcessTable = new Map()
    const processes: ObservedProcess[] = []
    addProc(table, processes, {
      pid: 702,
      harness: 'claude',
      args: ['claude', '--session-id', 'tr-sess'],
      elapsedSeconds: 5,
      env: { HOME: home, PROJECTS_LIVE_CAPTURE: 'tool-metadata' },
    })

    await attacher.reconcile({ table, processes })

    await writeFile(
      sessionFile,
      `${await readFile(sessionFile, 'utf8')}${JSON.stringify({
        type: 'assistant',
        sessionId: 'tr-sess',
        isSidechain: false,
        message: {
          id: 'msg_tr1',
          model: 'claude-fable-5-2',
          content: [{ type: 'thinking', thinking: 't' }],
          usage: { input_tokens: 1, output_tokens: 1 },
        },
      })}\n`
    )
    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => hookSeen && vi.getTimerCount() >= 3)
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(() => registerMock.mock.calls.length === 1)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(registerMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(() => registerMock.mock.calls.length === 2)
    expect(warns).toHaveLength(1)
  })

  it('asks again after a refusal of an observer that has stopped', async () => {
    const home = await mkdtemp(join(tmpdir(), 'attach-stopped-observer-'))
    dirs.push(home)
    const claudeDir = join(home, '.claude', 'projects', '-repo')
    await mkdir(claudeDir, { recursive: true })
    const sessionFile = join(claudeDir, 'st-sess.jsonl')
    await writeFile(sessionFile, '{"type":"user","sessionId":"st-sess"}\n')
    await utimes(sessionFile, BASE_NOW / 1000, BASE_NOW / 1000)

    const { api } = makeFakeApi()
    const registerMock = vi.fn<
      (input: Record<string, unknown>) => Promise<{
        data: null
        error: string
        code: string
        status: number
      }>
    >(async () => ({
      data: null,
      error:
        'adapterInstanceId "a" belongs to stopped observer rtobs_1. | code: projects/runtime-observer-conflict',
      code: 'projects/runtime-observer-conflict',
      status: 409,
    }))
    ;(api.launch as { registerObserver: unknown }).registerObserver =
      registerMock
    const warns: string[] = []
    let hookSeen = false

    const attacher = createTranscriptAttacher({
      homeDir: home,
      outbox: () => ({ enqueue: async () => undefined }),
      api: () => api,
      handleHook: async () => {
        hookSeen = true
      },
      now: () => Date.now(),
      warn: (msg) => warns.push(msg),
    })
    activeAttachers.push(attacher)

    const table: ProcessTable = new Map()
    const processes: ObservedProcess[] = []
    addProc(table, processes, {
      pid: 703,
      harness: 'claude',
      args: ['claude', '--session-id', 'st-sess'],
      elapsedSeconds: 5,
      env: { HOME: home, PROJECTS_LIVE_CAPTURE: 'tool-metadata' },
    })

    await attacher.reconcile({ table, processes })

    await writeFile(
      sessionFile,
      `${await readFile(sessionFile, 'utf8')}${JSON.stringify({
        type: 'assistant',
        sessionId: 'st-sess',
        isSidechain: false,
        message: {
          id: 'msg_st1',
          model: 'claude-fable-5-2',
          content: [{ type: 'thinking', thinking: 't' }],
          usage: { input_tokens: 1, output_tokens: 1 },
        },
      })}\n`
    )
    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => hookSeen && vi.getTimerCount() >= 3)
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(() => registerMock.mock.calls.length === 1)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(registerMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(() => registerMock.mock.calls.length === 2)
    expect(warns).toHaveLength(1)
  })

  it('logs a 403 refused observer registration once per worker even with changing error details and retries quietly with backoff', async () => {
    const home = await mkdtemp(join(tmpdir(), 'attach-refused-403-'))
    dirs.push(home)
    const claudeDir = join(home, '.claude', 'projects', '-repo')
    await mkdir(claudeDir, { recursive: true })
    const sessionFile = join(claudeDir, 'refused-sess.jsonl')
    await writeFile(sessionFile, '{"type":"user","sessionId":"refused-sess"}\n')
    await utimes(sessionFile, BASE_NOW / 1000, BASE_NOW / 1000)

    const { api } = makeFakeApi()
    let calls = 0
    const registerMock = vi.fn<
      (input: Record<string, unknown>) => Promise<{
        data: null
        error: string
        code: string
        status: number
      }>
    >(async () => {
      calls += 1
      return {
        data: null,
        error: `Forbidden (req ${calls}) | code: projects/forbidden`,
        code: 'projects/forbidden',
        status: 403,
      }
    })
    ;(api.launch as { registerObserver: unknown }).registerObserver =
      registerMock
    const warns: string[] = []
    let hookSeen = false

    const attacher = createTranscriptAttacher({
      homeDir: home,
      outbox: () => ({ enqueue: async () => undefined }),
      api: () => api,
      handleHook: async () => {
        hookSeen = true
      },
      now: () => Date.now(),
      warn: (msg) => warns.push(msg),
    })
    activeAttachers.push(attacher)

    const table: ProcessTable = new Map()
    const processes: ObservedProcess[] = []
    addProc(table, processes, {
      pid: 703,
      harness: 'claude',
      args: ['claude', '--session-id', 'refused-sess'],
      elapsedSeconds: 5,
      env: { HOME: home, PROJECTS_LIVE_CAPTURE: 'tool-metadata' },
    })

    await attacher.reconcile({ table, processes })

    await writeFile(
      sessionFile,
      `${await readFile(sessionFile, 'utf8')}${JSON.stringify({
        type: 'assistant',
        sessionId: 'refused-sess',
        isSidechain: false,
        message: {
          id: 'msg_rf1',
          model: 'claude-fable-5-2',
          content: [{ type: 'thinking', thinking: 't' }],
          usage: { input_tokens: 1, output_tokens: 1 },
        },
      })}\n`
    )
    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => hookSeen && vi.getTimerCount() >= 3)
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(() => registerMock.mock.calls.length === 1)

    // Within 5s backoff: must NOT call registerObserver again every 2s.
    await vi.advanceTimersByTimeAsync(2_000)
    expect(registerMock).toHaveBeenCalledTimes(1)

    // After 5s backoff expires: retries quietly with no second warning even though error string changed.
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(() => registerMock.mock.calls.length === 2)
    expect(warns).toHaveLength(1)
    expect(warns[0]).toContain('projects/forbidden')
  })

  it('ignores blank PROJECTS_EXECUTION_ID so adapterInstanceId and executionId never trigger invalid-request', async () => {
    const home = await mkdtemp(join(tmpdir(), 'attach-blank-exec-'))
    dirs.push(home)
    const claudeDir = join(home, '.claude', 'projects', '-repo')
    await mkdir(claudeDir, { recursive: true })
    const sessionFile = join(claudeDir, 'blank-exec-sess.jsonl')
    await writeFile(
      sessionFile,
      '{"type":"user","sessionId":"blank-exec-sess"}\n'
    )
    await utimes(sessionFile, BASE_NOW / 1000, BASE_NOW / 1000)

    const { api, registered } = makeFakeApi()
    let hookSeen = false
    const attacher = createTranscriptAttacher({
      homeDir: home,
      outbox: () => ({ enqueue: async () => undefined }),
      api: () => api,
      handleHook: async () => {
        hookSeen = true
      },
      now: () => Date.now(),
    })
    activeAttachers.push(attacher)

    const table: ProcessTable = new Map()
    const processes: ObservedProcess[] = []
    addProc(table, processes, {
      pid: 704,
      startTime: '9000',
      harness: 'claude',
      args: ['claude', '--session-id', 'blank-exec-sess'],
      elapsedSeconds: 5,
      executionId: '',
      env: {
        HOME: home,
        PROJECTS_EXECUTION_ID: '',
        PROJECTS_LIVE_CAPTURE: 'tool-metadata',
      },
    })

    await attacher.reconcile({ table, processes })

    await writeFile(
      sessionFile,
      `${await readFile(sessionFile, 'utf8')}${JSON.stringify({
        type: 'assistant',
        sessionId: 'blank-exec-sess',
        isSidechain: false,
        message: {
          id: 'msg_be1',
          model: 'claude-fable-5-2',
          content: [{ type: 'thinking', thinking: 't' }],
          usage: { input_tokens: 1, output_tokens: 1 },
        },
      })}\n`
    )
    await vi.advanceTimersByTimeAsync(1_000)
    await waitFor(() => hookSeen && vi.getTimerCount() >= 3)
    await vi.advanceTimersByTimeAsync(30_000)
    await waitFor(() => registered.length === 1)

    expect(registered[0]).toEqual({
      adapterInstanceId: '704:9000',
      externalSessionId: 'blank-exec-sess',
      harnessKey: 'claude-code',
      harnessVersion: null,
    })
  })
})
