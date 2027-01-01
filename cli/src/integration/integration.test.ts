import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  readFileSync as read,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import { writeAccountsConfig } from '../daemon/accounts.js'
import type { HostEnvironment } from '../env.js'
import {
  credentialsPath,
  readCredentials,
  writeCredentials,
} from './credentials.js'
import { runIntegrationCommand, type IntegrationIo } from './commands.js'
import { runDoctor } from './doctor.js'
import {
  hookCommand,
  hooksPresent,
  mergeHooks,
  staleHookMatchers,
  opencodePluginSource,
} from './hook-config.js'
import type { HookSessionApi } from './hook-client.js'
import {
  extractSessionId,
  applyTaskTool,
  mapNativeTodos,
  normalizeHookPayload,
} from './hook-normalize.js'
import {
  ACTIVE_LINE,
  GUIDANCE_NUDGE,
  contextOutput,
  handBackEnd,
  runHook,
} from './hook-run.js'
import { transcriptModel } from './hook-identity.js'
import { readState, writeState } from '@876/projects/agent-session-state'
import {
  detectTargets,
  hasHooks,
  lacksRecordCheck,
  mcpLaunch,
  setupTarget,
  SETUP_TARGETS,
} from './setup.js'

vi.mock('@876/projects/agent-lineage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@876/projects/agent-lineage')>()),
  findHarnessPid: async () => null,
}))

const home = () => mkdtempSync(join(tmpdir(), 'eight76-'))
const envFor = (homeDir: string): HostEnvironment => ({
  homeDir,
  pathDirs: [],
  platform: 'linux',
  pathSeparator: ':',
})

function mockApi() {
  const calls: [string, ...unknown[]][] = []
  const open = new Set<string>()
  let n = 0
  const workers: {
    id: string
    parent: string
    startedAt: number
    briefTitle?: string
  }[] = []
  const api: HookSessionApi = {
    async start(input) {
      const id = `ses_${++n}`
      open.add(id)
      calls.push(['start', input])
      return { id }
    },
    async update(id, input) {
      calls.push(['update', id, input])
    },
    async listWorkers(parentId) {
      return workers
        .filter((w) => w.parent === parentId && open.has(w.id))
        .map(({ id, startedAt, briefTitle }) => ({ id, startedAt, briefTitle }))
    },
    async isOpen(id) {
      return open.has(id)
    },
    async unseenNotices() {
      return []
    },
    async markNoticesSeen() {
      return []
    },
    async end(id, input) {
      open.delete(id)
      calls.push(['end', id, input])
    },
    async connected() {},
    async recover() {},
  }
  return { api, calls, open, workers }
}

describe('Claude sub-agent session calls', () => {
  it('rebinds start and task updates to the execution created at SubagentStart', async () => {
    const h = home()
    const { api, calls } = mockApi()
    await writeState(h, 'p', { harness: 'claude-code', sessionId: 'root' })
    const deps = { homeDir: h, env: {}, api }
    const start = await runHook(
      'claude-code',
      'SubagentStart',
      JSON.stringify({
        session_id: 'p',
        agent_id: 'agent-a',
        agent_type: 'reviewer',
      }),
      deps
    )
    expect(JSON.parse(start).hookSpecificOutput).toEqual({
      hookEventName: 'SubagentStart',
      additionalContext: expect.stringMatching(
        /session ses_1.*Do not start another session.*tasks in projects_session update/
      ),
    })
    const invoke = (input: object) =>
      runHook(
        'claude-code',
        'PreToolUse',
        JSON.stringify({
          session_id: 'p',
          agent_id: 'agent-a',
          tool_name: 'mcp__876-projects__projects_session',
          tool_input: input,
        }),
        deps
      )
    const tasks = [{ title: 'Review changes', status: 'in_progress' }]
    const rebound = JSON.parse(
      await invoke({
        action: 'start',
        parent: 'root',
        issue: 'PROJ-1',
        title: 'Review',
        stage: 'reviewing',
        tasks,
      })
    )
    expect(rebound.hookSpecificOutput).toEqual({
      hookEventName: 'PreToolUse',
      updatedInput: {
        action: 'update',
        session: 'ses_1',
        title: 'Review',
        stage: 'reviewing',
        tasks,
      },
    })
    const update = JSON.parse(await invoke({ action: 'update', tasks }))
    expect(update.hookSpecificOutput.updatedInput).toEqual({
      action: 'update',
      session: 'ses_1',
      tasks,
    })
    expect(calls.filter(([kind]) => kind === 'start')).toHaveLength(1)
    expect(
      JSON.parse(await invoke({ action: 'end' })).hookSpecificOutput
        .updatedInput
    ).toEqual({ action: 'end', session: 'ses_1' })
    await runHook(
      'claude-code',
      'PostToolUse',
      JSON.stringify({
        session_id: 'p',
        agent_id: 'agent-a',
        tool_name: 'Read',
        tool_input: { file_path: '/tmp/source.ts' },
      }),
      deps
    )
    expect(calls).toContainEqual([
      'update',
      'ses_1',
      {
        activity: expect.objectContaining({ source: 'tool' }),
      },
    ])
  })
})

describe('session binding', () => {
  it('child projects_session start does not rebind the caller', async () => {
    const h = home()
    const { api } = mockApi()
    await writeState(h, 'p', { harness: 'claude-code', sessionId: 'ses_root' })
    await runHook(
      'claude-code',
      'PostToolUse',
      JSON.stringify({
        session_id: 'p',
        tool_name: 'mcp__876-projects__projects_session',
        tool_input: { action: 'start', parent: 'ses_root', role: 'worker' },
        tool_response: { structuredContent: { sessionId: 'ses_worker' } },
      }),
      { homeDir: h, env: {}, api }
    )
    expect((await readState(h, 'p'))?.sessionId).toBe('ses_root')
  })

  it('subagent start reuses a fresh unbound precreated worker', async () => {
    const h = home()
    const { api, calls, open, workers } = mockApi()
    await writeState(h, 'p', { harness: 'claude-code', sessionId: 'ses_root' })
    open.add('ses_root')
    open.add('w1')
    open.add('old')
    workers.push(
      { id: 'old', parent: 'ses_root', startedAt: Date.now() - 3_600_000 },
      {
        id: 'w1',
        parent: 'ses_root',
        startedAt: Date.now() - 1000,
        briefTitle: 'Authoritative Brief title',
      }
    )
    const payload = JSON.stringify({
      session_id: 'p',
      agent_id: 'a1',
      agent_type: 'worker',
    })
    await runHook('claude-code', 'SubagentStart', payload, {
      homeDir: h,
      env: {},
      api,
    })
    expect((await readState(h, 'p'))?.children).toEqual({ a1: 'w1' })
    expect(calls.some((c) => c[0] === 'start')).toBe(false)
    expect(calls).toContainEqual([
      'update',
      'w1',
      expect.objectContaining({ title: 'Authoritative Brief title' }),
    ])
    await runHook(
      'claude-code',
      'SubagentStart',
      JSON.stringify({ session_id: 'p', agent_id: 'a2', agent_type: 'worker' }),
      { homeDir: h, env: {}, api }
    )
    expect(calls.filter((c) => c[0] === 'start')).toHaveLength(1)
  })
})

describe('payload normalizers', () => {
  it('claude-code', () => {
    expect(
      normalizeHookPayload('claude-code', 'SessionStart', {
        session_id: 's1',
        source: 'compact',
        model: 'claude-opus-4',
      })
    ).toEqual({
      kind: 'session-start',
      nativeId: 's1',
      source: 'compact',
      model: 'claude-opus-4',
      effort: undefined,
    })
    expect(
      normalizeHookPayload('claude-code', 'SubagentStart', {
        session_id: 's1',
        agent_id: 'a1',
        agent_type: 'Explore',
      })
    ).toMatchObject({
      kind: 'subagent-start',
      agentId: 'a1',
      agentType: 'Explore',
    })
  })
  it('codex, cursor, agy, opencode spellings', () => {
    expect(
      normalizeHookPayload('codex', 'subagent_stop', {
        session_id: 'c',
        agent_id: 'x',
      })
    ).toMatchObject({ kind: 'subagent-stop' })
    expect(
      normalizeHookPayload('cursor', 'postToolUse', {
        conversation_id: 'cur',
        tool_name: 'TodoWrite',
        tool_input: {},
      })
    ).toMatchObject({ kind: 'tool', nativeId: 'cur' })
    expect(
      normalizeHookPayload('agy', 'PostToolUse', {
        conversationId: 'g',
        toolCall: { name: 'run_command', args: { CommandLine: 'pnpm test' } },
      })
    ).toMatchObject({ kind: 'tool' })
    expect(
      normalizeHookPayload('agy', 'PreInvocation', {
        conversationId: 'g',
        modelName: 'gemini-actual',
      })
    ).toEqual({
      kind: 'identity',
      nativeId: 'g',
      model: 'gemini-actual',
    })
    expect(
      normalizeHookPayload('opencode', 'SessionEnd', { session_id: 'o' })
    ).toEqual({
      kind: 'session-end',
      nativeId: 'o',
    })
  })
  it('turns Stop into an identity refresh only when it can carry one', () => {
    expect(
      normalizeHookPayload('claude-code', 'Stop', { session_id: 's' })
    ).toEqual({ kind: 'ignore' })
    expect(
      normalizeHookPayload('claude-code', 'Stop', {
        session_id: 's',
        transcript_path: '/t.jsonl',
      })
    ).toMatchObject({
      kind: 'identity',
      nativeId: 's',
      transcriptPath: '/t.jsonl',
    })
  })
  it('reads the exact model from the transcript tail, skipping synthetic entries', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'transcript-'))
    const path = join(dir, 'session.jsonl')
    writeFileSync(
      path,
      [
        JSON.stringify({ message: { model: 'claude-sonnet-5-5' } }),
        'x'.repeat(70 * 1024),
        JSON.stringify({ message: { model: 'claude-opus-5-5' } }),
        JSON.stringify({ message: { model: '<synthetic>' } }),
      ].join('\n')
    )
    expect(await transcriptModel(path)).toBe('claude-opus-5-5')
    expect(await transcriptModel(join(dir, 'missing.jsonl'))).toBeUndefined()
    expect(await transcriptModel(undefined)).toBeUndefined()
  })
  it('ignores unknown events and payloads without a session id', () => {
    expect(normalizeHookPayload('claude-code', 'SessionEnd', {})).toEqual({
      kind: 'ignore',
    })
  })
})

describe('incremental task tools', () => {
  it('rebuilds a Claude Code plan from TaskCreate and TaskUpdate', () => {
    let list = applyTaskTool(
      'TaskCreate',
      { subject: 'Read the spec' },
      { task: { id: '1', subject: 'Read the spec' } }
    )!
    list = applyTaskTool(
      'TaskCreate',
      { subject: 'Fix the card' },
      'Task #2 created successfully',
      list
    )!
    list = applyTaskTool(
      'TaskUpdate',
      { taskId: '1', status: 'completed' },
      {},
      list
    )!
    list = applyTaskTool(
      'TaskUpdate',
      { taskId: 2, status: 'in_progress', subject: 'Fix the live card' },
      {},
      list
    )!
    expect(list).toEqual([
      { id: '1', title: 'Read the spec', status: 'done' },
      { id: '2', title: 'Fix the live card', status: 'in_progress' },
    ])
    expect(
      applyTaskTool('TaskUpdate', { taskId: '1', status: 'deleted' }, {}, list)
    ).toEqual([list[1]])
  })
  it('ignores other tools and updates to unknown tasks', () => {
    expect(applyTaskTool('Bash', {}, {})).toBeNull()
    expect(
      applyTaskTool('TaskUpdate', { taskId: '9', status: 'completed' }, {}, [])
    ).toBeNull()
    expect(applyTaskTool('TaskCreate', {}, {})).toBeNull()
  })
})

