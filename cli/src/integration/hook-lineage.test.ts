import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { runHook } from './hook-run.js'
import {
  processStartTime,
  readPidEntry,
  registerPid,
} from '@876/projects/agent-lineage'
import { readState, writeState } from '@876/projects/agent-session-state'
import { createHookClient, type HookSessionApi } from './hook-client.js'
import { runDaemon } from '../daemon/index.js'

vi.mock('@876/projects/agent-lineage', async (original) => ({
  ...(await original<object>()),
  findHarnessPid: async () => process.pid,
}))
const dirs: string[] = []
// Inside a Rex block the daemon follows the block, not the harness process.
beforeEach(() => void vi.stubEnv('REX_BLOCK', undefined))
afterEach(async () => {
  vi.unstubAllEnvs()
  await Promise.all(
    dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  )
})
async function setup() {
  const homeDir = await mkdtemp(join(tmpdir(), 'hook-lineage-'))
  dirs.push(homeDir)
  const api: HookSessionApi = {
    start: vi.fn(async () => ({ id: 'agex_child' })),
    update: vi.fn(async () => {}),
    end: vi.fn(async () => {}),
    isOpen: async () => true,
    unseenNotices: async () => [],
    markNoticesSeen: async () => [],
    listWorkers: async () => [],
    connected: vi.fn(async () => {}),
    recover: vi.fn(async () => {}),
  }
  return {
    homeDir,
    api,
    env: {
      CLAUDE_ENV_FILE: join(homeDir, 'env'),
      PROJECTS_EXECUTION_ID: undefined as string | undefined,
      PROJECTS_LAUNCHED_BY: undefined as string | undefined,
      PROJECTS_PARENT_SESSION: 'claude-code:parent',
      PWD: homeDir,
    },
  }
}
it('writes the env assignment once, registers locally, attaches and recovers at exit', async () => {
  const deps = await setup()
  const parentStart = await processStartTime(process.ppid)
  await registerPid(deps.homeDir, {
    pid: process.ppid,
    startTime: parentStart!,
    harness: 'claude-code',
    nativeSessionId: 'parent',
    nativeRef: 'claude-code:parent',
    executionId: 'agex_parent',
    cwd: deps.homeDir,
    registeredAt: Date.now(),
  })
  await writeState(deps.homeDir, 'parent', {
    harness: 'claude-code',
    launches: [
      {
        kind: 'delegate',
        harness: 'claude-code',
        toolUseId: 'launch',
        at: Date.now(),
        description: 'Review parser',
      },
    ],
  })
  for (const source of ['startup', 'resume', 'clear', 'compact'])
    await runHook(
      'claude-code',
      'SessionStart',
      JSON.stringify({ session_id: 'child', source }),
      deps
    )
  expect(await readFile(deps.env.CLAUDE_ENV_FILE, 'utf8')).toBe(
    'export PROJECTS_PARENT_SESSION=claude-code:child\n'
  )
  expect(deps.api.start).toHaveBeenCalledTimes(1)
  expect(deps.api.connected).toHaveBeenCalledWith('agex_child')
  expect(deps.api.start).toHaveBeenCalledWith(
    expect.objectContaining({
      parent: { nativeRef: 'claude-code:parent' },
      nativeRef: 'claude-code:child',
      title: 'claude-code worker: Review parser',
    })
  )
  expect((await readPidEntry(deps.homeDir, process.pid))?.executionId).toBe(
    'agex_child'
  )
  expect(
    (await readState(deps.homeDir, 'parent'))?.launches?.[0]?.matched
  ).toBe(true)
  expect(
    (await readState(deps.homeDir, 'parent'))?.delegating?.until
  ).toBeGreaterThan(Date.now())
  await runHook('claude-code', 'SessionEnd', '{"session_id":"child"}', deps)
  expect(deps.api.recover).toHaveBeenCalledWith('agex_child', deps.homeDir)
  expect(deps.api.end).toHaveBeenCalled()
  expect(await readPidEntry(deps.homeDir, process.pid)).toBeNull()
})
it('ignores its own propagated native reference', async () => {
  const deps = await setup()
  deps.env.PROJECTS_PARENT_SESSION = 'claude-code:child'
  await runHook('claude-code', 'SessionStart', '{"session_id":"child"}', deps)
  expect(deps.api.start).not.toHaveBeenCalled()
})
it('records delegate intents without network calls or hook output', async () => {
  const deps = await setup()
  const output = await runHook(
    'claude-code',
    'PreToolUse',
    JSON.stringify({
      session_id: 'parent',
      tool_name: 'Bash',
      tool_use_id: 'bash1',
      tool_input: { command: 'codex exec task', description: 'Check parser' },
    }),
    deps
  )
  expect(output).toBe('')
  expect(
    (await readState(deps.homeDir, 'parent'))?.delegating?.until
  ).toBeGreaterThan(Date.now())
  expect((await readState(deps.homeDir, 'parent'))?.launches).toEqual([
    {
      kind: 'delegate',
      harness: 'codex',
      toolUseId: 'bash1',
      at: expect.any(Number),
      description: 'Check parser',
    },
  ])
  expect(deps.api.start).not.toHaveBeenCalled()
})
it('submits a synthetic recovery report when a child ends without a report', async () => {
  const calls: { url: string; body?: unknown }[] = []
  const client = createHookClient(
    {
      projectsApiUrl: 'https://projects.example',
      organizationId: 'org_1',
      credential: {
        headersFor: async () => ({
          data: { authorization: 'Bearer test' },
          error: null,
        }),
      },
    },
    async (input, init) => {
      const url = String(input)
      calls.push({
        url,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      })
      if (url.endsWith('/delivery/agent-sessions/agex_child')) {
        const field = { value: null, source: null }
        return new Response(
          JSON.stringify({
            data: {
              id: 'agex_child',
              rootId: 'agex_parent',
              parentId: 'agex_parent',
              depth: 1,
              projectId: 'prj_1',
              issueId: 'iss_1',
              issueKey: 'PRJ-1',
              runId: 'imprun_1',
              goalId: null,
              title: 'Worker',
              stage: 'implementing',
              state: 'active',
              executionStatus: 'running',
              outcome: null,
              summary: null,
              note: null,
              identity: {
                harness: field,
                harnessVersion: field,
                model: field,
                reasoningEffort: field,
                role: 'worker',
              },
              taskCounts: { total: 0, done: 0 },
              currentTask: null,
              report: null,
              startedAt: new Date(0).toISOString(),
              lastActivityAt: null,
              endedAt: null,
            },
            error: null,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }
      return new Response(
        JSON.stringify({
          data: {
            object: 'projects.execution-report',
            id: 'agexrpt_1',
            tenantId: 'tnt_1',
            executionId: 'agex_child',
            sequence: 1,
            kind: 'recovery',
            status: 'partial',
            result: null,
            title:
              'Recovery report (synthetic): session ended without a report',
            summary: 'Synthetic recovery report',
            bodyMarkdown: 'body',
            sourceRef: 'hook:recovery:agex_child',
            artifactType: null,
            artifactMetadata: null,
            supersedesReportId: null,
            submittedAt: 1700000000,
            finalizedAt: null,
            createdAt: 1700000000,
            updatedAt: 1700000000,
          },
          error: null,
        }),
        {
          status: 201,
          headers: { 'content-type': 'application/json' },
        }
      )
    }
  )
  await client.recover('agex_child', '/nonexistent-cwd')
  expect(calls).toHaveLength(2)
  expect(calls[1]?.url).toContain('/delivery/executions/agex_child/reports')
  expect(calls[1]?.body).toEqual(
    expect.objectContaining({
      kind: 'recovery',
      status: 'partial',
      sourceRef: 'hook:recovery:agex_child',
      title: 'Recovery report (synthetic): session ended without a report',
    })
  )
})
it('leaves the recovery report to the daemon while it watches the session', async () => {
  const deps = await setup()
  const env = {
    ...deps.env,
    PROJECTS_PARENT_SESSION: 'codex:parent',
    PROJECTS_DAEMON: '',
    PROJECTS_DAEMON_DIR: join(deps.homeDir, 'daemon'),
  }
  const daemon = await runDaemon({
    homeDir: deps.homeDir,
    env,
    version: 'test',
    api: () => null,
  })
  try {
    const hookDeps = { ...deps, env }
    await runHook(
      'claude-code',
      'SessionStart',
      '{"session_id":"child"}',
      hookDeps
    )
    await runHook(
      'claude-code',
      'SessionEnd',
      '{"session_id":"child"}',
      hookDeps
    )
    expect(deps.api.recover).not.toHaveBeenCalled()
    expect(deps.api.end).toHaveBeenCalled()
  } finally {
    await daemon?.stop()
  }
})

it('forwards T3 thread attribution from env, ancestor check, and projects_session start tool completion to the daemon', async () => {
  const deps = await setup()
  await writeState(deps.homeDir, 'parent', {
    harness: 'claude-code',
    sessionId: 'agex_parent',
  })
  const delivered: Array<{
    kind: string
    executionId: string
    body: Record<string, unknown>
  }> = []
  const env = {
    ...deps.env,
    PROJECTS_PARENT_SESSION: 'agex_parent',
    PROJECTS_DAEMON: '',
    PROJECTS_DAEMON_DIR: join(deps.homeDir, 'daemon'),
    T3_THREAD_ID: 'thr_hook_env',
  }
  const daemon = await runDaemon({
    homeDir: deps.homeDir,
    env,
    version: 'test',
    api: () => ({
      session: async () => null,
      wholeSession: async () => null,
      reports: async () => [],
      briefScope: async () => null,
      activity: async () => {},
      deliver: async (op) => {
        delivered.push({
          kind: op.kind,
          executionId: op.executionId,
          body: op.body as Record<string, unknown>,
        })
        return { ok: true }
      },
    }),
  })
  try {
    await runHook(
      'claude-code',
      'SessionStart',
      JSON.stringify({ session_id: 't3_child_env' }),
      { ...deps, env }
    )
    for (let i = 0; i < 100 && delivered.length === 0; i++)
      await new Promise((resolve) => setTimeout(resolve, 25))
    expect(deps.api.start).toHaveBeenCalledWith(
      expect.objectContaining({
        threadRef: 'thr_hook_env',
        t3Thread: true,
      })
    )
    expect(delivered.some((op) => op.kind === 'bind')).toBe(true)
    expect(delivered.find((op) => op.kind === 'bind')?.body).toMatchObject({
      provider: 't3',
      threadRef: 'thr_hook_env',
    })
  } finally {
    await daemon?.stop()
  }

  // Separate daemon instance: without T3 env vars, hasT3Ancestor still marks the session on projects_session start tool completion.
  const deps2 = await setup()
  const delivered2: Array<{
    kind: string
    executionId: string
    body: Record<string, unknown>
  }> = []
  const noEnv = {
    ...deps2.env,
    PROJECTS_DAEMON: '',
    PROJECTS_DAEMON_DIR: join(deps2.homeDir, 'daemon'),
    PROJECTS_PARENT_SESSION: undefined,
  }
  const daemon2 = await runDaemon({
    homeDir: deps2.homeDir,
    env: noEnv,
    version: 'test',
    api: () => ({
      session: async () => null,
      wholeSession: async () => null,
      reports: async () => [],
      briefScope: async () => null,
      activity: async () => {},
      deliver: async (op) => {
        delivered2.push({
          kind: op.kind,
          executionId: op.executionId,
          body: op.body as Record<string, unknown>,
        })
        return { ok: true }
      },
    }),
  })
  try {
    await runHook(
      'claude-code',
      'PostToolUse',
      JSON.stringify({
        session_id: 't3_child_anc',
        tool_name: 'mcp__876-projects__projects_session',
        tool_input: { action: 'start' },
        tool_response: [
          { text: JSON.stringify({ sessionId: 'agex_session_tool' }) },
        ],
      }),
      {
        ...deps2,
        env: noEnv,
        hasT3Ancestor: async () => true,
      }
    )
    for (let i = 0; i < 100 && delivered2.length === 0; i++)
      await new Promise((resolve) => setTimeout(resolve, 25))
    expect(
      delivered2.find(
        (op) => op.kind === 'bind' && op.executionId === 'agex_session_tool'
      )?.body
    ).toMatchObject({
      provider: 't3',
    })
  } finally {
    await daemon2?.stop()
  }
})

it('does not register a pid or observed daemon watcher from a delegated worker hook', async () => {
  const deps = await setup()
  const env = {
    ...deps.env,
    PROJECTS_DAEMON: '',
    PROJECTS_DAEMON_DIR: join(deps.homeDir, 'daemon'),
    PROJECTS_EXECUTION_ID: 'agex_delegated_owner',
    PROJECTS_DELEGATION_TOKEN: 'pjdt_scoped',
    PROJECTS_BRIEF_ID: 'impbrf_180',
  }
  const daemon = await runDaemon({
    homeDir: deps.homeDir,
    env,
    version: 'test',
    api: () => null,
  })
  try {
    await runHook(
      'claude-code',
      'SessionStart',
      JSON.stringify({ session_id: 'nested_claude_usage' }),
      { ...deps, env }
    )
    expect(await readPidEntry(deps.homeDir, process.pid)).toBeNull()
    const { createDaemonClient, daemonPaths } =
      await import('@876/projects/agent-daemon')
    const client = createDaemonClient(daemonPaths(deps.homeDir, env).socket)
    const status = await client.call('status', {})
    expect(status.processes).toEqual([])
  } finally {
    await daemon?.stop()
  }
})
it('does not adopt an inherited execution or parent as its own (PROJ-220)', async () => {
  for (const harness of ['claude-code', 'codex', 'agy'] as const) {
    const deps = await setup()
    deps.env.PROJECTS_EXECUTION_ID = 'agex_stale'
    deps.env.PROJECTS_PARENT_SESSION = 'agex_stale_parent'
    await runHook(
      harness,
      'SessionStart',
      JSON.stringify({ session_id: 'direct', source: 'startup' }),
      deps
    )
    await runHook(
      harness,
      'UserPromptSubmit',
      JSON.stringify({ session_id: 'direct', prompt: 'hello' }),
      deps
    )
    const state = await readState(deps.homeDir, 'direct')
    expect(state?.sessionId).not.toBe('agex_stale')
    expect(state?.parentNativeId).toBeUndefined()
    for (const call of (deps.api.start as ReturnType<typeof vi.fn>).mock
      .calls as unknown[][])
      expect(call[0]).not.toHaveProperty('parent')
    expect(deps.api.update).not.toHaveBeenCalledWith(
      'agex_stale',
      expect.anything()
    )
  }
})
it('does not register a direct Antigravity print command that inherits a parent', async () => {
  const deps = await setup()
  const env = {
    ...deps.env,
    PROJECTS_DAEMON: 'off',
    PROJECTS_PARENT_SESSION: 'agex_parent',
  }
  const direct = {
    ...deps,
    env,
    readInvocationArgs: async () => [
      'agy',
      '--model',
      'test-model',
      '--print',
      'reply ok',
    ],
  }
  for (const event of ['SessionStart', 'PreInvocation', 'Stop']) {
    await runHook(
      'agy',
      event,
      JSON.stringify({ conversationId: 'direct-probe', prompt: 'reply ok' }),
      direct
    )
  }
  expect(deps.api.start).not.toHaveBeenCalled()
  expect(deps.api.update).not.toHaveBeenCalled()
  expect(deps.api.end).not.toHaveBeenCalled()
  expect(await readPidEntry(deps.homeDir, process.pid)).toBeNull()

  await runHook('agy', 'SessionStart', '{"conversationId":"managed-print"}', {
    ...direct,
    env: {
      ...env,
      PROJECTS_EXECUTION_ID: 'agex_managed',
      PROJECTS_LAUNCHED_BY: 'eight76',
    },
  })
  expect((await readState(deps.homeDir, 'managed-print'))?.sessionId).toBe(
    'agex_managed'
  )
  expect(deps.api.update).toHaveBeenCalledWith(
    'agex_managed',
    expect.anything()
  )
})

it('still adopts the execution of a launched worker', async () => {
  const deps = await setup()
  deps.env.PROJECTS_EXECUTION_ID = 'agex_worker'
  deps.env.PROJECTS_PARENT_SESSION = 'agex_orch'
  deps.env.PROJECTS_LAUNCHED_BY = 'eight76'
  await runHook(
    'codex',
    'SessionStart',
    JSON.stringify({ session_id: 'worker', source: 'startup' }),
    deps
  )
  expect((await readState(deps.homeDir, 'worker'))?.sessionId).toBe(
    'agex_worker'
  )
})

it('does not register a process the harness tools started as a worker (defect G)', async () => {
  const deps = await setup()
  const { PROJECTS_PARENT_SESSION: _parent, ...env } = deps.env
  const startTime = await processStartTime(process.ppid)
  // The orchestrator is an ancestor process, but it recorded no delegate launch.
  await registerPid(deps.homeDir, {
    pid: process.ppid,
    startTime: startTime!,
    harness: 'claude-code',
    nativeSessionId: 'orchestrator',
    nativeRef: 'claude-code:orchestrator',
    executionId: 'agex_orchestrator',
    cwd: deps.homeDir,
    registeredAt: Date.now(),
  })
  await runHook(
    'claude-code',
    'SessionStart',
    JSON.stringify({ session_id: 'tool-subprocess', source: 'startup' }),
    { ...deps, env }
  )
  expect(deps.api.start).not.toHaveBeenCalled()
  expect(
    (await readState(deps.homeDir, 'tool-subprocess'))?.parentNativeId
  ).toBeUndefined()
})

it('keeps a resumed Claude Code session with leaked same-harness PROJECTS_PARENT_SESSION as a top-level orchestrator and restores presence', async () => {
  const deps = await setup()
  await writeState(deps.homeDir, '0384da93-orig', {
    harness: 'claude-code',
    sessionId: 'agex_orig',
  })
  const env = {
    ...deps.env,
    PROJECTS_PARENT_SESSION: 'claude-code:0384da93-orig',
    PROJECTS_PROJECT_KEY: 'PROJ',
  }
  await runHook(
    'claude-code',
    'SessionStart',
    JSON.stringify({ session_id: '2123c378-resumed', source: 'resume' }),
    { ...deps, env }
  )
  // Top-level orchestrator start (no parent, unplanned bucket, includes PID + pidStartTime).
  expect(deps.api.start).toHaveBeenCalledTimes(1)
  const startArg = (deps.api.start as ReturnType<typeof vi.fn>).mock
    .calls[0]![0] as Record<string, unknown>
  expect(startArg).not.toHaveProperty('parent')
  expect(startArg).toMatchObject({
    nativeRef: 'claude-code:2123c378-resumed',
    unplanned: true,
    projectKey: 'PROJ',
    pid: process.pid,
    pidStartTime: expect.any(String),
  })
  // Session state file is written for the resumed native session with no parentNativeId.
  const resumedState = await readState(deps.homeDir, '2123c378-resumed')
  expect(resumedState?.sessionId).toBe('agex_child')
  expect(resumedState?.parentNativeId).toBeUndefined()
  // CLAUDE_ENV_FILE has only the current session's PROJECTS_PARENT_SESSION.
  await runHook(
    'claude-code',
    'SessionStart',
    JSON.stringify({ session_id: '9999aaaa-next', source: 'startup' }),
    { ...deps, env }
  )
  expect(await readFile(deps.env.CLAUDE_ENV_FILE, 'utf8')).toBe(
    'export PROJECTS_PARENT_SESSION=claude-code:9999aaaa-next\n'
  )
})

it('checks server liveness for an existing session file on SessionStart and starts a new session when it has ended', async () => {
  const deps = await setup()
  const isOpen = vi.fn(async () => false)
  const api: HookSessionApi = {
    ...deps.api,
    isOpen,
    start: vi.fn(async () => ({ id: 'agex_replacement' })),
  }
  await writeState(deps.homeDir, 'existing-native', {
    harness: 'claude-code',
    sessionId: 'agex_ended',
    parentNativeId: 'stale-parent',
  })
  await runHook(
    'claude-code',
    'SessionStart',
    JSON.stringify({ session_id: 'existing-native', source: 'startup' }),
    {
      ...deps,
      api,
      env: { ...deps.env, PROJECTS_PROJECT_KEY: 'PROJ' },
    }
  )
  expect(isOpen).toHaveBeenCalledWith('agex_ended')
  expect(api.start).toHaveBeenCalledWith(
    expect.objectContaining({
      nativeRef: 'claude-code:existing-native',
      unplanned: true,
      projectKey: 'PROJ',
      pid: process.pid,
    })
  )
  const updated = await readState(deps.homeDir, 'existing-native')
  expect(updated?.sessionId).toBe('agex_replacement')
  expect(updated?.parentNativeId).toBeUndefined()
  const pidEntry = await readPidEntry(deps.homeDir, process.pid)
  expect(pidEntry?.executionId).toBe('agex_replacement')
})

it('keeps identities separate when two Claude conversations inherit one launch and Stop repairs drift', async () => {
  const deps = await setup()
  deps.env.PROJECTS_EXECUTION_ID = 'agex_primary'
  deps.env.PROJECTS_LAUNCHED_BY = 'eight76'
  deps.api.inspectIdentity = vi.fn(async () => ({
    nativeRef: 'claude-code:primary',
    model: 'claude-stale',
    effort: null,
  }))
  await writeState(deps.homeDir, 'primary', {
    harness: 'claude-code',
    sessionId: 'agex_primary',
    model: 'claude-correct',
    effort: 'high',
  })
  await writeState(deps.homeDir, 'secondary', {
    harness: 'claude-code',
    sessionId: 'agex_primary',
    model: 'claude-other',
  })
  await runHook(
    'claude-code',
    'SessionEnd',
    JSON.stringify({
      session_id: 'secondary',
    }),
    deps
  )
  expect(deps.api.end).not.toHaveBeenCalled()

  await runHook(
    'claude-code',
    'Stop',
    JSON.stringify({
      session_id: 'secondary',
      model: 'claude-other',
      stop_hook_active: true,
    }),
    deps
  )
  expect(deps.api.update).not.toHaveBeenCalled()

  await runHook(
    'claude-code',
    'Stop',
    JSON.stringify({
      session_id: 'primary',
      model: 'claude-correct',
      stop_hook_active: true,
    }),
    deps
  )
  expect(deps.api.inspectIdentity).toHaveBeenCalledTimes(3)
  expect(deps.api.update).toHaveBeenCalledExactlyOnceWith(
    'agex_primary',
    expect.objectContaining({
      identityNativeRef: 'claude-code:primary',
      identityNativePid: process.pid,
      identity: expect.objectContaining({
        model: 'claude-correct',
        reasoningEffort: 'high',
      }),
    })
  )
})
