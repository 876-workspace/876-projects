import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AgentSession } from '@876/projects'

import type { HostEnvironment } from '../env.js'
import { commandRestart, type RestartDeps } from './restart-command.js'

const apiMock = vi.hoisted(() => ({ resolveDelegationApi: vi.fn() }))

vi.mock('./delegations.js', async (orig) => ({
  ...(await orig<typeof import('./delegations.js')>()),
  resolveDelegationApi: apiMock.resolveDelegationApi,
}))

function output() {
  const lines: string[] = []
  return { lines, log: (message: string) => lines.push(message) }
}

function session(overrides: Partial<AgentSession> = {}): AgentSession {
  return {
    id: 'agex_lost',
    rootId: 'agex_lost',
    parentId: 'agex_parent',
    depth: 1,
    projectId: 'prj_1',
    issueId: 'iss_1',
    issueKey: 'PROJ-1',
    runId: 'run_1',
    goalId: null,
    title: 'Worker',
    stage: 'implementing',
    executionStatus: 'interrupted',
    state: 'ended',
    outcome: 'failed',
    summary: null,
    note: null,
    identity: {
      harness: { value: 'codex', source: 'reported' },
      harnessVersion: { value: null, source: null },
      model: { value: null, source: null },
      reasoningEffort: { value: null, source: null },
      role: null,
    },
    processStatus: 'lost',
    briefId: 'brf_1',
    nativeRef: null,
    taskCounts: { total: 0, done: 0 },
    currentTask: null,
    startedAt: '2026-12-19T00:00:00.000Z',
    lastActivityAt: null,
    endedAt: '2026-12-19T00:05:00.000Z',
    ...overrides,
    runtime: {
      provider: 'rex',
      authority: 'projects',
      accessMode: 'standard',
      metadata: {
        resume: {
          harness: 'codex',
          nativeSessionId: 'thread-1',
          cwd: '/work/repo',
          command: ['codex', 'resume', 'thread-1'],
        },
      },
      ...overrides.runtime,
    },
  }
}

function apiFor(
  current: AgentSession,
  restartResult: {
    data: { restarted: true; attemptNumber: number; previousRuntimeBindingId: string } | null
    error: { code: string; message: string } | null
  } = {
    data: { restarted: true, attemptNumber: 2, previousRuntimeBindingId: 'agex_lost:1' },
    error: null,
  }
) {
  const calls: string[] = []
  const api = {
    baseUrl: 'https://projects.example.test',
    organizationId: 'org_1',
    projects: {
      agentSessions: {
        retrieve: vi.fn(async () => {
          calls.push('retrieve')
          return { data: current, error: null }
        }),
      },
      delivery: {
        delegation: {
          restart: vi.fn(async () => {
            calls.push('restart')
            return restartResult
          }),
          runtimeUpdate: vi.fn(async () => {
            calls.push('runtimeUpdate')
            return { data: { updated: true }, error: null }
          }),
        },
        briefs: {
          retrieve: vi.fn(async () => {
            calls.push('brief')
            return {
              data: {
                id: 'brf_1',
                key: 'PROJ-1',
                title: 'Retry worker',
                objective: 'Finish the task',
                bodyMarkdown: 'Full brief body',
                scopePaths: ['src'],
                forbiddenPaths: [],
              },
              error: null,
            }
          }),
        },
      },
    },
    launch: {
      issueDelegationToken: vi.fn(async () => {
        calls.push('token')
        return {
          data: { id: 'tok_1', token: 'delegated-secret', expiresAt: 1 },
          error: null,
        }
      }),
    },
  }
  return { api, calls }
}

let home: string
let host: HostEnvironment
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), '876-restart-'))
  host = {
    homeDir: home,
    pathDirs: ['/usr/bin'],
    platform: 'linux',
    pathSeparator: ':',
  }
})
afterEach(async () => {
  await rm(home, { recursive: true, force: true })
  vi.clearAllMocks()
})

function depsFor(
  api: ReturnType<typeof apiFor>['api'],
  launched: unknown[]
): RestartDeps {
  return {
    api: api as never,
    env: { PATH: '/usr/bin', HOME: home },
    cwd: '/fallback/repo',
    rexClient: { list: vi.fn(async () => []) } as never,
    runInRex: vi.fn(async (launch) => {
      launched.push(launch)
      return { blockRef: 'block:1234', pid: 4321 }
    }) as never,
  }
}