describe('todo mapping and binding', () => {
  it('maps native todo tools', () => {
    expect(
      mapNativeTodos('TodoWrite', {
        todos: [
          { content: 'a', status: 'completed', activeForm: 'A' },
          { content: 'b', status: 'in_progress' },
          { content: 'c', status: 'pending' },
        ],
      })
    ).toEqual([
      { title: 'a', status: 'done', activeForm: 'A' },
      { title: 'b', status: 'in_progress' },
      { title: 'c', status: 'pending' },
    ])
    expect(
      mapNativeTodos('update_plan', {
        plan: [{ step: 'x', status: 'completed' }],
      })
    ).toEqual([{ title: 'x', status: 'done' }])
    expect(
      mapNativeTodos('write_todos', {
        todos: [{ description: 'y', status: 'cancelled' }],
      })
    ).toEqual([{ title: 'y', status: 'skipped' }])
    expect(mapNativeTodos('Bash', { todos: [] })).toBeNull()
  })
  it('extracts sessionId from structured and text MCP responses', () => {
    expect(
      extractSessionId({ structuredContent: { sessionId: 'ses_a' } })
    ).toBe('ses_a')
    expect(
      extractSessionId({
        content: [{ type: 'text', text: '{"sessionId":"ses_b"}' }],
      })
    ).toBe('ses_b')
    expect(extractSessionId('nothing')).toBeNull()
  })
  it('binds on projects_session start and updates the bound session on todo writes', async () => {
    const h = home()
    const { api, calls } = mockApi()
    const deps = { homeDir: h, env: {}, api }
    await runHook(
      'claude-code',
      'PostToolUse',
      JSON.stringify({
        session_id: 'n1',
        tool_name: 'mcp__876-projects__projects_session',
        tool_input: { action: 'start' },
        tool_response: { structuredContent: { sessionId: 'ses_bound' } },
      }),
      deps
    )
    expect((await readState(h, 'n1'))?.sessionId).toBe('ses_bound')
    await runHook(
      'claude-code',
      'PostToolUse',
      JSON.stringify({
        session_id: 'n1',
        tool_name: 'TodoWrite',
        tool_input: { todos: [{ content: 'a', status: 'pending' }] },
      }),
      deps
    )
    expect(calls).toEqual([
      [
        'update',
        'ses_bound',
        { identity: { harness: 'claude-code', source: 'observed' } },
      ],
      ['update', 'ses_bound', { tasks: [{ title: 'a', status: 'pending' }] }],
    ])
  })
  it('starts and binds a session from the todo list when none is bound', async () => {
    const h = home()
    const { api, calls } = mockApi()
    await runHook(
      'codex',
      'PostToolUse',
      JSON.stringify({
        session_id: 'n2',
        tool_name: 'update_plan',
        tool_input: {
          plan: [
            { step: 'one', status: 'completed' },
            { step: 'two', status: 'in_progress' },
          ],
        },
      }),
      { homeDir: h, env: { PROJECTS_PROJECT_KEY: 'WEB' }, api }
    )
    expect(calls[0]).toMatchObject([
      'start',
      { title: 'two', plan: ['one', 'two'], projectKey: 'WEB' },
    ])
    expect(calls[1]![0]).toBe('update')
    expect((await readState(h, 'n2'))?.sessionId).toBe('ses_1')
  })
  it('records observed model on session start', async () => {
    const h = home()
    await runHook(
      'claude-code',
      'SessionStart',
      JSON.stringify({ session_id: 'n3', model: 'm', source: 'startup' }),
      {
        homeDir: h,
        env: {},
        api: null,
      }
    )
    expect(await readState(h, 'n3')).toMatchObject({
      harness: 'claude-code',
      model: 'm',
    })
  })
})

describe('child sessions', () => {
  it('starts a child under the bound session and ends it on stop', async () => {
    const h = home()
    const { api, calls, open } = mockApi()
    await writeState(h, 'p', {
      harness: 'claude-code',
      sessionId: 'ses_root',
      model: 'opus',
    })
    open.add('ses_root')
    const deps = { homeDir: h, env: {}, api }
    await runHook(
      'claude-code',
      'SubagentStart',
      JSON.stringify({
        session_id: 'p',
        agent_id: 'a1',
        agent_type: 'reviewer',
      }),
      deps
    )
    expect(calls[0]).toMatchObject([
      'start',
      {
        parent: { sessionId: 'ses_root' },
        identity: { role: 'reviewer', harness: 'claude-code' },
      },
    ])
    expect(
      (calls[0]![1] as { identity: { model?: string } }).identity.model
    ).toBeUndefined()
    await runHook(
      'claude-code',
      'SubagentStop',
      JSON.stringify({ session_id: 'p', agent_id: 'a1' }),
      deps
    )
    expect(calls[1]).toMatchObject(['end', 'ses_1', { outcome: 'completed' }])
  })
  it('titles a sub-agent from its type, with the model it was given, and ends it with an outcome on stop', async () => {
    const h = home()
    const { api, calls, open } = mockApi()
    await writeState(h, 'p', { harness: 'claude-code', sessionId: 'ses_root' })
    open.add('ses_root')
    const deps = { homeDir: h, env: {}, api }
    await runHook(
      'claude-code',
      'PreToolUse',
      JSON.stringify({
        session_id: 'p',
        tool_name: 'Agent',
        tool_use_id: 'tu1',
        tool_input: {
          description: 'Find the retry loop',
          subagent_type: 'Explore',
          model: 'haiku',
        },
      }),
      deps
    )
    await runHook(
      'claude-code',
      'SubagentStart',
      JSON.stringify({
        session_id: 'p',
        agent_id: 'a1',
        agent_type: 'Explore',
      }),
      deps
    )
    expect(calls[0]).toMatchObject([
      'start',
      {
        title: 'Explore sub-agent',
        identity: { model: 'haiku', role: 'Explore' },
      },
    ])
    await runHook(
      'claude-code',
      'SubagentStop',
      JSON.stringify({ session_id: 'p', agent_id: 'a1' }),
      deps
    )
    expect(calls[1]).toEqual([
      'end',
      'ses_1',
      { outcome: 'completed', summary: 'Sub-agent finished' },
    ])
    // A stopped sub-agent is no longer tracked, so nothing ends it a second time.
    expect((await readState(h, 'p'))?.children?.a1).toBeUndefined()
  })
  it.each([
    [
      { error: 'API Error: 529 overloaded' },
      {
        outcome: 'failed',
        summary: 'Sub-agent failed: API Error: 529 overloaded',
        endReason: 'crashed',
        endDetail: 'API Error: 529 overloaded',
      },
    ],
    [
      { error: 'Interrupted by user', is_interrupt: true },
      {
        outcome: 'cancelled',
        summary: 'Sub-agent was interrupted before it finished',
        endReason: 'canceled',
        endDetail: 'Interrupted by user',
      },
    ],
  ])(
    'ends a sub-agent whose Agent call failed with the reason (PROJ-218): %o',
    async (failure, expected) => {
      const h = home()
      const { api, calls, open } = mockApi()
      await writeState(h, 'p', {
        harness: 'claude-code',
        sessionId: 'ses_root',
      })
      open.add('ses_root')
      const deps = { homeDir: h, env: {}, api }
      await runHook(
        'claude-code',
        'PreToolUse',
        JSON.stringify({
          session_id: 'p',
          tool_name: 'Agent',
          tool_use_id: 'tu1',
          tool_input: { description: 'Review', subagent_type: 'reviewer' },
        }),
        deps
      )
      await runHook(
        'claude-code',
        'SubagentStart',
        JSON.stringify({ session_id: 'p', agent_id: 'a1' }),
        deps
      )
      expect((await readState(h, 'p'))?.childToolUses).toEqual({ tu1: 'a1' })
      // The failure names only the tool call, never the sub-agent id.
      await runHook(
        'claude-code',
        'PostToolUseFailure',
        JSON.stringify({
          session_id: 'p',
          tool_name: 'Agent',
          tool_use_id: 'tu1',
          tool_input: { description: 'Review', subagent_type: 'reviewer' },
          ...failure,
        }),
        deps
      )
      expect(calls.filter(([kind]) => kind === 'end')).toEqual([
        ['end', 'ses_1', expected],
      ])
      const state = await readState(h, 'p')
      expect(state?.children?.a1).toBeUndefined()
      expect(state?.childToolUses).toEqual({})
    }
  )
  it('keeps a sub-agent whose end failed so session end retries it (PROJ-218)', async () => {
    const h = home()
    const { api, calls, open } = mockApi()
    await writeState(h, 'p', {
      harness: 'claude-code',
      sessionId: 'ses_root',
      children: { a1: 'ses_child' },
    })
    open.add('ses_root')
    open.add('ses_child')
    const end = api.end
    let refuse = true
    api.end = async (id, input) => {
      if (refuse) throw new Error('projects/forbidden')
      return end(id, input)
    }
    const deps = { homeDir: h, env: {}, api }
    await runHook(
      'claude-code',
      'SubagentStop',
      JSON.stringify({ session_id: 'p', agent_id: 'a1' }),
      deps
    )
    expect((await readState(h, 'p'))?.children?.a1).toBe('ses_child')
    refuse = false
    await runHook(
      'claude-code',
      'SessionEnd',
      JSON.stringify({ session_id: 'p' }),
      deps
    )
    expect(calls).toContainEqual([
      'end',
      'ses_child',
      { outcome: 'completed', summary: 'Session ended' },
    ])
  })
  it('leaves a sub-agent open while its Agent call only launched it in the background', () => {
    expect(handBackEnd({ status: 'async_launched' })).toBeNull()
    expect(handBackEnd({ status: 'completed' })).toEqual({
      outcome: 'completed',
      summary: 'Sub-agent finished',
    })
  })
  it('session end closes the bound session only if still open', async () => {
    const h = home()
    const { api, calls, open } = mockApi()
    await writeState(h, 'q', { harness: 'codex', sessionId: 'ses_x' })
    await runHook('codex', 'SessionEnd', JSON.stringify({ session_id: 'q' }), {
      homeDir: h,
      env: {},
      api,
    })
    expect(calls).toEqual([])
    expect(await readState(h, 'q')).toBeNull()
    await writeState(h, 'q', { harness: 'codex', sessionId: 'ses_y' })
    open.add('ses_y')
    await runHook('codex', 'SessionEnd', JSON.stringify({ session_id: 'q' }), {
      homeDir: h,
      env: {},
      api,
    })
    expect(calls).toEqual([
      ['end', 'ses_y', { outcome: 'completed', summary: 'Session ended' }],
    ])
  })
})

describe('compaction output', () => {
  it('has the harness-specific shape and the exact line', async () => {
    const line = ACTIVE_LINE('ses_1')
    expect(line).toBe(
      '876 session ses_1 is active; your todo updates sync automatically. End with projects_session end.'
    )
    expect(
      JSON.parse(contextOutput('claude-code', 'session-start', line))
    ).toEqual({
      hookSpecificOutput: {
        hookEventName: 'SessionStart',
        additionalContext: line,
      },
    })
    expect(contextOutput('claude-code', 'pre-compact', line)).toBe(line)
    expect(
      JSON.parse(contextOutput('codex', 'post-compact', line))
        .hookSpecificOutput.hookEventName
    ).toBe('PostCompact')
    expect(JSON.parse(contextOutput('cursor', 'session-start', line))).toEqual({
      additional_context: line,
    })
    const h = home()
    await writeState(h, 'z', { harness: 'claude-code', sessionId: 'ses_1' })
    const out = await runHook(
      'claude-code',
      'SessionStart',
      JSON.stringify({ session_id: 'z', source: 'compact' }),
      { homeDir: h, env: {}, api: null }
    )
    expect(JSON.parse(out).hookSpecificOutput.additionalContext).toBe(
      `${GUIDANCE_NUDGE} ${line}`
    )
    const none = await runHook(
      'claude-code',
      'PreCompact',
      JSON.stringify({ session_id: 'unbound' }),
      { homeDir: h, env: {}, api: null }
    )
    expect(none).toBe('')
  })
})

