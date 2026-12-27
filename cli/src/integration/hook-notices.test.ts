import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { encodeFrame, createFrameReader } from '@876/projects/agent-daemon'
import type { ExecutionNotice } from '@876/projects/notices'
import { readState, writeState } from '@876/projects/agent-session-state'
import { mergeHooks } from './hook-config.js'
import type { HookSessionApi } from './hook-client.js'
import { runHook } from './hook-run.js'
import { STOP_NOTICE_LEAD } from './hook-notices.js'

const cleanups: (() => void | Promise<void>)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

function home() {
  const dir = mkdtempSync(join(tmpdir(), 'hn-'))
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

const now = Math.floor(Date.now() / 1000)
const notice = (
  id: string,
  kind: string,
  summary = `codex/gpt worker on Brief P2 (t1): ${id}.`
): ExecutionNotice => ({
  id,
  recipientExecutionId: 'agex_parent',
  subjectExecutionId: 'agex_child',
  kind,
  summary,
  payload: {},
  dedupeKey: `${kind}:${id}`,
  createdAt: now,
  seenAt: null,
})

/** A store both the fake daemon and the fake API read, so claims are shared. */
function store(initial: ExecutionNotice[]) {
  const unseen = new Map(initial.map((n) => [n.id, n]))
  return {
    unseen,
    list: () => [...unseen.values()],
    claim(ids: string[]) {
      const claimed = ids.filter((id) => unseen.delete(id))
      return claimed
    },
  }
}

/** A daemon socket that answers notices.unseen and notices.seen. */
async function fakeDaemon(
  dir: string,
  notices: ReturnType<typeof store>,
  options: { failSeen?: boolean } = {}
) {
  const calls: string[] = []
  const server: Server = createServer((socket) => {
    socket.on(
      'data',
      createFrameReader((line) => {
        const request = JSON.parse(line) as {
          id: string
          method: string
          params: { ids?: string[] }
        }
        calls.push(request.method)
        const result =
          request.method === 'notices.unseen'
            ? { notices: notices.list() }
            : request.method === 'notices.seen'
              ? options.failSeen
                ? { seen: [], count: 0 }
                : (() => {
                    const seen = notices.claim(request.params.ids ?? [])
                    return { seen, count: seen.length }
                  })()
              : {}
        socket.write(encodeFrame({ id: request.id, result }))
      })
    )
  })
  await new Promise<void>((resolve) =>
    server.listen(join(dir, 'daemon.sock'), resolve)
  )
  cleanups.push(
    () => new Promise<void>((resolve) => server.close(() => resolve()))
  )
  return calls
}

function apiFor(notices: ReturnType<typeof store>) {
  const api: HookSessionApi = {
    start: vi.fn(async () => ({ id: 'x' })),
    update: vi.fn(async () => {}),
    end: vi.fn(async () => {}),
    isOpen: async () => true,
    listWorkers: async () => [],
    connected: vi.fn(async () => {}),
    recover: vi.fn(async () => {}),
    unseenNotices: vi.fn(async () => notices.list()),
    markNoticesSeen: vi.fn(async (_id: string, ids: string[]) =>
      notices.claim(ids)
    ),
  }
  return api
}

const delegating = () => ({ until: Date.now() + 60_000 })
const toolPayload = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    session_id: 'p',
    tool_name: 'Bash',
    tool_input: { command: 'ls' },
    ...extra,
  })
const context = (output: string) =>
  (
    JSON.parse(output) as {
      hookSpecificOutput: { hookEventName: string; additionalContext: string }
    }
  ).hookSpecificOutput

async function session(state: Partial<Parameters<typeof writeState>[2]> = {}) {
  const homeDir = home()
  await writeState(homeDir, 'p', {
    harness: 'claude-code',
    sessionId: 'agex_parent',
    ...state,
  })
  return homeDir
}

