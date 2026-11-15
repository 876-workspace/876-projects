import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExecutionNotice } from '@876/projects/notices'
import { readState, writeState } from '@876/projects/agent-session-state'
import type { HookSessionApi } from './hook-client.js'
import { STOP_NOTICE_LEAD } from './hook-notices.js'
import { handleHookEvent, runHook } from './hook-run.js'

vi.mock('@876/projects/agent-lineage', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@876/projects/agent-lineage')>()
  return {
    ...actual,
    findHarnessPid: vi.fn(async () => null),
  }
})

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

function tempHome(): string {
  const dir = mkdtempSync(join(tmpdir(), 'hook-tap-'))
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function makeNotice(id: string, kind: string): ExecutionNotice {
  return {
    id,
    recipientExecutionId: 'agex_parent',
    subjectExecutionId: 'agex_child',
    kind,
    summary: `codex worker: ${id}.`,
    payload: {},
    dedupeKey: `${kind}:${id}`,
    createdAt: Math.floor(Date.now() / 1000),
    seenAt: null,
  }
}

function makeApi(
  options: {
    notices?: ExecutionNotice[]
    startId?: string
  } = {}
): HookSessionApi {
  const remaining = [...(options.notices ?? [])]
  return {
    connected: vi.fn(async () => {}),
    recover: vi.fn(async () => {}),
    start: vi.fn(async () => ({ id: options.startId ?? 'agex_started' })),
    update: vi.fn(async () => {}),
    listWorkers: vi.fn(async () => []),
    unseenNotices: vi.fn(async () => [...remaining]),
    markNoticesSeen: vi.fn(async (_id: string, ids: string[]) => {
      const claimed: string[] = []
      for (const id of ids) {
        const index = remaining.findIndex((item) => item.id === id)
        if (index >= 0) {
          remaining.splice(index, 1)
          claimed.push(id)
        }
      }
      return claimed
    }),
    isOpen: vi.fn(async () => true),
    end: vi.fn(async () => {}),
  }
}

function parseHookContext(output: string): {
  hookEventName: string
  additionalContext: string
} {
  return (
    JSON.parse(output) as {
      hookSpecificOutput: { hookEventName: string; additionalContext: string }
    }
  ).hookSpecificOutput
}

describe('tapped hook yield', () => {
  it('skips bookkeeping and API calls on PostToolUse for a tapped session', async () => {
    const homeDir = tempHome()
    const tappedAt = Date.now()
    await writeState(homeDir, 'native-tapped', {
      harness: 'claude-code',
      sessionId: 'agex_1',
      tapped: { by: 'stream', at: tappedAt },
    })
    const api = makeApi()
    const deps = { homeDir, env: { PROJECTS_DAEMON: 'off' }, api }

    const toolOut = await runHook(
      'claude-code',
      'PostToolUse',
      JSON.stringify({
        session_id: 'native-tapped',
        tool_name: 'TodoWrite',
        tool_input: {
          todos: [{ content: 'Build parser', status: 'in_progress' }],
        },
      }),
      deps
    )
    const promptOut = await runHook(
      'claude-code',
      'UserPromptSubmit',
      JSON.stringify({ session_id: 'native-tapped', prompt: 'continue' }),
      deps
    )
    const startOut = await runHook(
      'claude-code',
      'SessionStart',
      JSON.stringify({
        session_id: 'native-tapped',
        model: 'claude-sonnet-4-6',
      }),
      deps
    )

    expect(toolOut).toBe('')
    expect(promptOut).toBe('')
    expect(startOut).toBe('')
    expect(api.start).not.toHaveBeenCalled()
    expect(api.connected).not.toHaveBeenCalled()
    expect(api.update).not.toHaveBeenCalled()
    expect(api.unseenNotices).not.toHaveBeenCalled()
    expect(await readState(homeDir, 'native-tapped')).toEqual({
      harness: 'claude-code',
      sessionId: 'agex_1',
      tapped: { by: 'stream', at: tappedAt },
    })

    await writeState(homeDir, 'native-untapped', {
      harness: 'claude-code',
      sessionId: 'agex_2',
    })
    await runHook(
      'claude-code',
      'PostToolUse',
      JSON.stringify({
        session_id: 'native-untapped',
        tool_name: 'TodoWrite',
        tool_input: {
          todos: [{ content: 'Build parser', status: 'in_progress' }],
        },
      }),
      deps
    )
    expect(api.update).toHaveBeenCalledWith(
      'agex_2',
      expect.objectContaining({
        tasks: [{ title: 'Build parser', status: 'in_progress' }],
      })
    )
  })

  it('still returns notices from the notice-only hook when tapped', async () => {
    const homeDir = tempHome()
    await writeState(homeDir, 'native-parent', {
      harness: 'claude-code',
      sessionId: 'agex_parent',
      delegating: { until: Date.now() + 60_000 },
      tapped: { by: 'stream', at: Date.now() },
    })
    const api = makeApi({ notices: [makeNotice('n1', 'child.exited')] })
    const output = await runHook(
      'claude-code',
      'PostToolUseNotices',
      JSON.stringify({ session_id: 'native-parent', tool_name: 'Bash' }),
      { homeDir, env: { PROJECTS_DAEMON: 'off' }, api }
    )

    const context = parseHookContext(output)
    expect(context.hookEventName).toBe('PostToolUse')
    expect(context.additionalContext).toContain('876 notices:')
    expect(context.additionalContext).toContain('n1.')
    expect(api.unseenNotices).toHaveBeenCalledWith(
      'agex_parent',
      expect.any(Number)
    )
    expect(api.markNoticesSeen).toHaveBeenCalledWith(
      'agex_parent',
      ['n1'],
      expect.any(Number)
    )
    expect(api.update).not.toHaveBeenCalled()
    expect(api.start).not.toHaveBeenCalled()
  })

  it('returns Stop notice context when tapped without running Stop bookkeeping', async () => {
    const homeDir = tempHome()
    await writeState(homeDir, 'native-parent', {
      harness: 'claude-code',
      sessionId: 'agex_parent',
      delegating: { until: Date.now() + 60_000 },
      tapped: { by: 'transcript', at: Date.now() },
    })
    const api = makeApi({ notices: [makeNotice('n2', 'child.exited')] })
    const deps = { homeDir, env: { PROJECTS_DAEMON: 'off' }, api }

    const output = await runHook(
      'claude-code',
      'Stop',
      JSON.stringify({
        session_id: 'native-parent',
        transcript_path: '/missing.jsonl',
      }),
      deps
    )
    const context = parseHookContext(output)
    expect(context.hookEventName).toBe('Stop')
    expect(context.additionalContext).toContain(STOP_NOTICE_LEAD)
    expect(context.additionalContext).toContain('n2.')
    expect(api.update).not.toHaveBeenCalled()

    const repeated = await runHook(
      'claude-code',
      'Stop',
      JSON.stringify({
        session_id: 'native-parent',
        transcript_path: '/missing.jsonl',
        stop_hook_active: true,
      }),
      deps
    )
    expect(repeated).toBe('')
    expect(api.update).not.toHaveBeenCalled()
  })
})

describe('handleHookEvent', () => {
  it('creates a session for session-start like runHook does', async () => {
    const homeDir = tempHome()
    await writeState(homeDir, 'parent-native', {
      harness: 'claude-code',
      sessionId: 'agex_parent',
    })
    const api = makeApi({ startId: 'agex_child' })
    const deps = {
      homeDir,
      env: { PROJECTS_PARENT_SESSION: 'claude-code:parent-native' },
      api,
    }

    await handleHookEvent(
      'claude-code',
      {
        kind: 'session-start',
        nativeId: 'child-native',
        model: 'claude-sonnet-4-6',
      },
      deps
    )

    expect(api.start).toHaveBeenCalledWith(
      expect.objectContaining({
        nativeRef: 'claude-code:child-native',
        parent: { nativeRef: 'claude-code:parent-native' },
      })
    )
    expect(api.connected).toHaveBeenCalledWith('agex_child')
    expect(api.update).toHaveBeenCalledWith('agex_child', {
      identity: expect.objectContaining({
        harness: 'claude-code',
        model: 'claude-sonnet-4-6',
        source: 'observed',
      }),
    })
    const childState = await readState(homeDir, 'child-native')
    expect(childState?.sessionId).toBe('agex_child')
  })

  it('dispatches tapped-session events without throwing or hanging past timeout', async () => {
    const homeDir = tempHome()
    await writeState(homeDir, 'native-tapped', {
      harness: 'claude-code',
      sessionId: 'agex_tap',
      tapped: { by: 'stream', at: Date.now() },
    })
    const failingApi = makeApi()
    vi.mocked(failingApi.update).mockRejectedValueOnce(
      new Error('network down')
    )

    await expect(
      handleHookEvent(
        'claude-code',
        {
          kind: 'tool',
          nativeId: 'native-tapped',
          toolName: 'Bash',
          toolInput: { command: 'ls' },
          toolResponse: 'ok',
        },
        { homeDir, env: {}, api: failingApi }
      )
    ).resolves.toBeUndefined()
    expect(failingApi.update).toHaveBeenCalledTimes(1)

    const slowApi = makeApi()
    vi.mocked(slowApi.update).mockImplementation(
      () => new Promise<void>(() => {})
    )
    await expect(
      handleHookEvent(
        'claude-code',
        { kind: 'prompt', nativeId: 'native-tapped', prompt: 'hello' },
        { homeDir, env: {}, api: slowApi, timeoutMs: 25 }
      )
    ).resolves.toBeUndefined()
  })
})