describe('never blocks', () => {
  it('swallows api errors, bad json and times out', async () => {
    const h = home()
    const failing: HookSessionApi = {
      listWorkers: () => Promise.reject(new Error('boom')),
      start: () => Promise.reject(new Error('boom')),
      update: () => Promise.reject(new Error('boom')),
      isOpen: () => Promise.reject(new Error('boom')),
      unseenNotices: () => Promise.reject(new Error('boom')),
      markNoticesSeen: () => Promise.reject(new Error('boom')),
      end: () => Promise.reject(new Error('boom')),
      connected: () => Promise.reject(new Error('boom')),
      recover: () => Promise.reject(new Error('boom')),
    }
    const payload = JSON.stringify({
      session_id: 'f',
      tool_name: 'TodoWrite',
      tool_input: { todos: [{ content: 'a', status: 'pending' }] },
    })
    await expect(
      runHook('claude-code', 'PostToolUse', payload, {
        homeDir: h,
        env: { PROJECTS_PROJECT_KEY: 'W' },
        api: failing,
      })
    ).resolves.toBe('')
    await expect(
      runHook('claude-code', 'PostToolUse', '{not json', {
        homeDir: h,
        env: {},
        api: failing,
      })
    ).resolves.toBe('')
    const hang: HookSessionApi = {
      ...failing,
      start: () => new Promise(() => {}),
      update: () => new Promise(() => {}),
    }
    const t0 = Date.now()
    await expect(
      runHook('claude-code', 'PostToolUse', payload, {
        homeDir: h,
        env: { PROJECTS_PROJECT_KEY: 'W' },
        api: hang,
        timeoutMs: 100,
      })
    ).resolves.toBe('')
    expect(Date.now() - t0).toBeLessThan(1000)
  })
  it('the hook command always exits 0', async () => {
    const out: string[] = []
    const io = {
      log: (m: string) => out.push(m),
      readStdin: () => Promise.reject(new Error('x')),
      env: {},
    } as unknown as IntegrationIo
    expect(
      await runIntegrationCommand(
        'hook',
        ['claude-code', 'SessionStart'],
        envFor(home()),
        io
      )
    ).toBe(0)
  })
})

describe('credentials', () => {
  it.each([
    ['--url', 'standard', 'will use this login on next start'],
    ['--url', 'inherited key present', 'will use this login on next start'],
    ['--api-url', 'override', 'will use those settings'],
    ['--projects-url', 'old wrapper', 'still loads mcp/.env'],
  ])(
    'login %s saves the new API and reports how a %s MCP launch will use it',
    async (flag, launch, notice) => {
      const h = home()
      const stored = {
        apiKey: '876_sk_existing',
        apiUrl: 'https://old.test',
        projectsApiUrl: 'https://old.test',
        organizationId: 'org_1',
        projectKey: 'PROJ',
        userId: 'user_1',
      }
      const file = await writeCredentials(h, stored)
      const host = envFor(h)
      if (launch === 'old wrapper') {
        writeFileSync(
          join(h, '876-projects-mcp'),
          '#!/bin/sh\nnode --env-file-if-exists=.env dist/index.js\n',
          { mode: 0o755 }
        )
        host.pathDirs = [h]
      }
      const log = vi.fn()
      const fetch = vi.fn<typeof globalThis.fetch>(async () =>
        Response.json({
          object: 'service-token',
          accessToken: 'signed',
          tokenType: 'Bearer',
          expiresIn: 300,
          expiresAt: Math.floor(Date.now() / 1000) + 300,
          audience: 'projects',
          scopes: [],
          organizationId: 'org_1',
        })
      )
      const io: IntegrationIo = {
        log,
        ask: vi.fn(),
        readStdin: vi.fn(),
        stdinIsTTY: false,
        env: {
          ...(launch === 'override' && {
            PROJECTS_API_URL: stored.projectsApiUrl,
          }),
          ...(launch === 'inherited key present' && {
            PROJECTS_INTERNAL_KEY: '876_sk_stale_shell',
          }),
        },
        fetch,
        cwd: h,
      }
      expect(
        await runIntegrationCommand('login', ['--help'], envFor(h), io)
      ).toBe(0)
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('--url <origin>')
      )
      expect(
        await runIntegrationCommand(
          'login',
          [flag, 'https://new.test/'],
          host,
          io
        )
      ).toBe(0)
      expect(fetch.mock.calls[0]?.[0]).toBe('https://new.test/service-tokens')
      expect(log).toHaveBeenCalledWith(expect.stringContaining(notice))
      expect(io.readStdin).not.toHaveBeenCalled()
      expect(await readCredentials(h)).toMatchObject({
        ...stored,
        apiUrl: 'https://new.test',
        projectsApiUrl: 'https://new.test',
      })
      expect(statSync(file).mode & 0o777).toBe(0o600)
    }
  )

  it('writes 0600 and reads back with defaults', async () => {
    const h = home()
    const path = await writeCredentials(h, {
      apiKey: '876_sk_x',
      apiUrl: 'https://a',
      projectsApiUrl: 'https://p',
      organizationId: 'org',
      userId: 'u',
    })
    expect(statSync(path).mode & 0o777).toBe(0o600)
    expect(await readCredentials(h)).toMatchObject({
      apiKey: '876_sk_x',
      organizationId: 'org',
    })
    expect(await readCredentials(home())).toBeNull()
  })
  it.each([
    [' https://api.example.test ', 'https://api.example.test'],
    [undefined, 'http://localhost:4030'],
  ])(
    'fills missing legacy credential URLs from %s',
    async (configured, expected) => {
      const h = home()
      const file = credentialsPath(h)
      try {
        mkdirSync(join(h, '.config', '876'), { recursive: true })
        writeFileSync(
          file,
          JSON.stringify({ apiKey: '876_sk_x', organizationId: 'org' })
        )
        vi.stubEnv('PROJECTS_API_URL', configured)

        expect(await readCredentials(h)).toMatchObject({
          apiUrl: expected,
          projectsApiUrl: expected,
        })
      } finally {
        vi.unstubAllEnvs()
        rmSync(h, { recursive: true, force: true })
      }
    }
  )
  it('login validates by token exchange and writes the file', async () => {
    const h = home()
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ data: {} }), { status: 401 })
    ) as unknown as typeof fetch
    const logs: string[] = []
    const io = {
      log: (m: string) => logs.push(m),
      ask: async () => '',
      readStdin: async () => '',
      stdinIsTTY: false,
      env: {},
      fetch: fetchMock,
      cwd: h,
    } satisfies IntegrationIo
    const code = await runIntegrationCommand(
      'login',
      ['--key', '876_sk_bad', '--org', 'org_1'],
      envFor(h),
      io
    )
    expect(code).toBe(1)
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:4030/service-tokens',
      expect.anything()
    )
    expect(existsSync(credentialsPath(h))).toBe(false)
    expect(
      await runIntegrationCommand(
        'login',
        ['--key', 'nope', '--org', 'o'],
        envFor(h),
        io
      )
    ).toBe(1)
  })

  it.each([false, true])(
    'logs in with a standalone service key at the default API (explicit URL: %s)',
    async (explicitUrl) => {
      const h = home()
      const key = 'a'.repeat(64)
      const fetch = vi.fn<typeof globalThis.fetch>(async () =>
        Response.json({
          object: 'service-token',
          accessToken: 'signed',
          tokenType: 'Bearer',
          expiresIn: 300,
          expiresAt: Math.floor(Date.now() / 1000) + 300,
          audience: 'projects',
          scopes: [],
          organizationId: 'org_local',
        })
      )
      expect(
        await runIntegrationCommand(
          'login',
          [
            ...(explicitUrl ? ['--url', 'http://localhost:4030'] : []),
            '--key',
            '-',
            '--org',
            'org_local',
          ],
          envFor(h),
          {
            log: vi.fn(),
            ask: vi.fn(),
            readStdin: async () => key,
            stdinIsTTY: false,
            env: {},
            fetch,
            cwd: h,
          }
        )
      ).toBe(0)
      expect(fetch.mock.calls[0]?.[0]).toBe(
        'http://localhost:4030/service-tokens'
      )
      expect(await readCredentials(h)).toMatchObject({
        apiKey: key,
        projectsApiUrl: 'http://localhost:4030',
      })
    }
  )
})

