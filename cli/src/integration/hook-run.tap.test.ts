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

  it('allows SubagentStart, SubagentStop, and resumed SessionStart through on a transcript-tapped session', async () => {
    const homeDir = tempHome()
    await writeState(homeDir, 'native-tapped-transcript', {
      harness: 'claude-code',
      sessionId: 'agex_parent',
      tapped: { by: 'transcript', at: Date.now() },
    })
    const api = makeApi({ startId: 'agex_sub_1' })
    const deps = {
      homeDir,
      env: { PROJECTS_DAEMON: 'off', PROJECTS_PROJECT_KEY: 'PROJ' },
      api,
    }

    const startSub = await runHook(
      'claude-code',
      'SubagentStart',
      JSON.stringify({
        session_id: 'native-tapped-transcript',
        agent_id: 'agent-abc',
        agent_type: 'Explore',
      }),
      deps
    )
    expect(startSub).toContain('agex_sub_1')
    expect(api.start).toHaveBeenCalledWith(
      expect.objectContaining({
        parent: { sessionId: 'agex_parent' },
        nativeRef: 'claude-code:native-tapped-transcript#abc',
      })
    )

    await runHook(
      'claude-code',
      'SubagentStop',
      JSON.stringify({
        session_id: 'native-tapped-transcript',
        agent_id: 'agent-abc',
      }),
      deps
    )
    expect(api.end).toHaveBeenCalledWith(
      'agex_sub_1',
      expect.objectContaining({ outcome: 'completed' })
    )

    // Resumed SessionStart clears stale tapped marker and verifies session state.
    vi.mocked(api.isOpen).mockResolvedValueOnce(false)
    await runHook(
      'claude-code',
      'SessionStart',
      JSON.stringify({
        session_id: 'native-tapped-transcript',
        source: 'resume',
      }),
      deps
    )
    const afterResume = await readState(homeDir, 'native-tapped-transcript')
    expect(afterResume?.tapped).toBeUndefined()
    expect(afterResume?.sessionId).toBe('agex_sub_1')
  })

  it('replaces an ended stored session on startup SessionStart even when a stale tap marker is present', async () => {
    const homeDir = tempHome()
    await writeState(homeDir, 'native-ended-tapped', {
      harness: 'claude-code',
      sessionId: 'agex_cancelled',
      tapped: { by: 'stream', at: Date.now() },
    })
    const api = makeApi({ startId: 'agex_fresh' })
    vi.mocked(api.isOpen).mockResolvedValue(false)
    await runHook(
      'claude-code',
      'SessionStart',
      JSON.stringify({
        session_id: 'native-ended-tapped',
        source: 'startup',
      }),
      {
        homeDir,
        env: { PROJECTS_DAEMON: 'off', PROJECTS_PROJECT_KEY: 'PROJ' },
        api,
      }
    )
    expect(api.isOpen).toHaveBeenCalledWith('agex_cancelled')
    expect(api.start).toHaveBeenCalledWith(
      expect.objectContaining({
        nativeRef: 'claude-code:native-ended-tapped',
        unplanned: true,
        projectKey: 'PROJ',
      })
    )
    const after = await readState(homeDir, 'native-ended-tapped')
    expect(after?.sessionId).toBe('agex_fresh')
    expect(after?.tapped).toBeUndefined()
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
      env: {
        PROJECTS_PARENT_SESSION: 'claude-code:parent-native',
        PROJECTS_BRIEF_ID: 'impbrf_tap',
      },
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
    expect(api.update).toHaveBeenCalledWith('agex_child', expect.objectContaining({
      identityNativeRef: 'claude-code:child-native',
      identity: expect.objectContaining({
        harness: 'claude-code',
        model: 'claude-sonnet-4-6',
        source: 'observed',
      }),
    }))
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

it('keeps the whole plan when a native session resumes after exit', async () => {
  const homeDir = tempHome()
  const api = makeApi()
  const deps = {
    homeDir,
    api,
    env: { PROJECTS_DAEMON: 'off', PROJECTS_PROJECT_KEY: 'PROJ' },
  }
  await writeState(homeDir, 'plan', {
    harness: 'claude-code',
    sessionId: 'agex_first',
    tasks: [
      { id: '1', title: 'Read', status: 'done' },
      { id: '2', title: 'Write', status: 'pending' },
    ],
  })
  await runHook(
    'claude-code',
    'SessionEnd',
    JSON.stringify({ session_id: 'plan' }),
    deps
  )
  await runHook(
    'claude-code',
    'SessionStart',
    JSON.stringify({ session_id: 'plan', source: 'resume' }),
    deps
  )
  await runHook(
    'claude-code',
    'PostToolUse',
    JSON.stringify({
      session_id: 'plan',
      tool_name: 'TaskUpdate',
      tool_input: { taskId: '2', status: 'in_progress' },
      tool_response: { success: true },
    }),
    deps
  )
  expect((await readState(homeDir, 'plan'))?.tasks).toEqual([
    { id: '1', title: 'Read', status: 'done' },
    { id: '2', title: 'Write', status: 'in_progress' },
  ])
})

it('names the current task after two updates run together', async () => {
  const homeDir = tempHome()
  const api = makeApi()
  await writeState(homeDir, 'two-updates', {
    harness: 'claude-code',
    sessionId: 'agex_parent',
    todoList: {
      uses: 10,
      at: Date.now() - 16 * 60_000,
      sent: true,
      current: 'Old',
    },
    tasks: [
      { id: '1', title: 'Old', status: 'in_progress' },
      { id: '2', title: 'New', status: 'pending' },
    ],
  })
  const deps = {
    homeDir,
    env: { PROJECTS_DAEMON: 'off' },
    api,
  }
  const update = (taskId: string, status: 'pending' | 'in_progress') =>
    runHook(
      'claude-code',
      'PostToolUse',
      JSON.stringify({
        session_id: 'two-updates',
        tool_name: 'TaskUpdate',
        tool_input: { taskId, status },
        tool_response: { success: true },
      }),
      deps
    )

  await Promise.all([update('1', 'pending'), update('2', 'in_progress')])
  expect((await readState(homeDir, 'two-updates'))?.tasks).toEqual([
    { id: '1', title: 'Old', status: 'pending' },
    { id: '2', title: 'New', status: 'in_progress' },
  ])

  const output = await runHook(
    'claude-code',
    'PostToolUseNotices',
    JSON.stringify({
      session_id: 'two-updates',
      tool_name: 'Bash',
      tool_input: { command: 'ls' },
    }),
    deps
  )
  expect(parseHookContext(output).additionalContext).toContain(
    'shows "New" as current'
  )
})