describe('PostToolUse todo reminder', () => {
  const launched = {
    PROJECTS_EXECUTION_ID: 'agex_parent',
    PROJECTS_BRIEF_ID: 'impbrf_1',
    PROJECTS_DAEMON: 'off',
  }
  const old = () => ({
    uses: 10,
    at: Date.now() - 16 * 60_000,
    sent: true,
    current: 'Write tests',
  })
  const use = (
    homeDir: string,
    extra: {
      harness?: 'claude-code' | 'codex'
      env?: Record<string, string>
      payload?: Record<string, unknown>
      api?: HookSessionApi
    } = {}
  ) =>
    runHook(
      extra.harness ?? 'claude-code',
      'PostToolUseNotices',
      toolPayload(extra.payload),
      { homeDir, env: extra.env ?? launched, api: extra.api ?? null }
    )

  it('reminds a launched Claude worker once, until it sends its list again', async () => {
    const homeDir = await session({ todoList: old() })
    const first = context(await use(homeDir))
    expect(first.hookEventName).toBe('PostToolUse')
    expect(first.additionalContext).toContain(
      '16 minutes ago and shows "Write tests" as current'
    )
    await expect(use(homeDir)).resolves.toBe('')

    await use(homeDir, {
      payload: {
        tool_name: 'mcp__876-projects__projects_session',
        tool_input: {
          action: 'update',
          tasks: [{ title: 'Report', status: 'in_progress' }],
        },
      },
    })
    const stored = (await readState(homeDir, 'p'))?.todoList
    expect(stored).toMatchObject({ sent: true, current: 'Report' })
    expect(stored?.remindedAt).toBeUndefined()
  })

  it('names the item of the newest list after two updates at once', async () => {
    const task = (id: string, title: string, status: string) => ({
      id,
      title,
      status: status as 'pending' | 'in_progress',
    })
    const homeDir = await session({
      todoList: { ...old(), at: Date.now() },
      tasks: [
        task('1', 'Write tests', 'in_progress'),
        task('2', 'Report', 'pending'),
      ],
    })
    // Each update runs the reminder hook beside the one that stores the list.
    await Promise.all(
      [
        { taskId: '1', status: 'pending' },
        { taskId: '2', status: 'in_progress' },
      ].flatMap((tool_input) => {
        const payload = { tool_name: 'TaskUpdate', tool_input }
        return [
          use(homeDir, { payload }),
          runHook('claude-code', 'PostToolUse', toolPayload(payload), {
            homeDir,
            env: launched,
            api: null,
          }),
        ]
      })
    )
    const later = Date.now() + 16 * 60_000
    const clock = vi.spyOn(Date, 'now').mockReturnValue(later)
    cleanups.push(() => clock.mockRestore())

    const { additionalContext } = context(await use(homeDir))

    expect(additionalContext).toContain('shows "Report"')
    expect(additionalContext).not.toContain('Write tests')
  })

  it('reminds an interactive root once after thirty uses', async () => {
    const homeDir = await session({
      todoList: { at: Date.now() - 20 * 60_000, uses: 2, sent: false },
    })
    const env = { PROJECTS_DAEMON: 'off', CLAUDE_CODE_ENABLE_TODO_TOOLS: '1' }
    const replies = []
    for (let i = 3; i <= 30; i++) {
      const reply = await use(homeDir, { env })
      if (reply) replies.push(reply)
    }
    expect(replies).toHaveLength(1)
    expect(replies[0]).toContain('TaskCreate')
  })

  it('starts the clock of a worker with no stored state', async () => {
    const homeDir = home()
    await expect(use(homeDir)).resolves.toBe('')
    expect(await readState(homeDir, 'p')).toMatchObject({
      harness: 'claude-code',
      todoList: { sent: false },
    })
  })

  it('puts the reminder before the notices of children', async () => {
    const homeDir = await session({
      todoList: old(),
      delegating: delegating(),
    })
    const api = apiFor(store([notice('n1', 'child.report')]))
    const { additionalContext } = context(await use(homeDir, { api }))
    expect(additionalContext).toMatch(
      /^876: your todo list [^\n]*\n876 notices:[\s\S]*n1\./
    )
  })

  it.each([
    ['a sub-agent event', { payload: { agent_id: 'a1' } }],

    ['a Codex session', { harness: 'codex' as const }],
  ])('says nothing to %s', async (_name, extra) => {
    const todoList = old()
    const homeDir = await session({ todoList })
    await expect(use(homeDir, extra)).resolves.toBe('')
    expect((await readState(homeDir, 'p'))?.todoList).toEqual(todoList)
  })
})