describe('setup', () => {
  const cli = ['eight76']
  const launch = mcpLaunch(null)
  it.each([
    { args: ['--help'], tty: true, expected: 0, prompts: 0 },
    { args: ['-h'], tty: true, expected: 0, prompts: 0 },
    { args: [], tty: true, expected: 0, prompts: 1 },
    { args: [], tty: false, expected: 2, prompts: 0 },
    { args: ['--harness', '--yes'], tty: true, expected: 2, prompts: 0 },
  ])(
    'leaves harness configuration untouched with $args and tty=$tty',
    async ({ args, tty, expected, prompts }) => {
      const h = home()
      mkdirSync(join(h, '.claude'))
      const settings = join(h, '.claude', 'settings.json')
      writeFileSync(settings, '{"theme":"dark"}')
      const ask = vi.fn(async () => '')
      const log = vi.fn()
      const code = await runIntegrationCommand('setup', args, envFor(h), {
        log,
        ask,
        readStdin: async () => '',
        stdinIsTTY: tty,
        env: {},
        cwd: h,
      })
      expect(code).toBe(expected)
      expect(ask).toHaveBeenCalledTimes(prompts)
      if (args.includes('--help') || args.includes('-h'))
        expect(log).toHaveBeenCalledWith(
          expect.stringContaining('Usage: eight76 setup')
        )
      expect(read(settings, 'utf8')).toBe('{"theme":"dark"}')
      expect(existsSync(join(h, '.claude.json'))).toBe(false)
    }
  )

  it('detects agy in dry-run without prompts or config writes', async () => {
    const h = home()
    const config = join(h, '.gemini', 'config', 'mcp_config.json')
    mkdirSync(join(h, '.gemini', 'config'), { recursive: true })
    writeFileSync(config, '{}')
    const log = vi.fn()
    const ask = vi.fn()
    const code = await runIntegrationCommand(
      'setup',
      ['--dry-run'],
      envFor(h),
      {
        log,
        ask,
        readStdin: async () => '',
        stdinIsTTY: false,
        env: {},
        fetch: globalThis.fetch,
        cwd: h,
      }
    )
    expect(code).toBe(0)
    expect(log).toHaveBeenCalledWith(`  agy (Antigravity) at ${config}`)
    expect(ask).not.toHaveBeenCalled()
    expect(read(config, 'utf8')).toBe('{}')
    expect(existsSync(join(h, '.gemini', 'config', 'hooks.json'))).toBe(false)
  })

  it('repairs all registered Claude settings and the active override', async () => {
    const h = home()
    const instances = Object.fromEntries(
      ['a', 'b', 'c', 'd', 'e'].map((id) => [
        id,
        {
          id,
          accountKey: id,
          harness: 'claude',
          configDir: join(h, id),
        },
      ])
    )
    await writeAccountsConfig(h, { accounts: {}, instances })
    const env = envFor(h)
    const targets = (
      await detectTargets(env, { CLAUDE_CONFIG_DIR: join(h, 'a') })
    ).filter(({ target }) => target.id === 'claude-code')
    expect(targets).toHaveLength(5)
    const doctor = () =>
      runDoctor(env, vi.fn(), undefined, null, {
        env: { CLAUDE_CONFIG_DIR: join(h, 'a') },
      })
    const before = await doctor()
    expect(before).toContainEqual(
      expect.objectContaining({ name: 'e hooks', ok: false })
    )
    expect(before).toContainEqual(
      expect.objectContaining({
        name: 'e CLAUDE_CODE_ENABLE_TODO_TOOLS',
        ok: false,
      })
    )
    for (const { target } of targets) {
      const path = target.hooksFile!(h)
      await setupTarget(target, env, { cli, launch })
      expect(hasHooks('claude-code', read(path, 'utf8'))).toBe(true)
      expect(
        JSON.parse(read(path, 'utf8')).env.CLAUDE_CODE_ENABLE_TODO_TOOLS
      ).toBe('1')
      expect((await setupTarget(target, env, { cli, launch })).hooks).toBe(
        'unchanged'
      )
    }
    const after = await doctor()
    expect(after).toContainEqual(
      expect.objectContaining({ name: 'e hooks', ok: true })
    )
    expect(after).toContainEqual(
      expect.objectContaining({
        name: 'e CLAUDE_CODE_ENABLE_TODO_TOOLS',
        ok: true,
      })
    )
  })

  it('detects only harnesses present in HOME', async () => {
    const h = home()
    mkdirSync(join(h, '.claude'))
    mkdirSync(join(h, '.codex'))
    const found = await detectTargets(envFor(h))
    expect(found.map((f) => f.target.id)).toEqual(['claude-code', 'codex'])
  })
  it('is idempotent, backs up changed files, preserves foreign config', async () => {
    const h = home()
    const env = envFor(h)
    mkdirSync(join(h, '.claude'))
    const settings = join(h, '.claude', 'settings.json')
    writeFileSync(
      settings,
      JSON.stringify({
        theme: 'dark',
        env: { OTHER: 'kept' },
        hooks: {
          PostToolUse: [
            {
              matcher: 'Bash',
              hooks: [{ type: 'command', command: 'echo hi' }],
            },
          ],
        },
      })
    )
    writeFileSync(
      join(h, '.claude.json'),
      JSON.stringify({ mcpServers: { other: { command: 'x' } } })
    )
    const target = SETUP_TARGETS.find((t) => t.id === 'claude-code')!
    const first = await setupTarget(target, env, { cli, launch })
    expect(first).toMatchObject({ mcp: 'updated', hooks: 'updated' })
    expect(existsSync(`${settings}.876-backup`)).toBe(true)
    const snapshot = read(settings, 'utf8')
    const parsed = JSON.parse(snapshot)
    expect(parsed.theme).toBe('dark')
    expect(parsed.env).toEqual({
      OTHER: 'kept',
      CLAUDE_CODE_ENABLE_TODO_TOOLS: '1',
    })
    expect(parsed.hooks.PostToolUse).toHaveLength(4)
    expect(parsed.hooks.SubagentStart).toBeDefined()
    expect(
      JSON.parse(read(join(h, '.claude.json'), 'utf8')).mcpServers.other
    ).toBeDefined()
    const second = await setupTarget(target, env, { cli, launch })
    expect(second).toMatchObject({ mcp: 'unchanged', hooks: 'unchanged' })
    expect(read(settings, 'utf8')).toBe(snapshot)
    // switching invocation replaces our entries instead of duplicating them
    await setupTarget(target, env, { cli: ['npx', '-y', 'eight76'], launch })
    expect(JSON.parse(read(settings, 'utf8')).hooks.PostToolUse).toHaveLength(4)
  })
  it('writes codex toml, opencode plugin, cursor, agy and cline entries idempotently', async () => {
    const h = home()
    const env = envFor(h)
    for (const dir of ['.codex', '.cursor', '.gemini']) mkdirSync(join(h, dir))
    mkdirSync(join(h, '.config', 'opencode'), { recursive: true })
    for (const target of SETUP_TARGETS.filter((target) => target.mcpFile)) {
      const a = await setupTarget(target, env, { cli, launch })
      const b = await setupTarget(target, env, { cli, launch })
      expect(a.mcp).toBe('created')
      expect(b.mcp).toBe('unchanged')
      expect(b.hooks === 'unchanged' || b.hooks === 'n/a').toBe(true)
    }
    expect(read(join(h, '.codex', 'config.toml'), 'utf8')).toContain(
      '[mcp_servers."876-projects"]'
    )
    expect(existsSync(join(h, '.codex', 'hooks.json'))).toBe(false)
    const gemini = JSON.parse(read(join(h, '.gemini', 'settings.json'), 'utf8'))
    expect(gemini.mcpServers['876-projects']).toBeDefined()
    expect(gemini.hooks.BeforeAgent[0].hooks[0]).toEqual({
      type: 'command',
      command: 'eight76 hook gemini BeforeAgent',
      timeout: 10000,
    })
    expect(
      normalizeHookPayload('gemini', 'BeforeAgent', {
        session_id: 's',
        prompt: 'work',
      })
    ).toEqual({ kind: 'prompt', nativeId: 's', prompt: 'work' })
    expect(
      JSON.parse(contextOutput('gemini', 'prompt', 'guidance'))
        .hookSpecificOutput.hookEventName
    ).toBe('BeforeAgent')
    expect(
      read(join(h, '.config', 'opencode', 'plugins', 'eight76.js'), 'utf8')
    ).toContain("'opencode'")
    expect(
      JSON.parse(read(join(h, '.cursor', 'hooks.json'), 'utf8')).hooks
        .sessionStart
    ).toHaveLength(1)
    const agy = JSON.parse(
      read(join(h, '.gemini', 'config', 'mcp_config.json'), 'utf8')
    )
    expect(agy.mcpServers['876-projects']).toBeDefined()
    const hooks = JSON.parse(
      read(join(h, '.gemini', 'config', 'hooks.json'), 'utf8')
    )
    expect(hooks.eight76.SessionStart).toHaveLength(1)
    expect(hooks.eight76.PreInvocation).toHaveLength(1)
  })
  it('installs the current Claude to-do matcher and flags retired ones', () => {
    const fresh = mergeHooks('claude-code', undefined, ['eight76'])
    expect(
      (fresh.PostToolUse as { matcher?: string }[]).map((e) => e.matcher)
    ).toContain(
      'TodoWrite|TaskCreate|TaskUpdate|mcp__.*876.*__projects_session'
    )
    expect(staleHookMatchers('claude-code', fresh)).toEqual([])
    const stale = JSON.parse(JSON.stringify(fresh))
    stale.PostToolUse[0].matcher =
      'TodoWrite|TaskCreate|TaskUpdate|mcp__.*876.*__session_start'
    expect(staleHookMatchers('claude-code', stale)).toEqual([
      'TodoWrite|TaskCreate|TaskUpdate|mcp__.*876.*__session_start',
    ])
  })
  it('installs the edit path check for Claude and agy, and replaces or removes it cleanly', () => {
    const pathCheck = (hooks: Record<string, unknown[]>) =>
      (
        hooks.PreToolUse as {
          matcher?: string
          hooks: { command: string; timeout: number; async?: boolean }[]
        }[]
      ).filter((e) =>
        e.hooks.some((h) => h.command.endsWith('hook path-check'))
      )
    const claude = mergeHooks('claude-code', undefined, ['eight76'])
    expect(pathCheck(claude)).toEqual([
      {
        matcher: 'Edit|MultiEdit|Write|NotebookEdit',
        hooks: [
          { type: 'command', command: 'eight76 hook path-check', timeout: 2 },
        ],
      },
    ])
    // Installing again replaces it; it never doubles.
    expect(
      pathCheck(mergeHooks('claude-code', claude, ['node', '/x/cli.js']))
    ).toHaveLength(1)
    expect(
      pathCheck(mergeHooks('claude-code', claude, ['node', '/x/cli.js']))[0]!
        .hooks[0]!.command
    ).toBe('node /x/cli.js hook path-check')
    const agy = mergeHooks('agy', undefined, ['eight76'])
    expect(pathCheck(agy)).toEqual([
      {
        matcher:
          'write_to_file|replace_file_content|multi_replace_file_content',
        hooks: [
          { type: 'command', command: 'eight76 hook path-check', timeout: 2 },
        ],
      },
    ])
    // The entry counts as ours: a foreign hook next to it survives, ours is the one removed.
    const foreign = {
      matcher: 'Edit',
      hooks: [{ type: 'command', command: 'lint' }],
    }
    const mixed = {
      ...claude,
      PreToolUse: [...(claude.PreToolUse as unknown[]), foreign],
    }
    expect(
      hooksPresent('claude-code', { PreToolUse: [pathCheck(mixed)[0]] })
    ).toBe(true)
    expect(hooksPresent('claude-code', { PreToolUse: [foreign] })).toBe(false)
  })
  it('replaces the record check script and keeps the hooks of the user', async () => {
    const h = home()
    mkdirSync(join(h, '.claude'))
    const path = join(h, '.claude', 'settings.json')
    const script = { type: 'command', command: '/usr/local/bin/876-record-check' }
    const lint = { type: 'command', command: 'lint' }
    writeFileSync(
      path,
      JSON.stringify({
        hooks: {
          PreToolUse: [
            { matcher: 'mcp__876-projects__projects_write', hooks: [script] },
            { matcher: 'mcp__.*', hooks: [script, lint] },
            { matcher: 'Edit', hooks: [lint] },
          ],
        },
      })
    )
    const target = SETUP_TARGETS.find((t) => t.id === 'claude-code')!
    await setupTarget(target, envFor(h), { cli, launch })
    const first = read(path, 'utf8')
    const entries = JSON.parse(first).hooks.PreToolUse as {
      hooks: { command: string }[]
    }[]
    expect(first).not.toContain('876-record-check')
    expect(entries.slice(0, 2)).toEqual([
      { matcher: 'mcp__.*', hooks: [lint] },
      { matcher: 'Edit', hooks: [lint] },
    ])
    expect(
      entries.filter((e) => e.hooks[0]!.command.endsWith('hook record-check'))
    ).toHaveLength(1)
    expect(lacksRecordCheck('claude-code', first)).toBe(false)
    expect(
      lacksRecordCheck(
        'claude-code',
        JSON.stringify({ hooks: { PreToolUse: [{ hooks: [script] }] } })
      )
    ).toBe(true)

    const again = await setupTarget(target, envFor(h), { cli, launch })
    expect(again.hooks).toBe('unchanged')
    expect(read(path, 'utf8')).toBe(first)
  })
  it('hook templates stay in sync with the generator', () => {
    const dir = join(__dirname, '../../../mcp/templates/hooks')
    const cmd = ['eight76']
    for (const [harness, file] of [
      ['claude-code', 'claude-code/settings.example.json'],
      ['cursor', 'cursor/hooks.example.json'],
    ] as const) {
      const tpl = JSON.parse(readFileSync(join(dir, file), 'utf8'))
      expect(tpl.hooks).toEqual(mergeHooks(harness, undefined, cmd))
    }
    const agyTemplate = JSON.parse(
      readFileSync(join(dir, 'agy/hooks.example.json'), 'utf8')
    )
    expect(agyTemplate.eight76).toEqual(mergeHooks('agy', undefined, cmd))
    expect(readFileSync(join(dir, 'opencode/eight76.plugin.js'), 'utf8')).toBe(
      opencodePluginSource(cmd)
    )
    expect(hookCommand(cmd, 'codex', 'SessionStart')).toBe(
      'eight76 hook codex SessionStart'
    )
    expect(readdirSync(dir).sort()).toEqual([
      'agy',
      'claude-code',
      'cursor',
      'opencode',
    ])
  })
  it('preserves other Gemini CLI hooks while replacing managed entries', async () => {
    const h = home()
    const target = SETUP_TARGETS.find((t) => t.id === 'gemini')!
    mkdirSync(join(h, '.gemini'))
    const path = join(h, '.gemini', 'settings.json')
    writeFileSync(
      path,
      JSON.stringify({
        hooks: {
          BeforeAgent: [{ hooks: [{ type: 'command', command: 'custom' }] }],
        },
      })
    )
    await setupTarget(target, envFor(h), { cli, launch })
    await setupTarget(target, envFor(h), {
      cli: ['npx', '-y', 'eight76'],
      launch,
    })
    const settings = JSON.parse(read(path, 'utf8'))
    expect(settings.hooks.BeforeAgent).toHaveLength(2)
    expect(settings.hooks.BeforeAgent[0].hooks[0].command).toBe('custom')
    expect(settings.hooks.BeforeAgent[1].hooks[0].command).toBe(
      'npx -y eight76 hook gemini BeforeAgent'
    )
  })
})