describe('eight76 restart', () => {
  it('restarts a lost codex Execution with its recorded resume command, attempt 2, and label', async () => {
    const current = session()
    const { api, calls } = apiFor(current)
    const launched: unknown[] = []
    const out = output()
    const code = await commandRestart(host, out, ['--execution', 'agex_lost'], depsFor(api, launched))
    expect(code).toBe(0)
    expect(launched).toEqual([
      expect.objectContaining({
        executionId: 'agex_lost',
        label: 'agex_lost#2',
        cwd: '/work/repo',
        command: expect.arrayContaining(['codex', 'resume', 'thread-1']),
        env: expect.objectContaining({
          PROJECTS_EXECUTION_ID: 'agex_lost',
          PROJECTS_DELEGATION_TOKEN: 'delegated-secret',
        }),
      }),
    ])
    expect(calls).toEqual(['retrieve', 'token', 'restart', 'runtimeUpdate'])
    expect(api.projects.delivery.delegation.runtimeUpdate).toHaveBeenCalledWith(
      'org_1',
      'agex_lost',
      expect.objectContaining({
        provider: 'rex',
        authority: 'projects',
        threadRef: 'block:1234',
        metadata: { rexRef: 'block:1234', rexAttempt: 2 },
      })
    )
    expect(out.lines.join('\n')).toContain('attempt 2 (agex_lost#2)')
  })

  it('uses the attempt allocated by Projects for the Rex label', async () => {
    const { api } = apiFor(session(), {
      data: {
        restarted: true,
        attemptNumber: 4,
        previousRuntimeBindingId: 'agex_lost:3',
      },
      error: null,
    })
    const launched: unknown[] = []

    expect(
      await commandRestart(
        host,
        output(),
        ['--execution', 'agex_lost'],
        depsFor(api, launched)
      )
    ).toBe(0)
    expect(launched).toEqual([
      expect.objectContaining({ label: 'agex_lost#4' }),
    ])
  })

  it('starts a fresh Brief run when the lost claude Execution has no recorded resume', async () => {
    const current = session({
      executionStatus: 'failed',
      processStatus: 'lost',
      nativeRef: null,
      identity: {
        harness: { value: 'claude', source: 'reported' },
        harnessVersion: { value: null, source: null },
        model: { value: null, source: null },
        reasoningEffort: { value: null, source: null },
        role: null,
      },
      runtime: {
        provider: 'rex',
        authority: 'projects',
        accessMode: 'standard',
        metadata: null,
      },
    })
    const { api, calls } = apiFor(current)
    const launched: unknown[] = []
    expect(await commandRestart(host, output(), ['--execution', 'agex_lost'], depsFor(api, launched))).toBe(0)
    expect(calls).toEqual(['retrieve', 'brief', 'token', 'restart', 'runtimeUpdate'])
    expect(launched).toEqual([
      expect.objectContaining({
        label: 'agex_lost#2',
        cwd: '/fallback/repo',
        command: expect.arrayContaining(['claude']),
        env: expect.objectContaining({
          PROJECTS_EXECUTION_ID: 'agex_lost',
          PROJECTS_BRIEF_ID: 'brf_1',
        }),
      }),
    ])
    const [{ command }] = launched as Array<{ command: string[] }>
    expect(await readFile(command[4]!, 'utf8')).toContain('Finish the task')
  })

  it('removes the prompt file when Projects refuses the restart', async () => {
    const current = session({
      executionStatus: 'failed',
      processStatus: 'lost',
      nativeRef: null,
      runtime: {
        provider: 'rex',
        authority: 'projects',
        accessMode: 'standard',
        metadata: null,
      },
    })
    const { api } = apiFor(current, {
      data: null,
      error: { code: 'projects/conflict', message: 'Already restarting.' },
    })
    const launched: unknown[] = []

    expect(
      await commandRestart(
        host,
        output(),
        ['--execution', 'agex_lost'],
        depsFor(api, launched)
      )
    ).toBe(1)
    expect(launched).toEqual([])
    expect(await readdir(join(home, '.876', 'run', 'prompts'))).toEqual([])
  })

  it('resumes a lost claude Execution from its native session id', async () => {
    const current = session({
      nativeRef: 'claude-code:sess-9',
      runtime: {
        provider: 'rex',
        authority: 'projects',
        accessMode: 'standard',
        metadata: null,
      },
    })
    const { api } = apiFor(current)
    const launched: unknown[] = []
    expect(
      await commandRestart(host, output(), ['--execution', 'agex_lost'], depsFor(api, launched))
    ).toBe(0)
    expect(launched).toEqual([
      expect.objectContaining({
        label: 'agex_lost#2',
        cwd: '/fallback/repo',
        command: expect.arrayContaining(['claude', '--resume', 'sess-9']),
      }),
    ])
  })

  it('reports the attempt as not started when Rex cannot launch it', async () => {
    const { api, calls } = apiFor(session())
    const deps = depsFor(api, [])
    deps.runInRex = vi.fn(async () => {
      throw new Error('rex unavailable')
    }) as never
    const out = output()

    expect(
      await commandRestart(host, out, ['--execution', 'agex_lost'], deps)
    ).toBe(1)
    expect(calls).toEqual(['retrieve', 'token', 'restart', 'runtimeUpdate'])
    expect(api.projects.delivery.delegation.runtimeUpdate).toHaveBeenCalledWith(
      'org_1',
      'agex_lost',
      expect.objectContaining({
        runtimeStatus: 'startup_failed',
        metadata: { rexAttempt: 2 },
      })
    )
    expect(out.lines.join('\n')).toContain('rex unavailable')
  })

  it('closes earlier attempt blocks, including a restored unsuffixed one, but not other Executions', async () => {
    const { api } = apiFor(session())
    const deps = depsFor(api, [])
    const close = vi.fn(async () => {})
    deps.rexClient = {
      list: vi.fn(async () => [
        { block_id: 'block:a', label: 'agex_lost' },
        { block_id: 'block:b', label: 'agex_lost#1' },
        { block_id: 'block:c', label: 'agex_other#1' },
      ]),
      close,
    } as never
    expect(
      await commandRestart(host, output(), ['--execution', 'agex_lost'], deps)
    ).toBe(0)
    expect(close.mock.calls.map((c) => (c as unknown[])[0])).toEqual([
      'block:a',
      'block:b',
    ])
  })

  it.each([
    ['running', { executionStatus: 'running', processStatus: 'running' }, 'already running'],
    ['completed', { executionStatus: 'completed', outcome: 'completed' }, 'finished successfully'],
  ] as const)('refuses a %s Execution without recording a new attempt', async (_name, overrides, message) => {
    const { api, calls } = apiFor(session(overrides))
    const launched: unknown[] = []
    const out = output()
    expect(await commandRestart(host, out, ['--execution', 'agex_lost'], depsFor(api, launched))).toBe(1)
    expect(calls).toEqual(['retrieve'])
    expect(launched).toEqual([])
    expect(out.lines.join('\n')).toContain(message)
  })
})