describe('PostToolUse notices', () => {
  it('returns nothing and uses no network for a session that does not delegate', async () => {
    const homeDir = await session()
    const dir = home()
    const store0 = store([notice('n1', 'child.exited')])
    const daemonCalls = await fakeDaemon(dir, store0)
    const api = apiFor(store0)
    const output = await runHook(
      'claude-code',
      'PostToolUseNotices',
      toolPayload(),
      { homeDir, env: { PROJECTS_DAEMON: 'on', PROJECTS_DAEMON_DIR: dir }, api }
    )
    expect(output).toBe('')
    expect(daemonCalls).toEqual([])
    expect(api.unseenNotices).not.toHaveBeenCalled()
    expect(api.update).not.toHaveBeenCalled()
  })

  it('gives an active session the notice block as additionalContext from the daemon', async () => {
    const homeDir = await session({ delegating: delegating() })
    const dir = home()
    const notices = store([
      notice(
        'n1',
        'child.connected',
        'codex/gpt worker on Brief P2 (t1): connected and working.'
      ),
      notice('n2', 'child.exited'),
    ])
    const daemonCalls = await fakeDaemon(dir, notices)
    const api = apiFor(notices)
    const output = await runHook(
      'claude-code',
      'PostToolUseNotices',
      toolPayload(),
      { homeDir, env: { PROJECTS_DAEMON: 'on', PROJECTS_DAEMON_DIR: dir }, api }
    )
    const out = context(output)
    expect(out.hookEventName).toBe('PostToolUse')
    expect(out.additionalContext).toContain('876 notices:')
    expect(out.additionalContext).toContain('connected and working.')
    expect(out.additionalContext).toContain('n2.')
    expect(daemonCalls).toEqual(['notices.unseen', 'notices.seen'])
    expect(api.unseenNotices).not.toHaveBeenCalled()
    expect(notices.list()).toEqual([])
    // The same notices are never delivered twice.
    await expect(
      runHook('claude-code', 'PostToolUseNotices', toolPayload(), {
        homeDir,
        env: { PROJECTS_DAEMON: 'on', PROJECTS_DAEMON_DIR: dir },
        api,
      })
    ).resolves.toBe('')
  })

  it('asks the API when the daemon is off', async () => {
    const homeDir = await session({ delegating: delegating() })
    const notices = store([notice('n1', 'child.report')])
    const api = apiFor(notices)
    const output = await runHook(
      'claude-code',
      'PostToolUseNotices',
      toolPayload(),
      { homeDir, env: { PROJECTS_DAEMON: 'off' }, api }
    )
    expect(context(output).additionalContext).toContain('n1.')
    expect(api.unseenNotices).toHaveBeenCalledWith(
      'agex_parent',
      expect.any(Number)
    )
    expect(api.markNoticesSeen).toHaveBeenCalledWith(
      'agex_parent',
      ['n1'],
      expect.any(Number)
    )
  })

  it('counts open sub-agent children as delegating', async () => {
    const homeDir = await session({ children: { a1: 'agex_sub' } })
    const notices = store([notice('n1', 'child.report')])
    const output = await runHook(
      'claude-code',
      'PostToolUseNotices',
      toolPayload(),
      { homeDir, env: { PROJECTS_DAEMON: 'off' }, api: apiFor(notices) }
    )
    expect(context(output).additionalContext).toContain('n1.')
  })

  it('starts the delegating window when the delegate tool is used, and fails open without a network', async () => {
    const homeDir = await session()
    const failing = apiFor(store([]))
    failing.unseenNotices = vi.fn(() => Promise.reject(new Error('down')))
    const output = await runHook(
      'claude-code',
      'PostToolUseNotices',
      toolPayload({
        tool_name: 'mcp__876-projects__projects_workflow',
        tool_input: { name: 'delegate.start' },
      }),
      { homeDir, env: { PROJECTS_DAEMON: 'off' }, api: failing }
    )
    expect(output).toBe('')
    expect((await readState(homeDir, 'p'))?.delegating?.until).toBeGreaterThan(
      Date.now()
    )
  })

  it('does not mark or deliver a notice the server did not let this call claim', async () => {
    const homeDir = await session({ delegating: delegating() })
    const dir = home()
    const notices = store([notice('n1', 'child.exited')])
    await fakeDaemon(dir, notices, { failSeen: true })
    const output = await runHook(
      'claude-code',
      'PostToolUseNotices',
      toolPayload(),
      {
        homeDir,
        env: { PROJECTS_DAEMON: 'on', PROJECTS_DAEMON_DIR: dir },
        api: apiFor(notices),
      }
    )
    expect(output).toBe('')
  })

  it('skips events from sub-agents', async () => {
    const homeDir = await session({ delegating: delegating() })
    const notices = store([notice('n1', 'child.exited')])
    const api = apiFor(notices)
    await expect(
      runHook(
        'claude-code',
        'PostToolUseNotices',
        toolPayload({ agent_id: 'agent-a1' }),
        { homeDir, env: { PROJECTS_DAEMON: 'off' }, api }
      )
    ).resolves.toBe('')
    expect(api.unseenNotices).not.toHaveBeenCalled()
  })

  it('uses the documented shape of Gemini and Cursor', async () => {
    const notices = store([notice('n1', 'child.report')])
    const gemini = await runHook('gemini', 'AfterToolNotices', toolPayload(), {
      homeDir: await session({ delegating: delegating(), harness: 'gemini' }),
      env: { PROJECTS_DAEMON: 'off' },
      api: apiFor(notices),
    })
    expect(context(gemini).hookEventName).toBe('AfterTool')
    const more = store([notice('n2', 'child.report')])
    const cursor = await runHook(
      'cursor',
      'postToolUseNotices',
      toolPayload(),
      {
        homeDir: await session({ delegating: delegating(), harness: 'cursor' }),
        env: { PROJECTS_DAEMON: 'off' },
        api: apiFor(more),
      }
    )
    expect(
      (JSON.parse(cursor) as { additional_context: string }).additional_context
    ).toContain('n2.')
  })
})