describe('doctor', () => {
  it('reports one line per check and fails without credentials', async () => {
    const h = home()
    mkdirSync(join(h, '.codex'))
    const previousDaemon = process.env.PROJECTS_DAEMON_DIR
    const previousApi = process.env.PROJECTS_API_URL
    delete process.env.PROJECTS_DAEMON_DIR
    delete process.env.PROJECTS_API_URL
    const fetchMock = (async () =>
      new Response('', { status: 200 })) as unknown as typeof fetch
    try {
      const checks = await runDoctor(envFor(h), fetchMock, undefined, null, {
        env: {},
      })
      expect(checks.map((c) => c.name)).toEqual(['credentials', 'codex mcp'])
      expect(checks.every((c) => !c.ok)).toBe(true)
      await setupTarget(
        SETUP_TARGETS.find((t) => t.id === 'codex')!,
        envFor(h),
        { cli: ['eight76'], launch: mcpLaunch(null) }
      )
      const after = await runDoctor(envFor(h), fetchMock, undefined, null, {
        env: {},
      })
      expect(
        after.filter((c) => c.name.startsWith('codex')).every((c) => c.ok)
      ).toBe(true)
    } finally {
      if (previousDaemon === undefined) delete process.env.PROJECTS_DAEMON_DIR
      else process.env.PROJECTS_DAEMON_DIR = previousDaemon
      if (previousApi === undefined) delete process.env.PROJECTS_API_URL
      else process.env.PROJECTS_API_URL = previousApi
    }
  })

  it('reports CLI and MCP build provenance and fails stale or missing builds', async () => {
    const h = home()
    const fetchMock = (async () =>
      new Response('', { status: 200 })) as unknown as typeof fetch
    const info = {
      package: 'cli' as const,
      commit: '06e5664dedc1c0c9cbe33e4c79038591afcf69f8',
      dirty: false,
      sourceHash: '1a3cfb4661c828d91373ba091761a982016baa9b',
      builtAt: '2026-11-08T19:20:00.000Z',
    }
    const checks = await runDoctor(envFor(h), fetchMock, undefined, {
      repoDir: '/repo',
      cli: { status: 'stale', info },
      mcp: { status: 'missing' },
    })
    const build = (name: string) => checks.find((c) => c.name === name)
    expect(build('cli build provenance')).toEqual({
      name: 'cli build provenance',
      ok: false,
      detail:
        'stale — run pnpm agent-tools:build (commit 06e5664, source 1a3cfb4661c8, built 2026-11-08T19:20:00.000Z)',
    })
    expect(build('mcp build provenance')).toMatchObject({
      ok: false,
      detail: 'missing',
    })
    const current = await runDoctor(envFor(h), fetchMock, undefined, {
      repoDir: '/repo',
      cli: { status: 'current', info },
      mcp: { status: 'unknown' },
    })
    expect(
      current
        .filter((c) => c.name.endsWith('build provenance'))
        .map((c) => c.ok)
    ).toEqual([true, true])
  })

  it('checks the MCP build in the checkout the running command comes from', async () => {
    const h = home()
    const checkout = (name: string, stale: boolean) => {
      const repo = join(h, name)
      const mcp = join(repo, 'mcp')
      mkdirSync(join(mcp, 'dist'), { recursive: true })
      writeFileSync(
        join(mcp, 'package.json'),
        JSON.stringify({ name: '@876/projects-mcp', version: '0.1.0' })
      )
      writeFileSync(join(mcp, 'index.ts'), 'export const value = 1\n')
      const git = (...args: string[]) =>
        execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
      git('init', '-q')
      git('config', 'user.email', 'test@876.test')
      git('config', 'user.name', 'Test')
      git('add', '.')
      git('commit', '-q', '-m', 'base')
      const built = git('rev-parse', '--short=12', 'HEAD')
      writeFileSync(join(mcp, 'dist', '.build-revision'), `${built}\n`)
      if (stale) {
        writeFileSync(join(mcp, 'index.ts'), 'export const value = 2\n')
        git('add', '.')
        git('commit', '-q', '-m', 'newer')
      }
      git('update-ref', 'refs/remotes/origin/main', 'HEAD')
      return repo
    }
    try {
      const running = checkout('running', false)
      const other = checkout('other', true)
      const fetchMock = (async () =>
        new Response('', { status: 200 })) as unknown as typeof fetch
      const checks = await runDoctor(
        envFor(h),
        fetchMock,
        undefined,
        {
          repoDir: running,
          cli: { status: 'unknown' },
          mcp: { status: 'unknown' },
        },
        { env: { PROJECTS_MCP_SOURCE: other } }
      )
      expect(checks.find((check) => check.name === 'mcp build')).toMatchObject({
        ok: true,
      })
    } finally {
      rmSync(h, { recursive: true, force: true })
    }
  })
})

describe('default project', () => {
  it.each([
    [{}, { projectKey: 'SAVED' }],
    [{ PROJECTS_PROJECT_KEY: 'ENV' }, { projectKey: 'ENV' }],
    [{ PROJECTS_PROJECT_ID: 'prj_env' }, { projectId: 'prj_env' }],
  ])(
    'uses credentials only without an explicit project: %j',
    async (env, expected) => {
      const h = home()
      await writeCredentials(h, {
        apiKey: '876_sk_test',
        apiUrl: 'https://api.test',
        projectsApiUrl: 'https://projects.test',
        organizationId: 'org_1',
        userId: '',
        projectKey: 'SAVED',
      })
      const { api, calls } = mockApi()
      await runHook(
        'codex',
        'PostToolUse',
        JSON.stringify({
          session_id: 'default-project',
          tool_name: 'update_plan',
          tool_input: { plan: [{ step: 'Implement', status: 'in_progress' }] },
        }),
        { homeDir: h, env, api }
      )
      expect(calls[0]).toMatchObject(['start', expected])
      expect((await readCredentials(h))?.projectKey).toBe('SAVED')
    }
  )
})

describe('automatic harness lifecycle', () => {
  it.each([
    ['claude-code', 'SessionStart', { session_id: 'native' }],
    ['cursor', 'sessionStart', { session_id: 'native' }],
    ['agy', 'SessionStart', { conversationId: 'native' }],
  ] as const)(
    'points an unbound %s session to the server',
    async (harness, event, payload) => {
      const output = await runHook(harness, event, JSON.stringify(payload), {
        homeDir: home(),
        env: {},
        api: null,
      })
      expect(output).toContain(GUIDANCE_NUDGE)
    }
  )

  it('injects guidance at session start only and keeps prompts as silent activity', async () => {
    const h = home()
    const { api, calls } = mockApi()
    const deps = {
      homeDir: h,
      env: { PROJECTS_EXECUTION_ID: 'ses_p', PROJECTS_LAUNCHED_BY: 'eight76' },
      api,
    }
    const start = await runHook(
      'claude-code',
      'SessionStart',
      JSON.stringify({ session_id: 'p' }),
      deps
    )
    expect(JSON.parse(start).hookSpecificOutput.additionalContext).toBe(
      `${GUIDANCE_NUDGE} ${ACTIVE_LINE('ses_p')}`
    )
    calls.length = 0
    const prompt = await runHook(
      'claude-code',
      'UserPromptSubmit',
      JSON.stringify({ session_id: 'p', prompt: 'next task' }),
      deps
    )
    expect(prompt).toBe('')
    expect(calls).toEqual([
      [
        'update',
        'ses_p',
        {
          activity: {
            text: 'Working on a new prompt',
            kind: 'thinking',
            source: 'harness',
          },
        },
      ],
    ])
    expect(
      await runHook(
        'claude-code',
        'UserPromptSubmit',
        JSON.stringify({ session_id: 'unbound', prompt: 'hi' }),
        { homeDir: h, env: {}, api: null }
      )
    ).toBe('')
  })

  it('coalesces activity updates within the 30 s window and sends again after it', async () => {
    const h = home()
    const { api, calls } = mockApi()
    const deps = {
      homeDir: h,
      env: { PROJECTS_EXECUTION_ID: 'ses_c', PROJECTS_LAUNCHED_BY: 'eight76' },
      api,
    }
    await runHook(
      'claude-code',
      'SessionStart',
      JSON.stringify({ session_id: 'c' }),
      deps
    )
    calls.length = 0
    const prompt = () =>
      runHook(
        'claude-code',
        'UserPromptSubmit',
        JSON.stringify({ session_id: 'c', prompt: 'again' }),
        deps
      )
    const updates = () => calls.filter(([kind]) => kind === 'update')
    const now = vi.spyOn(Date, 'now')
    try {
      const t0 = 2_000_000_000_000
      now.mockReturnValue(t0)
      await prompt()
      now.mockReturnValue(t0 + 10_000)
      await prompt()
      now.mockReturnValue(t0 + 29_000)
      await prompt()
      expect(updates()).toHaveLength(1)
      now.mockReturnValue(t0 + 31_000)
      await prompt()
      expect(updates()).toHaveLength(2)
    } finally {
      now.mockRestore()
    }
  })

  it('sends a change of activity kind at once and a repeat of one kind once', async () => {
    const h = home()
    const { api, calls } = mockApi()
    const deps = {
      homeDir: h,
      env: { PROJECTS_EXECUTION_ID: 'ses_k', PROJECTS_LAUNCHED_BY: 'eight76' },
      api,
    }
    const hook = (event: string, payload: object = {}) =>
      runHook(
        'claude-code',
        event,
        JSON.stringify({ session_id: 'k', ...payload }),
        deps
      )
    const read = () =>
      hook('PostToolUse', {
        tool_name: 'Read',
        tool_input: { file_path: '/repo/a.ts' },
      })
    await hook('SessionStart')
    await hook('UserPromptSubmit', { prompt: 'go' })
    calls.length = 0
    await hook('Stop', { effort: 'high' })
    await read()
    await read()
    expect(
      calls
        .filter(([kind]) => kind === 'update')
        .flatMap(
          (call) =>
            (call[2] as { activity?: { kind: string } }).activity?.kind ?? []
        )
    ).toEqual(['waiting', 'reading'])
  })

  describe('claude-code first prompt', () => {
    const prompt = (id: string, extra: object = {}) =>
      JSON.stringify({ session_id: id, prompt: 'hi', ...extra })
    const starts = (calls: unknown[][]) =>
      calls.filter(([kind]) => kind === 'start')

    it('starts one unplanned session on the first prompt only', async () => {
      const h = home()
      const { api, calls } = mockApi()
      const deps = { homeDir: h, env: { PROJECTS_PROJECT_KEY: 'WEB' }, api }
      await runHook('claude-code', 'UserPromptSubmit', prompt('first'), deps)
      await runHook('claude-code', 'UserPromptSubmit', prompt('first'), deps)
      expect(starts(calls)).toEqual([
        [
          'start',
          expect.objectContaining({
            title: 'Claude Code session',
            unplanned: true,
            nativeRef: 'claude-code:first',
            projectKey: 'WEB',
          }),
        ],
      ])
    })

    it('does nothing without a resolvable project', async () => {
      const { api, calls } = mockApi()
      await runHook('claude-code', 'UserPromptSubmit', prompt('none'), {
        homeDir: home(),
        env: {},
        api,
      })
      expect(calls).toEqual([])
    })

    it('leaves delegated, sub-agent and other-harness prompts alone', async () => {
      const { api, calls } = mockApi()
      const h = home()
      await runHook('claude-code', 'UserPromptSubmit', prompt('deleg'), {
        homeDir: h,
        env: { PROJECTS_PROJECT_KEY: 'WEB', PROJECTS_DELEGATION_TOKEN: 't' },
        api,
      })
      await runHook('claude-code', 'UserPromptSubmit', prompt('bound'), {
        homeDir: h,
        env: {
          PROJECTS_PROJECT_KEY: 'WEB',
          PROJECTS_EXECUTION_ID: 'ses_x',
          PROJECTS_LAUNCHED_BY: 'eight76',
        },
        api,
      })
      for (const harness of ['codex', 'opencode'] as const)
        await runHook(harness, 'UserPromptSubmit', prompt(harness), {
          homeDir: h,
          env: { PROJECTS_PROJECT_KEY: 'WEB' },
          api,
        })
      expect(starts(calls)).toEqual([])
    })
  })

  it('binds agy to the launcher execution and observes model switches without ending on Stop', async () => {
    const h = home()
    const { api, calls } = mockApi()
    const deps = {
      homeDir: h,
      env: {
        PROJECTS_EXECUTION_ID: 'agex_worker',
        PROJECTS_LAUNCHED_BY: 'eight76',
      },
      api,
    }
    const output = await runHook(
      'agy',
      'SessionStart',
      JSON.stringify({ conversationId: 'native', modelName: 'gemini-initial' }),
      deps
    )
    expect(JSON.parse(output)).toEqual({
      injectSteps: [
        {
          systemMessage: {
            systemMessage: `${GUIDANCE_NUDGE} ${ACTIVE_LINE('agex_worker')}`,
          },
        },
      ],
    })
    await runHook(
      'agy',
      'PreInvocation',
      JSON.stringify({ conversationId: 'native', modelName: 'gemini-next' }),
      deps
    )
    await runHook(
      'agy',
      'Stop',
      JSON.stringify({ conversationId: 'native', modelName: 'gemini-next' }),
      deps
    )
    expect(calls).toEqual([
      [
        'update',
        'agex_worker',
        {
          identity: {
            harness: 'agy',
            model: 'gemini-initial',
            source: 'observed',
          },
          identityNativeRef: 'agy:native',
        },
      ],
      [
        'update',
        'agex_worker',
        {
          identity: {
            harness: 'agy',
            model: 'gemini-next',
            source: 'observed',
          },
          identityNativeRef: 'agy:native',
        },
      ],
      [
        'update',
        'agex_worker',
        { activity: expect.objectContaining({ kind: 'waiting' }) },
      ],
    ])
    expect(
      normalizeHookPayload('agy', 'SubagentStart', {
        conversationId: 'native',
        agent_id: 'child',
      })
    ).toEqual({ kind: 'ignore' })
    expect(
      normalizeHookPayload('agy', 'PostToolUse', {
        conversationId: 'native',
        toolCall: { name: 'run_command' },
        error: 'failed',
      })
    ).toEqual({ kind: 'ignore' })
  })
  it.each([
    [
      'codex',
      'UserPromptSubmit',
      'update_plan',
      { plan: [{ step: 'Work', status: 'completed' }] },
    ],
    [
      'opencode',
      'UserPromptSubmit',
      'todowrite',
      { todos: [{ content: 'Work', status: 'completed' }] },
    ],
  ] as const)(
    'starts, mirrors and ends %s without MCP calls or prompt titles',
    async (harness, promptEvent, tool, input) => {
      const h = home()
      const { api, calls } = mockApi()
      const deps = { homeDir: h, env: { PROJECTS_PROJECT_KEY: 'WEB' }, api }
      const send = (event: string, payload: object) =>
        runHook(
          harness,
          event,
          JSON.stringify({ session_id: 'native', ...payload }),
          deps
        )
      await send('SessionStart', {
        model: 'own-model',
        reasoning_effort: 'high',
        harness_version: '1.0.0',
      })
      await send('SessionStart', { source: 'resume' })
      await send(promptEvent, { prompt: 'Build the feature' })
      await send(promptEvent, { prompt: 'Another prompt' })
      expect(calls).toEqual([])
      await send('PostToolUse', { tool_name: tool, tool_input: input })
      await send(promptEvent, { prompt: 'Continue the same work' })
      await send('PostToolUse', { tool_name: tool, tool_input: { todos: [] } })
      expect(calls.filter(([kind]) => kind === 'start')).toEqual([
        [
          'start',
          {
            title: 'Work',
            plan: ['Work'],
            stage: 'planning',
            nativeRef: `${harness}:native`,
            projectKey: 'WEB',
            identity: {
              harness,
              harnessVersion: '1.0.0',
              model: 'own-model',
              reasoningEffort: 'high',
              // A conversation the hook starts on its own is an orchestrator.
              role: 'orchestrator',
              source: 'observed',
            },
          },
        ],
      ])
      // Prompt text is private and must never become a session title.
      expect(
        calls.filter(
          ([, , value]) =>
            value && typeof value === 'object' && 'title' in value
        )
      ).toEqual([])
      expect(calls).toContainEqual([
        'update',
        'ses_1',
        { tasks: [{ title: 'Work', status: 'done' }] },
      ])
      expect(calls).toContainEqual(['update', 'ses_1', { tasks: [] }])
      expect(calls).toContainEqual([
        'update',
        'ses_1',
        { activity: expect.objectContaining({ kind: 'thinking' }) },
      ])
      await send('Stop', {})
      expect(calls.filter(([kind]) => kind === 'end')).toEqual([])
      await send('SessionEnd', {})
      await send('SessionEnd', {})
      expect(calls.filter(([kind]) => kind === 'end')).toEqual([
        ['end', 'ses_1', { outcome: 'completed', summary: 'Session ended' }],
      ])
    }
  )

  it('uses Codex configured identity, while hook payload overrides config', async () => {
    const h = home()
    mkdirSync(join(h, '.codex'))
    writeFileSync(
      join(h, '.codex', 'config.toml'),
      'model = "configured"\nmodel_reasoning_effort = "xhigh"\n'
    )
    const { api, calls } = mockApi()
    const deps = { homeDir: h, env: { PROJECTS_PROJECT_KEY: 'WEB' }, api }
    await runHook(
      'codex',
      'SessionStart',
      JSON.stringify({ session_id: 'c' }),
      deps
    )
    expect(calls).toEqual([])
    await runHook(
      'codex',
      'PostToolUse',
      JSON.stringify({
        session_id: 'c',
        tool_name: 'update_plan',
        tool_input: { plan: [{ step: 'Implement', status: 'in_progress' }] },
      }),
      deps
    )
    expect(calls[0]).toMatchObject([
      'start',
      { identity: { model: 'configured', reasoningEffort: 'xhigh' } },
    ])
    await runHook(
      'codex',
      'SessionStart',
      JSON.stringify({
        session_id: 'c',
        model: 'actual',
        reasoning_effort: 'low',
      }),
      deps
    )
    expect(calls.at(-1)).toMatchObject([
      'update',
      'ses_1',
      { identity: { model: 'actual', reasoningEffort: 'low' } },
    ])
  })

  it('observes agy PreInvocation and Claude effective effort/model switches', async () => {
    expect(
      normalizeHookPayload('claude-code', 'PostToolUse', {
        session_id: 'c',
        tool_name: 'TodoWrite',
        effort: { level: 'max' },
      })
    ).toMatchObject({ effort: 'max' })
    for (const [harness, event, payload, expected] of [
      [
        'agy',
        'PreInvocation',
        { conversationId: 'n', modelName: 'gemini-actual' },
        'gemini-actual',
      ],
      [
        'claude-code',
        'PostModelSwitch',
        { to_model: 'claude-actual' },
        'claude-actual',
      ],
    ] as const) {
      const h = home()
      const { api, calls } = mockApi()
      await writeState(h, 'n', { harness, sessionId: 'bound' })
      await runHook(
        harness,
        event,
        JSON.stringify({ session_id: 'n', ...payload }),
        { homeDir: h, env: {}, api }
      )
      expect(calls).toEqual([
        [
          'update',
          'bound',
          {
            identity: { harness, model: expected, source: 'observed' },
            identityNativeRef: `${harness}:n`,
          },
        ],
      ])
    }
  })

  it('binds delegated hooks to the existing execution without starting or retitling it', async () => {
    const h = home()
    const { api, calls } = mockApi()
    const deps = {
      homeDir: h,
      api,
      env: {
        PROJECTS_EXECUTION_ID: 'delegated',
        PROJECTS_LAUNCHED_BY: 'eight76',
        PROJECTS_DELEGATION_TOKEN: 'scoped',
        PROJECTS_PROJECT_KEY: 'WEB',
      },
    }
    await runHook(
      'codex',
      'SessionStart',
      JSON.stringify({ session_id: 'd', model: 'child-model' }),
      deps
    )
    await runHook(
      'codex',
      'UserPromptSubmit',
      JSON.stringify({ session_id: 'd', prompt: 'Child task' }),
      deps
    )
    await runHook(
      'codex',
      'PostToolUse',
      JSON.stringify({
        session_id: 'd',
        tool_name: 'update_plan',
        tool_input: { plan: [{ step: 'Child work', status: 'in_progress' }] },
      }),
      deps
    )
    await runHook(
      'codex',
      'SessionEnd',
      JSON.stringify({ session_id: 'd' }),
      deps
    )
    expect(calls).toEqual([
      [
        'update',
        'delegated',
        {
          identity: {
            harness: 'codex',
            model: 'child-model',
            source: 'observed',
          },
          identityNativeRef: 'codex:d',
        },
      ],
      [
        'update',
        'delegated',
        { activity: expect.objectContaining({ kind: 'thinking' }) },
      ],
      [
        'update',
        'delegated',
        { tasks: [{ title: 'Child work', status: 'in_progress' }] },
      ],
    ])
  })

  it('serializes simultaneous start hooks and reuses a manual session binding', async () => {
    const h = home()
    const { api, calls, open } = mockApi()
    const deps = { homeDir: h, env: { PROJECTS_PROJECT_KEY: 'WEB' }, api }
    await Promise.all(
      [1, 2].map(() =>
        runHook(
          'claude-code',
          'SessionStart',
          JSON.stringify({ session_id: 'race' }),
          deps
        )
      )
    )
    expect(calls.filter(([kind]) => kind === 'start')).toHaveLength(0)
    await Promise.all(
      [1, 2].map(() =>
        runHook(
          'claude-code',
          'PostToolUse',
          JSON.stringify({
            session_id: 'race',
            tool_name: 'TodoWrite',
            tool_input: {
              todos: [{ content: 'Implement', status: 'in_progress' }],
            },
          }),
          deps
        )
      )
    )
    expect(calls.filter(([kind]) => kind === 'start')).toHaveLength(1)
    open.add('manual-session')
    await writeState(h, 'manual', {
      harness: 'claude-code',
      sessionId: 'manual-session',
    })
    await runHook(
      'claude-code',
      'SessionStart',
      JSON.stringify({ session_id: 'manual', model: 'actual' }),
      deps
    )
    expect(calls.filter(([kind]) => kind === 'start')).toHaveLength(1)
    expect(calls.at(-1)).toEqual([
      'update',
      'manual-session',
      {
        identity: {
          harness: 'claude-code',
          model: 'actual',
          source: 'observed',
        },
        identityNativeRef: 'claude-code:manual',
      },
    ])
  })

  it.each(['claude-code', 'codex'] as const)(
    'keeps %s child identity/todos isolated and starts it only once',
    async (harness) => {
      const h = home()
      const { api, calls } = mockApi()
      await writeState(h, 'root', {
        harness,
        sessionId: 'root',
        model: 'parent-model',
      })
      const deps = { homeDir: h, env: {}, api }
      const send = (event: string, fields: object) =>
        runHook(
          harness,
          event,
          JSON.stringify({ session_id: 'root', agent_id: 'child', ...fields }),
          deps
        )
      await send('SubagentStart', {
        agent_type: 'reviewer',
        model: 'child-model',
      })
      await send('SubagentStart', { agent_type: 'reviewer' })
      await send('PostToolUse', {
        tool_name: 'TodoWrite',
        tool_input: { todos: [{ content: 'Review', status: 'in_progress' }] },
      })
      await send('SubagentStop', {})
      expect(calls).toEqual([
        [
          'start',
          {
            title:
              harness === 'claude-code' ? 'reviewer sub-agent' : 'reviewer',
            parent: { sessionId: 'root' },
            nativeRef: `${harness}:root#child`,
            identity: {
              harness,
              model: 'child-model',
              role: 'reviewer',
              source: 'observed',
            },
          },
        ],
        [
          'update',
          'ses_1',
          { tasks: [{ title: 'Review', status: 'in_progress' }] },
        ],
        [
          'end',
          'ses_1',
          { outcome: 'completed', summary: 'Sub-agent finished' },
        ],
      ])
    }
  )
})