describe('UserPromptSubmit notices', () => {
  it('gives the same block to an active session and nothing to an inactive one', async () => {
    const notices = store([notice('n1', 'child.report')])
    const payload = JSON.stringify({ session_id: 'p', prompt: 'continue' })
    const quiet = apiFor(notices)
    await expect(
      runHook('claude-code', 'UserPromptSubmit', payload, {
        homeDir: await session(),
        env: { PROJECTS_DAEMON: 'off' },
        api: quiet,
      })
    ).resolves.toBe('')
    expect(quiet.unseenNotices).not.toHaveBeenCalled()
    const output = await runHook('claude-code', 'UserPromptSubmit', payload, {
      homeDir: await session({ delegating: delegating() }),
      env: { PROJECTS_DAEMON: 'off' },
      api: apiFor(notices),
    })
    const out = context(output)
    expect(out.hookEventName).toBe('UserPromptSubmit')
    expect(out.additionalContext).toContain('876 notices:')
  })
})

describe('Stop notices', () => {
  const stop = (extra: Record<string, unknown> = {}) =>
    JSON.stringify({
      session_id: 'p',
      transcript_path: '/missing.jsonl',
      ...extra,
    })

  it('continues once with the lead line and terminal notices only', async () => {
    const homeDir = await session({ delegating: delegating() })
    const dir = home()
    const notices = store([
      notice('n1', 'child.connected'),
      notice('n2', 'child.exited'),
      notice('n3', 'route.suspended'),
    ])
    await fakeDaemon(dir, notices)
    const deps = {
      homeDir,
      env: { PROJECTS_DAEMON: 'on', PROJECTS_DAEMON_DIR: dir },
      api: apiFor(notices),
    }
    const out = context(await runHook('claude-code', 'Stop', stop(), deps))
    expect(out.hookEventName).toBe('Stop')
    expect(
      out.additionalContext.startsWith(`${STOP_NOTICE_LEAD}\n876 notices:`)
    ).toBe(true)
    expect(out.additionalContext).toContain('n2.')
    expect(out.additionalContext).toContain('n3.')
    expect(out.additionalContext).not.toContain('n1.')
    // The non-terminal notice stays unseen; the terminal ones are not repeated.
    expect(notices.list().map((n) => n.id)).toEqual(['n1'])
    await expect(runHook('claude-code', 'Stop', stop(), deps)).resolves.toBe('')
  })

  it('does not continue a Stop that a Stop hook already continued', async () => {
    const homeDir = await session({ delegating: delegating() })
    const notices = store([notice('n1', 'child.exited')])
    const api = apiFor(notices)
    await expect(
      runHook('claude-code', 'Stop', stop({ stop_hook_active: true }), {
        homeDir,
        env: { PROJECTS_DAEMON: 'off' },
        api,
      })
    ).resolves.toBe('')
    expect(api.unseenNotices).not.toHaveBeenCalled()
    expect(notices.list()).toHaveLength(1)
  })

  it('stays silent for an inactive session', async () => {
    const api = apiFor(store([notice('n1', 'child.exited')]))
    await expect(
      runHook('claude-code', 'Stop', stop(), {
        homeDir: await session(),
        env: { PROJECTS_DAEMON: 'off' },
        api,
      })
    ).resolves.toBe('')
    expect(api.unseenNotices).not.toHaveBeenCalled()
  })
})

describe('hook entries', () => {
  it('adds a synchronous catch-all PostToolUse entry beside the bookkeeping ones', () => {
    const hooks = mergeHooks('claude-code', undefined, ['eight76'])
    const entries = hooks.PostToolUse as {
      matcher?: string
      hooks: { command: string; async?: boolean; timeout: number }[]
    }[]
    const notices = entries.find((entry) =>
      entry.hooks[0]!.command.endsWith('PostToolUseNotices')
    )!
    expect(notices.matcher).toBeUndefined()
    expect(notices.hooks[0]!.async).toBeUndefined()
    expect(notices.hooks[0]!.timeout).toBe(10)
    expect(entries).toHaveLength(3)
  })
})