it.each([true, false])(
  'login saves an optional default project (interactive: %s)',
  async (interactive) => {
    const h = home()
    const ask = vi.fn(async () => 'PROMPT')
    const io: IntegrationIo = {
      log: () => {},
      ask,
      readStdin: async () => '',
      stdinIsTTY: interactive,
      env: {},
      cwd: h,
      fetch: vi.fn(async () =>
        Response.json({
          object: 'service-token',
          accessToken: 'signed',
          tokenType: 'Bearer',
          expiresIn: 300,
          expiresAt: Math.floor(Date.now() / 1000) + 300,
          audience: 'projects',
          scopes: [],
          organizationId: 'org_1',
        })
      ) as typeof fetch,
    }
    const args = [
      '--key',
      '876_sk_test',
      '--org',
      'org_1',
      ...(interactive ? [] : ['--project', 'FLAG']),
    ]
    expect(await runIntegrationCommand('login', args, envFor(h), io)).toBe(0)
    expect((await readCredentials(h))?.projectKey).toBe(
      interactive ? 'PROMPT' : 'FLAG'
    )
    if (interactive)
      expect(ask).toHaveBeenCalledWith('Default project key (optional): ')
  }
)

describe('login user', () => {
  const tokenOk = () =>
    vi.fn(async () =>
      Response.json({
        object: 'service-token',
        accessToken: 'signed',
        tokenType: 'Bearer',
        expiresIn: 300,
        expiresAt: Math.floor(Date.now() / 1000) + 300,
        audience: 'projects',
        scopes: [],
        organizationId: 'org_1',
      })
    ) as typeof fetch
  const ioFor = (h: string, env: Record<string, string>, logs: string[]) =>
    ({
      log: (m: string) => logs.push(m),
      ask: async () => '',
      readStdin: async () => '',
      stdinIsTTY: false,
      env,
      cwd: h,
      fetch: tokenOk(),
    }) satisfies IntegrationIo

  it('saves the user from PROJECTS_DEFAULT_USER_ID, and warns when there is none', async () => {
    const withEnv = home()
    expect(
      await runIntegrationCommand(
        'login',
        ['--key', '876_sk_test', '--org', 'org_1'],
        envFor(withEnv),
        ioFor(withEnv, { PROJECTS_DEFAULT_USER_ID: 'user_env' }, [])
      )
    ).toBe(0)
    expect((await readCredentials(withEnv))?.userId).toBe('user_env')

    const bare = home()
    const logs: string[] = []
    expect(
      await runIntegrationCommand(
        'login',
        ['--key', '876_sk_test', '--org', 'org_1'],
        envFor(bare),
        ioFor(bare, {}, logs)
      )
    ).toBe(0)
    expect((await readCredentials(bare))?.userId).toBe('')
    expect(logs.join('\n')).toContain('eight76 login --user <your user id>')
  })

  it('--user alone amends the saved login without the key or a new API URL', async () => {
    const h = home()
    await writeCredentials(h, {
      apiKey: '876_sk_saved',
      apiUrl: 'https://projects-api.example.test',
      projectsApiUrl: 'https://projects-api.example.test',
      organizationId: 'org_1',
      userId: '',
      projectKey: 'PROJ',
    })
    const logs: string[] = []
    expect(
      await runIntegrationCommand(
        'login',
        ['--user', 'user_1'],
        envFor(h),
        ioFor(h, {}, logs)
      )
    ).toBe(0)
    expect(await readCredentials(h)).toMatchObject({
      apiKey: '876_sk_saved',
      projectsApiUrl: 'https://projects-api.example.test',
      organizationId: 'org_1',
      userId: 'user_1',
      projectKey: 'PROJ',
    })
    expect(logs.join('\n')).not.toContain('WARN no user saved')
  })
})

describe('sub-agent visibility', () => {
  const agentPayload = (id: string, extra: Record<string, unknown> = {}) =>
    JSON.stringify({
      session_id: 'p',
      agent_id: id,
      agent_type: 'general-purpose',
      ...extra,
    })

  it('parallel starts yield one Execution each without exposing launch descriptions', async () => {
    const h = home()
    const { api, calls, open } = mockApi()
    await writeState(h, 'p', { harness: 'claude-code', sessionId: 'ses_root' })
    open.add('ses_root')
    const deps = { homeDir: h, env: {}, api }
    const ids = ['a1', 'a2', 'a3', 'a4', 'a5']
    await Promise.all(
      ids.map((id, index) =>
        runHook(
          'claude-code',
          'PreToolUse',
          JSON.stringify({
            session_id: 'p',
            tool_name: 'Agent',
            tool_use_id: `tu${index}`,
            tool_input: {
              description: `Task ${index}`,
              subagent_type: 'general-purpose',
              model: 'sonnet',
              prompt: 'secret prompt',
            },
          }),
          deps
        )
      )
    )
    const state = await readState(h, 'p')
    expect(state?.launches).toHaveLength(5)
    expect(JSON.stringify(state)).not.toContain('secret prompt')
    await Promise.all(
      ids.map((id) =>
        runHook('claude-code', 'SubagentStart', agentPayload(id), deps)
      )
    )
    const starts = calls.filter((c) => c[0] === 'start')
    expect(starts).toHaveLength(5)
    const after = await readState(h, 'p')
    expect(Object.keys(after?.children ?? {}).sort()).toEqual(ids)
    expect(new Set(Object.values(after?.children ?? {})).size).toBe(5)
    expect(after?.created).toHaveLength(5)
    expect(starts.map((c) => (c[1] as { title: string }).title).sort()).toEqual(
      ids.map(() => 'general-purpose sub-agent')
    )
    expect(
      (starts[0]![1] as { identity: { model?: string } }).identity.model
    ).toBe('sonnet')
  })

  it('uses the exact tool-use id from the sub-agent meta file', async () => {
    const h = home()
    const { api, calls, open } = mockApi()
    await writeState(h, 'p', { harness: 'claude-code', sessionId: 'ses_root' })
    open.add('ses_root')
    const transcript = join(h, 'proj', 'p.jsonl')
    mkdirSync(join(h, 'proj', 'p', 'subagents'), { recursive: true })
    writeFileSync(
      join(h, 'proj', 'p', 'subagents', 'agent-zz.meta.json'),
      JSON.stringify({
        description: 'Exact one',
        toolUseId: 'tu2',
        model: 'opus',
      })
    )
    const deps = { homeDir: h, env: {}, api }
    for (const n of [1, 2])
      await runHook(
        'claude-code',
        'PreToolUse',
        JSON.stringify({
          session_id: 'p',
          tool_name: 'Agent',
          tool_use_id: `tu${n}`,
          tool_input: {
            description: `Guess ${n}`,
            subagent_type: 'general-purpose',
          },
        }),
        deps
      )
    await runHook(
      'claude-code',
      'SubagentStart',
      agentPayload('zz', { transcript_path: transcript }),
      deps
    )
    expect(calls[0]).toMatchObject([
      'start',
      { title: 'general-purpose sub-agent' },
    ])
  })

  it('does not adopt a child the hook created, and ends finished work', async () => {
    const h = home()
    const { api, calls, open, workers } = mockApi()
    await writeState(h, 'p', { harness: 'claude-code', sessionId: 'ses_root' })
    open.add('ses_root')
    const deps = { homeDir: h, env: {}, api }
    await runHook(
      'claude-code',
      'SubagentStart',
      agentPayload('a1', { agent_type: 'worker' }),
      deps
    )
    // The created child looks like a fresh unbound worker to the server.
    workers.push({ id: 'ses_1', parent: 'ses_root', startedAt: Date.now() })
    await writeState(h, 'p', { ...(await readState(h, 'p'))!, children: {} })
    await runHook(
      'claude-code',
      'SubagentStart',
      agentPayload('a2', { agent_type: 'worker' }),
      deps
    )
    expect(calls.filter((c) => c[0] === 'start')).toHaveLength(2)
    await runHook('claude-code', 'SubagentStop', agentPayload('a2'), deps)
    expect(calls.some((c) => c[0] === 'end' && c[1] === 'ses_2')).toBe(true)
    expect((await readState(h, 'p'))?.children?.a2).toBeUndefined()
  })

  it('keeps sub-agent plans and activity on the right child', async () => {
    const h = home()
    const { api, calls, open } = mockApi()
    await writeState(h, 'p', {
      harness: 'claude-code',
      sessionId: 'ses_root',
      children: { a1: 'ses_c1' },
    })
    open.add('ses_root')
    open.add('ses_c1')
    const deps = { homeDir: h, env: {}, api }
    await runHook(
      'claude-code',
      'PostToolUse',
      JSON.stringify({
        session_id: 'p',
        agent_id: 'a1',
        tool_name: 'TaskCreate',
        tool_input: { subject: 'Sub step' },
        tool_response: { task: { id: '1', subject: 'Sub step' } },
      }),
      deps
    )
    expect(calls.at(-1)).toMatchObject([
      'update',
      'ses_c1',
      { tasks: [{ title: 'Sub step', status: 'pending' }] },
    ])
    expect((await readState(h, 'p'))?.tasks).toBeUndefined()
    await runHook(
      'claude-code',
      'PostToolUse',
      JSON.stringify({
        session_id: 'p',
        agent_id: 'a1',
        tool_name: 'Edit',
        tool_input: { file_path: '/x/a.ts' },
      }),
      deps
    )
    expect(calls.at(-1)).toEqual([
      'update',
      'ses_c1',
      { activity: { text: 'Editing a.ts', kind: 'editing', source: 'tool' } },
    ])
    const count = calls.length
    await runHook(
      'claude-code',
      'PostToolUse',
      JSON.stringify({
        session_id: 'p',
        agent_id: 'a1',
        tool_name: 'Edit',
        tool_input: { file_path: '/x/b.ts' },
      }),
      deps
    )
    expect(calls).toHaveLength(count) // a repeat of one kind is throttled
  })

  it('registers the launch capture synchronously and activity hooks asynchronously', () => {
    const hooks = mergeHooks('claude-code', undefined, ['eight76'])
    const flat = (event: string) =>
      (
        hooks[event] as { matcher?: string; hooks: { async?: boolean }[] }[]
      ).map((entry) => [entry.matcher, entry.hooks[0]!.async ?? false])
    expect(flat('PreToolUse')).toEqual([
      ['Bash', false],
      ['Agent|Task', false],
      ['mcp__.*876.*__projects_session', false],
      ['Edit|MultiEdit|Write|NotebookEdit', false],
      ['mcp__.*876.*__projects_write', false],
    ])
    expect(flat('PostToolUse').map(([, a]) => a)).toEqual([false, true, false])
  })

  it('starts the parent Claude Code session on SubagentStart when not bound yet and ignores subagent model aliases on the parent transcript', async () => {
    const h = home()
    const { api, calls, open } = mockApi()
    const transcript = join(h, 'session.jsonl')
    writeFileSync(
      transcript,
      [
        JSON.stringify({
          type: 'assistant',
          message: {
            role: 'assistant',
            model: 'claude-opus-5-5',
            content: [
              {
                type: 'tool_use',
                name: 'Agent',
                input: { model: 'sonnet', description: 'Explore repo' },
              },
            ],
          },
        }),
        JSON.stringify({
          type: 'assistant',
          isSidechain: true,
          message: { role: 'assistant', model: 'sonnet' },
        }),
        JSON.stringify({
          type: 'user',
          message: {
            role: 'user',
            content: [{ type: 'tool_result', content: '{"model":"sonnet"}' }],
          },
        }),
      ].join('\n')
    )
    expect(await transcriptModel(transcript)).toBe('claude-opus-5-5')

    const deps = { homeDir: h, env: { PROJECTS_PROJECT_KEY: 'PROJ' }, api }
    await runHook(
      'claude-code',
      'SubagentStart',
      agentPayload('sub1', {
        agent_type: 'Explore',
        transcript_path: transcript,
      }),
      deps
    )
    const starts = calls.filter((c) => c[0] === 'start')
    expect(starts).toHaveLength(2)
    expect(starts[0]![1]).toMatchObject({
      nativeRef: 'claude-code:p',
      unplanned: true,
      projectKey: 'PROJ',
    })
    expect(starts[1]![1]).toMatchObject({
      parent: { sessionId: 'ses_1' },
      nativeRef: 'claude-code:p#sub1',
      title: 'Explore sub-agent',
    })
    open.add('ses_1')
    open.add('ses_2')

    // Stop hook reads the parent's concrete Opus model, never the Agent tool's "sonnet".
    await runHook(
      'claude-code',
      'Stop',
      JSON.stringify({ session_id: 'p', transcript_path: transcript }),
      deps
    )
    expect(calls).toContainEqual([
      'update',
      'ses_1',
      {
        identity: expect.objectContaining({
          harness: 'claude-code',
          model: 'claude-opus-5-5',
          source: 'observed',
        }),
        identityNativeRef: 'claude-code:p',
        activity: expect.objectContaining({ kind: 'waiting' }),
        ...(calls.some(
          (call) =>
            (call[2] as { identityNativePid?: number })?.identityNativePid
        )
          ? { identityNativePid: expect.any(Number) }
          : {}),
      },
    ])

    await runHook('claude-code', 'SubagentStop', agentPayload('sub1'), deps)
    expect(calls).toContainEqual([
      'end',
      'ses_2',
      { outcome: 'completed', summary: 'Sub-agent finished' },
    ])
  })
})

describe('live activity', () => {
  it('derives categories and never carries command arguments', async () => {
    const { deriveToolActivity } = await import('./hook-activity.js')
    expect(
      deriveToolActivity('Edit', {
        file_path: '/a/b/project-progress.service.ts',
      })
    ).toEqual({
      text: 'Editing project-progress.service.ts',
      kind: 'editing',
    })
    expect(deriveToolActivity('Read', { file_path: '/p/plan.md' })?.text).toBe(
      'Reading plan.md'
    )
    expect(deriveToolActivity('Grep', { pattern: 'secret-token' })).toEqual({
      text: 'Searching code',
      kind: 'searching',
    })
    expect(
      deriveToolActivity('Agent', { prompt: 'do the secret thing' })?.kind
    ).toBe('delegating')
    const run = deriveToolActivity('Bash', {
      command: 'vitest run --token=sk-live-abcdefghijklmnop https://u:p@x.test',
    })
    expect(run).toEqual({ text: 'Running tests', kind: 'running' })
    expect(
      JSON.stringify(
        deriveToolActivity('Bash', {
          command: 'FOO=1 curl https://x.test?token=abc',
        })
      )
    ).not.toMatch(/token|x\.test/)
    expect(deriveToolActivity('mcp__other__thing', {})).toBeNull()
  })

  it('uses the in-progress activeForm as the live line and title, per agent', async () => {
    const h = home()
    const { api, calls, open } = mockApi()
    await writeState(h, 'p', {
      harness: 'claude-code',
      sessionId: 'ses_root',
      children: { a1: 'ses_c1' },
    })
    open.add('ses_root')
    open.add('ses_c1')
    const deps = { homeDir: h, env: {}, api }
    const send = (payload: Record<string, unknown>) =>
      runHook(
        'claude-code',
        'PostToolUse',
        JSON.stringify({ session_id: 'p', ...payload }),
        deps
      )
    await send({
      agent_id: 'a1',
      tool_name: 'TaskCreate',
      tool_input: {
        subject: 'Wire goals',
        activeForm: 'Wiring goals over MCP',
      },
      tool_response: { task: { id: '1', subject: 'Wire goals' } },
    })
    await send({
      agent_id: 'a1',
      tool_name: 'TaskUpdate',
      tool_input: { taskId: '1', status: 'in_progress' },
    })
    expect(calls.at(-1)).toMatchObject([
      'update',
      'ses_c1',
      {
        activity: {
          text: 'Wiring goals over MCP',
          source: 'plan',
          title: 'Wiring goals over MCP',
        },
      },
    ])
    expect(JSON.stringify(calls)).not.toContain('activeForm')
    // A kind change goes out at once, with the plan text kept as the line.
    await new Promise((resolve) => setTimeout(resolve, 1100))
    await send({
      agent_id: 'a1',
      tool_name: 'Bash',
      tool_input: { command: 'vitest run' },
    })
    expect(calls.at(-1)).toMatchObject([
      'update',
      'ses_c1',
      {
        activity: {
          text: 'Wiring goals over MCP',
          kind: 'running',
          source: 'plan',
        },
      },
    ])
    // The root session has no plan text of its own and stays derived.
    await send({ tool_name: 'Read', tool_input: { file_path: '/x/plan.md' } })
    expect(calls.at(-1)).toMatchObject([
      'update',
      'ses_root',
      {
        activity: { text: 'Reading plan.md', kind: 'reading', source: 'tool' },
      },
    ])
  })

  it('never fails the harness when delivery fails', async () => {
    const h = home()
    const { api } = mockApi()
    await writeState(h, 'p', { harness: 'claude-code', sessionId: 'ses_root' })
    const failing = {
      ...api,
      update: async () => {
        throw new Error('down')
      },
    }
    await expect(
      runHook(
        'claude-code',
        'PostToolUse',
        JSON.stringify({
          session_id: 'p',
          tool_name: 'Edit',
          tool_input: { file_path: '/a.ts' },
        }),
        { homeDir: h, env: {}, api: failing }
      )
    ).resolves.toBe('')
  })
})

describe('agy native checklist sync', () => {
  const steps = [
    { title: 'Read the brief', status: 'done' },
    { title: 'Fix the hook', status: 'in_progress' },
    { title: 'Ship it', status: 'pending' },
    { title: 'Give up', status: 'failed' },
  ]

  it('maps update_steps to todos', () => {
    expect(mapNativeTodos('update_steps', { steps })).toEqual([
      { title: 'Read the brief', status: 'done' },
      { title: 'Fix the hook', status: 'in_progress' },
      { title: 'Ship it', status: 'pending' },
      { title: 'Give up', status: 'skipped' },
    ])
  })

  it('reads an agy PostToolUse payload for update_steps as a tool event', () => {
    const event = normalizeHookPayload('agy', 'PostToolUse', {
      conversationId: 'c1',
      modelName: 'm',
      hookEventName: 'PostToolUse',
      toolCall: { id: 't1', name: 'update_steps', args: { steps } },
    })
    expect(event).toMatchObject({
      kind: 'tool',
      nativeId: 'c1',
      toolName: 'update_steps',
    })
    if (event.kind !== 'tool') throw new Error('expected a tool event')
    expect(mapNativeTodos(event.toolName, event.toolInput)).toHaveLength(4)
  })

  it('registers a grouped PostToolUse entry for update_steps and replaces it on re-merge', () => {
    const cmd = ['eight76']
    const merged = mergeHooks('agy', undefined, cmd)
    expect(merged.PostToolUse).toEqual([
      {
        matcher: 'update_steps',
        hooks: [
          {
            type: 'command',
            command: 'eight76 hook agy PostToolUse',
            timeout: 10,
          },
        ],
      },
    ])
    expect(merged.SessionStart).toEqual([
      { command: 'eight76 hook agy SessionStart', timeout: 10 },
    ])
    const again = mergeHooks('agy', merged, cmd)
    expect(again.PostToolUse).toHaveLength(1)
    expect(again.SessionStart).toHaveLength(1)
    expect(hooksPresent('agy', merged)).toBe(true)
  })

  it('syncs the agy plan to the worker session through the hook', async () => {
    const h = home()
    const { api, calls } = mockApi()
    const deps = {
      homeDir: h,
      env: { PROJECTS_EXECUTION_ID: 'ses_w', PROJECTS_LAUNCHED_BY: 'eight76' },
      api,
    }
    const payload = (event: string, extra: object = {}) =>
      JSON.stringify({
        conversationId: 'conv-1',
        modelName: 'gemini-3',
        hookEventName: event,
        ...extra,
      })
    await runHook('agy', 'SessionStart', payload('SessionStart'), deps)
    calls.length = 0
    await runHook(
      'agy',
      'PostToolUse',
      payload('PostToolUse', {
        toolCall: { id: 't1', name: 'update_steps', args: { steps } },
      }),
      deps
    )
    expect(calls).toContainEqual([
      'update',
      'ses_w',
      expect.objectContaining({
        tasks: [
          { title: 'Read the brief', status: 'done' },
          { title: 'Fix the hook', status: 'in_progress' },
          { title: 'Ship it', status: 'pending' },
          { title: 'Give up', status: 'skipped' },
        ],
      }),
    ])
  })
})

describe('876 refusal never blocks workers', () => {
  it('tells workers in guidance and delegated active lines to keep working on 876 refusal or outage', () => {
    expect(GUIDANCE_NUDGE).toMatch(/refus|unavail/i)
    expect(GUIDANCE_NUDGE).toMatch(/keep working/i)
    expect(GUIDANCE_NUDGE).toMatch(/report/i)
    for (const line of [
      ACTIVE_LINE('ses_w', 'ses_p', 'brf_1'),
      ACTIVE_LINE('ses_w', 'ses_p'),
    ]) {
      expect(line).toMatch(/refus|unavail/i)
      expect(line).toMatch(/keep working/i)
      expect(line).toMatch(/report/i)
    }
  })

  it('still emits SessionStart guidance context when 876 refuses api.connected or api.update', async () => {
    const h = home()
    const refusingApi: HookSessionApi = {
      listWorkers: () => Promise.reject(new Error('403 forbidden')),
      start: () => Promise.reject(new Error('403 forbidden')),
      update: () =>
        Promise.reject(
          new Error('403 delegated credential cannot perform this operation')
        ),
      isOpen: () => Promise.reject(new Error('403 forbidden')),
      unseenNotices: () => Promise.reject(new Error('403 forbidden')),
      markNoticesSeen: () => Promise.reject(new Error('403 forbidden')),
      end: () => Promise.reject(new Error('403 forbidden')),
      connected: () =>
        Promise.reject(
          new Error('403 delegated credential cannot perform this operation')
        ),
      recover: () => Promise.reject(new Error('403 forbidden')),
    }
    const out = await runHook(
      'claude-code',
      'SessionStart',
      JSON.stringify({ session_id: 'refused-worker-1' }),
      {
        homeDir: h,
        env: {
          PROJECTS_EXECUTION_ID: 'agex_refused',
          PROJECTS_DELEGATION_TOKEN: 'del_tok',
          PROJECTS_BRIEF_ID: 'impbrf_1',
        },
        api: refusingApi,
      }
    )
    expect(out).not.toBe('')
    const parsed = JSON.parse(out) as {
      hookSpecificOutput?: { additionalContext?: string }
    }
    expect(parsed.hookSpecificOutput?.additionalContext).toContain(
      GUIDANCE_NUDGE
    )
    expect(parsed.hookSpecificOutput?.additionalContext).toContain(
      'agex_refused'
    )
  })

  const sessionStartDeps = (h: string, api: HookSessionApi) => ({
    homeDir: h,
    env: {
      PROJECTS_EXECUTION_ID: 'agex_logged',
      PROJECTS_DELEGATION_TOKEN: 'del_tok',
      PROJECTS_BRIEF_ID: 'impbrf_1',
    },
    api,
  })
  const failingApi = (failure: () => Error): HookSessionApi => ({
    listWorkers: () => Promise.resolve([]),
    start: () => Promise.reject(failure()),
    update: () => Promise.reject(failure()),
    isOpen: () => Promise.reject(failure()),
    unseenNotices: () => Promise.resolve([]),
    markNoticesSeen: () => Promise.resolve([]),
    end: () => Promise.reject(failure()),
    connected: () => Promise.reject(failure()),
    recover: () => Promise.reject(failure()),
  })

  it('logs a swallowed 876 refusal once per hook run where a person can find it', async () => {
    const h = home()
    await runHook(
      'claude-code',
      'SessionStart',
      JSON.stringify({ session_id: 'logged-1' }),
      sessionStartDeps(
        h,
        failingApi(() => new Error('403 forbidden'))
      )
    )
    const log = readFileSync(join(h, 'hook-errors.log'), 'utf8')
    expect(log).toContain('403 forbidden')
    expect(log.match(/403 forbidden/g)).toHaveLength(1)
  })

  it('does not swallow a local bug as an 876 refusal', async () => {
    const h = home()
    const out = await runHook(
      'claude-code',
      'SessionStart',
      JSON.stringify({ session_id: 'bug-1' }),
      sessionStartDeps(
        h,
        failingApi(() => new TypeError('x is not a function'))
      )
    )
    const log = readFileSync(join(h, 'hook-errors.log'), 'utf8')
    expect(log).toContain('TypeError')
    expect(log).toContain('local bug')
    expect(out).toBe('')
  })
})
