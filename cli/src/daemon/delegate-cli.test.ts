import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeState } from '@876/projects/agent-session-state'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runCli, type CliOutput } from '../cli.js'
import type { HostEnvironment } from '../env.js'
import { writeInstalls } from './test-installs.js'

const daemonMock = vi.hoisted(() => ({
  createDaemonClient: vi.fn(),
  daemonPaths: vi.fn(),
  ensureDaemon: vi.fn(),
}))

const apiMock = vi.hoisted(() => ({
  resolveDelegationApi: vi.fn(),
}))

vi.mock('@876/projects/agent-daemon', async (orig) => ({
  ...(await orig<typeof import('@876/projects/agent-daemon')>()),
  createDaemonClient: daemonMock.createDaemonClient,
  daemonPaths: daemonMock.daemonPaths,
  ensureDaemon: daemonMock.ensureDaemon,
}))

vi.mock('./delegations.js', async (orig) => ({
  ...(await orig<typeof import('./delegations.js')>()),
  resolveDelegationApi: apiMock.resolveDelegationApi,
}))

function collector(): CliOutput & { lines: string[]; errors: string[] } {
  const lines: string[] = []
  const errors: string[] = []
  return {
    lines,
    errors,
    log: (message: string) => lines.push(message),
    error: (message: string) => errors.push(message),
  }
}

describe('eight76 delegate CLI', () => {
  let tempHome: string
  let env: HostEnvironment
  let fakeClient: { call: ReturnType<typeof vi.fn> }
  let fakeApi: {
    organizationId: string
    projects: {
      agentSessions: {
        retrieve: ReturnType<typeof vi.fn>
      }
      delivery: {
        delegations: {
          create: ReturnType<typeof vi.fn>
        }
        briefs: {
          retrieve: ReturnType<typeof vi.fn>
        }
        fleet?: {
          retrieve: ReturnType<typeof vi.fn>
        }
        machines?: {
          executionBoard: ReturnType<typeof vi.fn>
          cancelExecutionRequest?: ReturnType<typeof vi.fn>
        }
        daemonCommands?: {
          submitDelegateStart: ReturnType<typeof vi.fn>
          retrieve: ReturnType<typeof vi.fn>
        }
      }
    }
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.stubEnv('PROJECTS_DELEGATION_TOKEN', undefined)
    vi.stubEnv('PROJECTS_EXECUTION_ID', undefined)
    vi.stubEnv('PROJECTS_PARENT_EXECUTION_ID', undefined)
    tempHome = await mkdtemp(join(tmpdir(), '876-delegate-cli-'))
    env = {
      homeDir: tempHome,
      pathDirs: ['/usr/bin'],
      platform: 'linux',
      pathSeparator: ':',
    }
    daemonMock.daemonPaths.mockReturnValue({
      socket: join(tempHome, 'daemon.sock'),
      dir: tempHome,
    })

    fakeClient = {
      call: vi.fn(),
    }
    daemonMock.ensureDaemon.mockResolvedValue(fakeClient)

    fakeApi = {
      organizationId: 'org_test',
      projects: {
        agentSessions: { retrieve: vi.fn() },
        delivery: {
          delegations: {
            create: vi.fn(),
          },
          briefs: {
            retrieve: vi.fn(),
          },
        },
      },
    }
    apiMock.resolveDelegationApi.mockResolvedValue(fakeApi as never)
  })

  afterEach(async () => {
    delete process.env.PROJECTS_EXECUTION_ID
    delete process.env.PROJECTS_PARENT_EXECUTION_ID
    vi.unstubAllEnvs()
    await rm(tempHome, { recursive: true, force: true })
  })

  it('prints usage including --issue and --parent and returns 2 when neither task nor brief is passed', async () => {
    const out = collector()
    const code = await runCli(['delegate'], env, out)
    expect(code).toBe(2)
    expect(out.lines.join('\n')).toContain(
      'Usage: eight76 delegate [<harness>] --task <text>|--brief <id> [--issue <key>] [--parent <id> | --independent]'
    )
  })

  it.each([
    [
      ['unknown', '--brief', 'brief_cli'],
      'Unknown option for delegate: unknown.',
    ],
    [['--brief', 'brief_cli', 'codex'], 'Unknown option for delegate: codex.'],
    [
      ['codex', '--harness', 'agy', '--brief', 'brief_cli'],
      'Unknown option for delegate: --harness agy.',
    ],
    [
      ['codex', '--brief', 'brief_cli', '--account'],
      '--account needs a value.',
    ],
  ] satisfies [string[], string][])(
    'rejects invalid delegate arguments %j',
    async (args, message) => {
      const out = collector()
      expect(await runCli(['delegate', ...args], env, out)).toBe(2)
      expect(out.lines).toEqual([message])
      expect(
        fakeApi.projects.delivery.delegations.create
      ).not.toHaveBeenCalled()
    }
  )

  it.each([
    [
      'running',
      {
        processStatus: 'running',
        runtime: { pid: process.pid, machineId: 'm1' },
      },
      0,
      `Running claude on m1, execution agex_child_cli.`,
    ],
    [
      'failed',
      {
        processStatus: 'startup_failed',
        launchFailed: true,
        state: 'ended',
        endReason: { reason: 'startup_failed', detail: 'model not available' },
      },
      1,
      'Worker agex_child_cli did not start: startup_failed: model not available.',
    ],
    [
      'unconfirmed',
      { processStatus: 'starting' },
      0,
      'Worker agex_child_cli not confirmed running after 0s; check eight76 children.',
    ],
  ] as const)(
    'confirms the launch and reports %s',
    async (status, session, exitCode, line) => {
      process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
      const binDir = join(tempHome, 'bin')
      await mkdir(binDir, { recursive: true })
      await writeFile(
        join(binDir, 'claude'),
        '#!/bin/sh\necho "claude 1.0.0"\n'
      )
      await chmod(join(binDir, 'claude'), 0o755)
      env = { ...env, pathDirs: [binDir, '/usr/bin'] }
      await writeInstalls(env, {
        profiles: { claude: { harness: 'claude', model: 'sonnet' } },
      })
      fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
        data: {
          taskId: 'agex_child_cli',
          executionId: 'agex_child_cli',
          briefId: 'brief_cli_1',
          runId: 'run_cli',
          status: 'queued',
          workState: 'none',
          hasPendingQuestion: false,
        },
        error: null,
      })
      fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
        data: { id: 'brief_cli_1', key: 'PRJ-B100', title: 'CLI brief' },
        error: null,
      })
      fakeApi.projects.agentSessions.retrieve.mockImplementation(
        async (_org: string, id: string) =>
          id === 'agex_child_cli'
            ? { data: { state: 'active', ...session }, error: null }
            : { data: undefined, error: null }
      )
      fakeClient.call.mockImplementation(async (method: string) => {
        if (method === 'ping') return { version: '0.1.0', pid: 5678 }
        if (method === 'delegation.start')
          return {
            ok: true,
            executionId: 'agex_child_cli',
            route: 'claude',
            state: 'running',
            warnings: [],
          }
        throw new Error(`Unexpected daemon method: ${method}`)
      })

      const out = collector()
      const code = await runCli(
        [
          'delegate',
          '--confirm-timeout',
          status === 'unconfirmed' ? '1ms' : '5s',
          '--task',
          'Confirm launch',
          '--account',
          'claude',
          '--json',
        ],
        env,
        out
      )
      const body = JSON.parse(out.lines.join('\n'))
      expect(code).toBe(exitCode)
      expect(body.status).toBe(status)
      expect(Object.keys(body).slice(0, 3)).toEqual(['status', 'executionId', 'summary'])
      expect(body.executionId).toBe('agex_child_cli')
      expect(body.waitCommand).toBe('eight76 wait agex_child_cli')
      expect(body.summary).toContain(line)
      if (status === 'running') {
        expect(body.pid).toBe(process.pid)
        expect(body.confirmedAt).toEqual(expect.any(String))
      }
    }
  )

  it('launches through the daemon and prints launched summary', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    const binDir = join(tempHome, 'bin')
    await mkdir(binDir, { recursive: true })
    await writeFile(join(binDir, 'claude'), '#!/bin/sh\necho "claude 1.0.0"\n')
    await chmod(join(binDir, 'claude'), 0o755)
    env = { ...env, pathDirs: [binDir, '/usr/bin'] }
    await writeInstalls(env, {
      profiles: {
        claude: { harness: 'claude', model: 'sonnet' },
      },
    })

    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: {
        taskId: 'agex_child_cli',
        executionId: 'agex_child_cli',
        briefId: 'brief_cli_1',
        runId: 'run_cli',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })

    fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
      data: {
        id: 'brief_cli_1',
        key: 'PRJ-B100',
        title: 'CLI brief',
      },
      error: null,
    })

    fakeClient.call.mockImplementation(async (method: string) => {
      if (method === 'ping') return { version: '0.1.0', pid: 5678 }
      if (method === 'delegation.start') {
        return {
          ok: true,
          executionId: 'agex_child_cli',
          route: 'claude',
          state: 'running',
          warnings: [],
        }
      }
      throw new Error(`Unexpected daemon method: ${method}`)
    })

    const out = collector()
    const code = await runCli(
      [
        'delegate',
        '--confirm-timeout',
        '0',
        '--task',
        'Run CLI delegation test',
        '--role',
        'orchestrator',
        '--grant',
        'issue.update, goal.manage',
        '--account',
        'claude',
      ],
      env,
      out
    )

    expect(code).toBe(0)
    const output = out.lines.join('\n')
    expect(output).toContain(
      'Start not checked for worker agex_child_cli. claude (claude) on Brief PRJ-B100.'
    )
    expect(output).toContain('Wait with: eight76 wait agex_child_cli')
    expect(fakeApi.projects.delivery.delegations.create).toHaveBeenCalledWith(
      'org_test',
      expect.objectContaining({ role: 'orchestrator' }),
      expect.anything()
    )
    expect(fakeClient.call).toHaveBeenCalledWith(
      'delegation.start',
      expect.objectContaining({
        executionId: 'agex_child_cli',
        grants: ['issue.update', 'goal.manage'],
      }),
      expect.any(Number)
    )
  })

  it.each([
    { name: 'active', organizationId: 'org_test', state: 'active' },
    { name: 'legacy', organizationId: undefined, state: 'active' },
    { name: 'ended', organizationId: 'org_test', state: 'ended' },
    { name: 'foreign', organizationId: 'org_other', state: 'active' },
  ])(
    'only delegates from a current native harness binding in the caller organization ($name)',
    async ({ name, organizationId, state }) => {
      vi.stubEnv('PROJECTS_EXECUTION_ID', undefined)
      vi.stubEnv('PROJECTS_PARENT_EXECUTION_ID', undefined)
      vi.stubEnv('CODEX_THREAD_ID', 'native-delegate')
      const parentExecutionId = 'agex_native_parent'
      const retrieve = fakeApi.projects.agentSessions.retrieve
      const create = fakeApi.projects.delivery.delegations.create
      await writeState(tempHome, 'native-delegate', {
        harness: 'codex',
        organizationId,
        sessionId: parentExecutionId,
      })
      retrieve.mockResolvedValueOnce({
        data: { id: parentExecutionId, state },
        error: null,
      })
      create.mockResolvedValueOnce({
        data: {
          taskId: 'agex_child',
          executionId: 'agex_child',
          status: 'queued',
        },
        error: null,
      })
      fakeClient.call.mockResolvedValueOnce({
        ok: true,
        executionId: 'agex_child',
        route: 'claude',
        state: 'running',
        warnings: [],
      })

      const out = collector()
      const code = await runCli(
        ['delegate', '--confirm-timeout', '0', '--task', 'Native session task'],
        env,
        out
      )
      if (name === 'foreign') {
        expect(retrieve).not.toHaveBeenCalled()
      } else {
        expect(retrieve).toHaveBeenCalledWith(
          'org_test',
          parentExecutionId,
          expect.objectContaining({ signal: expect.any(AbortSignal) })
        )
      }
      if (name === 'active' || name === 'legacy') {
        expect(code).toBe(0)
        expect(create).toHaveBeenCalledWith(
          'org_test',
          expect.objectContaining({ parentExecutionId }),
          expect.objectContaining({ signal: expect.any(AbortSignal) })
        )
      } else {
        expect(code).toBe(2)
        expect(out.lines.join('\n')).toContain(
          'No calling session could be started'
        )
        expect(create).not.toHaveBeenCalled()
      }
    }
  )

  it.each([
    { data: null, error: { code: 'agent-sessions/not-found', message: 'missing' } },
    { data: { id: 'agex_gone', state: 'ended' }, error: null },
    { data: null, error: { code: 'projects/forbidden', message: 'not allowed' } },
  ])('never launches under a different session when the requested parent cannot be used', async (response) => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_env_parent'
    fakeApi.projects.agentSessions.retrieve.mockResolvedValueOnce(response)
    const out = collector()
    expect(await runCli(
      ['delegate', '--task', 'Use my explicit parent', '--parent', 'agex_gone', '--json'],
      env,
      out
    )).toBe(1)
    expect(out.lines.join('\n')).toContain('Nothing was launched')
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
    expect(daemonMock.ensureDaemon).not.toHaveBeenCalled()
  })

  it('uses PROJECTS_PARENT_EXECUTION_ID over PROJECTS_EXECUTION_ID and honors --parent first', async () => {
    const mockSuccess = () => {
      fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
        data: {
          taskId: 'agex_child_p',
          executionId: 'agex_child_p',
          briefId: 'brief_p',
          runId: 'run_cli',
          status: 'queued',
          workState: 'none',
          hasPendingQuestion: false,
        },
        error: null,
      })
      fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
        data: { id: 'brief_p', key: 'PRJ-B1', title: 'Parent brief' },
        error: null,
      })
      fakeClient.call.mockResolvedValueOnce({
        ok: true,
        executionId: 'agex_child_p',
        route: 'claude',
        state: 'running',
        warnings: [],
      })
    }

    process.env.PROJECTS_EXECUTION_ID = 'agex_exec_fallback'
    process.env.PROJECTS_PARENT_EXECUTION_ID = 'agex_parent_env'
    mockSuccess()
    expect(
      await runCli(
        [
          'delegate',
          '--confirm-timeout',
          '0',
          '--task',
          'Check env precedence',
        ],
        env,
        collector()
      )
    ).toBe(0)
    expect(
      fakeApi.projects.delivery.delegations.create
    ).toHaveBeenLastCalledWith(
      'org_test',
      expect.objectContaining({ parentExecutionId: 'agex_parent_env' }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )

    fakeApi.projects.agentSessions.retrieve.mockResolvedValueOnce({
      data: { id: 'agex_parent_flag', state: 'active' }, error: null,
    })
    mockSuccess()
    expect(
      await runCli(
        [
          'delegate',
          '--confirm-timeout',
          '0',
          '--task',
          'Check flag precedence',
          '--parent',
          'agex_parent_flag',
        ],
        env,
        collector()
      )
    ).toBe(0)
    expect(
      fakeApi.projects.delivery.delegations.create
    ).toHaveBeenLastCalledWith(
      'org_test',
      expect.objectContaining({ parentExecutionId: 'agex_parent_flag' }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
  })

  it('passes allowOpenDecisions: true when --allow-open-decisions is given with --brief', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: {
        taskId: 'agex_child_override',
        executionId: 'agex_child_override',
        briefId: 'impbrf_blocked',
        runId: 'run_cli',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })
    fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
      data: { id: 'impbrf_blocked', key: 'PRJ-B9', title: 'Blocked brief' },
      error: null,
    })
    fakeClient.call.mockResolvedValueOnce({
      ok: true,
      executionId: 'agex_child_override',
      route: 'claude',
      state: 'running',
      warnings: [],
    })

    const out = collector()
    const code = await runCli(
      [
        'delegate',
        '--confirm-timeout',
        '0',
        '--brief',
        'impbrf_blocked',
        '--allow-open-decisions',
      ],
      env,
      out
    )

    expect(code).toBe(0)
    expect(fakeApi.projects.delivery.delegations.create).toHaveBeenCalledWith(
      'org_test',
      expect.objectContaining({
        parentExecutionId: 'agex_parent_root',
        briefId: 'impbrf_blocked',
        allowOpenDecisions: true,
      }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
  })

  it.each([
    [[], []],
    [[], ['codex']],
    [['--harness', 'codex'], ['codex-cli']],
  ] satisfies [string[], string[]][])(
    'prints a native command with requested model and effort (%j, %j)',
    async (flags, positional) => {
      process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
      await writeFile(
        join(tempHome, 'codex'),
        '#!/bin/sh\necho "codex 1.0.0"\n',
        {
          mode: 0o755,
        }
      )
      env = { ...env, pathDirs: [tempHome, ...env.pathDirs] }
      await writeInstalls(env, {
        profiles: {
          local: {
            harness: 'codex',
            model: 'gpt-5',
            effort: 'medium',
            account: 'second',
            env: { CODEX_HOME: tempHome },
          },
        },
      })

      fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
        data: {
          taskId: 'agex_child_down',
          executionId: 'agex_child_down',
          briefId: 'brief_down',
          runId: 'run_cli',
          status: 'queued',
          workState: 'none',
          hasPendingQuestion: false,
        },
        error: null,
      })

      fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
        data: {
          id: 'brief_down',
          key: 'PRJ-B101',
          title: 'Down brief',
          objective: 'Ship the down fix',
          scopePaths: ['src/**'],
          forbiddenPaths: [],
        },
        error: null,
      })

      daemonMock.ensureDaemon.mockResolvedValue(null)

      const out = collector()
      const code = await runCli(
        [
          'delegate',
          ...positional,
          '--brief',
          'brief_down',
          ...flags,
          '--account',
          'second',
          '--model',
          'gpt-6.2-sol',
          '--effort',
          'high',
        ],
        env,
        out
      )

      expect(code).toBe(0)
      const output = out.lines.join('\n')
      expect(output).toContain(
        '876 could not reach its local agent daemon, so no worker was started.'
      )
      expect(output).toContain('Brief PRJ-B101')
      expect(output).toContain('child task agex_child_down')
      expect(output).toContain('PROJECTS_BRIEF_ID=brief_down')
      expect(output).toContain(
        'env -u PROJECTS_DELEGATION_TOKEN -u PROJECTS_EXECUTION_ID'
      )
      expect(output).toContain(
        '-u PROJECTS_PARENT_EXECUTION_ID -u PROJECTS_PARENT_SESSION'
      )
      expect(output).toContain('PROJECTS_PARENT_SESSION=agex_parent_root')
      expect(output).toMatch(/ codex exec .*--model gpt-6\.2-sol/)
      expect(output).toContain('model_reasoning_effort="high"')
      expect(output).toContain(`CODEX_HOME=${tempHome}`)
      expect(output).toContain('projects_context')
      expect(output).toContain('Ship the down fix')
      expect(fakeApi.projects.delivery.delegations.create).toHaveBeenCalledWith(
        'org_test',
        expect.objectContaining({
          target: expect.objectContaining({
            account: 'second',
            model: 'gpt-6.2-sol',
            effort: 'high',
          }),
        }),
        expect.anything()
      )
    }
  )

  it.each([
    { recorded: ['agex_first', 'agex_second'], expected: 0 },
    { recorded: ['agex_first'], expected: 1 },
  ])(
    'launches only when Projects records all --after dependencies ($expected)',
    async ({ recorded, expected }) => {
      process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
      fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
        data: {
          taskId: 'agex_child',
          executionId: 'agex_child',
          briefId: null,
          status: 'queued',
          after: recorded,
        },
        error: null,
      })
      fakeClient.call.mockResolvedValueOnce({
        ok: true,
        state: 'queued',
        route: 'codex',
        queuedReason: 'waiting for agex_first, agex_second',
      })
      const out = collector()

      const code = await runCli(
        [
          'delegate',
          '--confirm-timeout',
          '0',
          '--task',
          'Work after two predecessors',
          '--after',
          'agex_first',
          '--after',
          'agex_second',
        ],
        env,
        out
      )

      expect(code).toBe(expected)
      expect(fakeApi.projects.delivery.delegations.create).toHaveBeenCalledWith(
        'org_test',
        expect.objectContaining({ after: ['agex_first', 'agex_second'] }),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      )
      if (expected === 0) {
        expect(fakeClient.call).toHaveBeenCalledWith(
          'delegation.start',
          expect.objectContaining({ executionId: 'agex_child' }),
          expect.any(Number)
        )
        expect(out.lines[0]).toMatch(
          /^Queued task agex_child .*waiting for agex_first, agex_second/
        )
      } else {
        expect(fakeClient.call).not.toHaveBeenCalled()
        expect(out.lines).toEqual([
          'Projects did not record all --after dependencies for agex_child. The worker was not started.',
        ])
      }
    }
  )

  it('requires a daemon before creating a delegation with dependencies', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    daemonMock.ensureDaemon.mockResolvedValueOnce(null)
    const out = collector()

    const code = await runCli(
      ['delegate', '--task', 'Wait for predecessor', '--after', 'agex_first'],
      env,
      out
    )

    expect(code).toBe(1)
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
    expect(out.lines).toEqual([
      'A local 876 daemon is required to queue a delegation with --after.',
    ])
  })

  it('rejects an --after flag with no execution ID before creating a delegation', async () => {
    const out = collector()

    const code = await runCli(
      ['delegate', '--task', 'Wait for predecessor', '--after'],
      env,
      out
    )

    expect(code).toBe(2)
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
    expect(out.lines).toEqual([
      '--after needs an Execution ID for each occurrence.',
    ])
  })

  it('reports no matching install instead of an unrunnable command when none can be determined', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: {
        taskId: 'agex_child_none',
        executionId: 'agex_child_none',
        briefId: 'brief_none',
        runId: 'run_cli',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })
    fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
      data: { id: 'brief_none', key: 'PRJ-B103', title: 'None' },
      error: null,
    })
    daemonMock.ensureDaemon.mockResolvedValue(null)

    const out = collector()
    const code = await runCli(['delegate', '--task', 'No install'], env, out)
    expect(code).toBe(1)
    expect(out.lines.join('\n')).toContain('No matching local install found')
  })

  it('maps preflight failure to projects/ code and exits 1', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'

    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: {
        taskId: 'agex_child_fail',
        executionId: 'agex_child_fail',
        briefId: 'brief_fail',
        runId: 'run_cli',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })

    fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
      data: { id: 'brief_fail', key: 'PRJ-B102', title: 'Fail brief' },
      error: null,
    })

    fakeClient.call.mockImplementation(async (method: string) => {
      if (method === 'ping') return { version: '0.1.0', pid: 5678 }
      if (method === 'delegation.start') {
        return {
          ok: false,
          executionId: 'agex_child_fail',
          code: 'workspace-not-installed',
          error:
            "/dir has a package.json but no node_modules. Run the project's install command there, or delegate again with install: true.",
        }
      }
      throw new Error(`Unexpected daemon method: ${method}`)
    })

    const out = collector()
    const code = await runCli(
      ['delegate', '--task', 'Preflight test'],
      env,
      out
    )

    expect(code).toBe(1)
    const output = out.lines.join('\n')
    expect(output).toContain('Error [projects/workspace-not-installed]')
    expect(output).toContain('has a package.json but no node_modules')
  })

  it('prints JSON refusal to stdout, one-line error to stderr, and exits 1 on --json preflight refusal', async () => {
    process.env.PROJECTS_PARENT_EXECUTION_ID = 'agex_parent_json'

    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: {
        taskId: 'agex_child_fail_json',
        executionId: 'agex_child_fail_json',
        briefId: 'brief_fail_json',
        runId: 'run_cli',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })

    fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
      data: {
        id: 'brief_fail_json',
        key: 'PRJ-B104',
        title: 'JSON fail brief',
      },
      error: null,
    })

    fakeClient.call.mockImplementation(async (method: string) => {
      if (method === 'delegation.start') {
        return {
          ok: false,
          executionId: 'agex_child_fail_json',
          code: 'auth-required',
          error: 'Not logged in.\nPlease sign in.',
        }
      }
      throw new Error(`Unexpected daemon method: ${method}`)
    })

    const out = collector()
    const code = await runCli(
      ['delegate', '--task', 'Preflight JSON test', '--json'],
      env,
      out
    )

    expect(code).toBe(1)
    expect(JSON.parse(out.lines.join('\n'))).toMatchObject({
      ok: false,
      code: 'projects/auth-required',
      error: 'Not logged in.\nPlease sign in.',
    })
    expect(out.errors).toEqual([
      'Error [projects/auth-required]: Not logged in. Please sign in.',
    ])
    expect(out.errors[0]).not.toContain('\n')
  })

  it('refuses a missing launch profile before creating an Execution', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    const out = collector()
    expect(
      await runCli(['delegate', '--task', 'Old flag', '--profile', 'x'], env, out)
    ).toBe(2)
    expect(out.lines.join('\n')).toContain('No launch profiles file found')
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
  })

  it('refuses an unknown account before creating an Execution on the API', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    await writeInstalls(env, {
      profiles: {},
    })

    const missingOut = collector()
    expect(
      await runCli(
        ['delegate', '--task', 'Check install', '--account', 'ghost'],
        env,
        missingOut
      )
    ).toBe(1)
    expect(missingOut.lines.join('\n')).toContain(
      'Error [projects/no-install]'
    )
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
  })

  it('refuses --effort for an install whose harness cannot take one (PROJ-230)', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    await writeInstalls(env, {
      profiles: { editor: { harness: 'cursor', model: 'auto' } },
    })
    const out = collector()
    expect(
      await runCli(
        [
          'delegate',
          '--confirm-timeout',
          '0',
          '--task',
          'Effort task',
          '--account',
          'editor',
          '--effort',
          'high',
        ],
        env,
        out
      )
    ).toBe(1)
    expect(out.lines.join('\n')).toContain(
      'Error [projects/invalid-model]: cursor does not support effort selection.'
    )
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
  })

  it('sends --effort with --account and prints the effective route (PROJ-230)', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    const binDir = join(tempHome, 'bin')
    await mkdir(binDir, { recursive: true })
    await writeFile(join(binDir, 'claude'), '#!/bin/sh\necho "claude 1.0.0"\n')
    await chmod(join(binDir, 'claude'), 0o755)
    env = { ...env, pathDirs: [binDir, '/usr/bin'] }
    await writeInstalls(env, {
      profiles: {
        'claude2-sonnet': {
          harness: 'claude',
          model: 'claude-sonnet-5-5',
          effort: 'medium',
        },
      },
    })
    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: {
        taskId: 'agex_child_eff',
        executionId: 'agex_child_eff',
        briefId: 'brief_eff',
        runId: 'run_cli',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })
    fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
      data: { id: 'brief_eff', key: 'PRJ-EFF', title: 'Effort brief' },
      error: null,
    })
    fakeClient.call.mockResolvedValueOnce({
      ok: true,
      executionId: 'agex_child_eff',
      route: 'claude2-sonnet',
      harness: 'claude',
      model: 'claude-sonnet-5-5',
      effort: 'high',
      state: 'running',
      warnings: [],
    })

    const out = collector()
    const code = await runCli(
      [
        'delegate',
        '--confirm-timeout',
        '0',
        '--task',
        'Effort task',
        '--account',
        'claude2-sonnet',
        '--model',
        'claude-sonnet-5-5',
        '--effort',
        'high',
      ],
      env,
      out
    )
    expect(code).toBe(0)
    expect(
      fakeApi.projects.delivery.delegations.create.mock.calls[0]![1]
    ).toMatchObject({
      target: {
        account: 'claude2-sonnet',
        model: 'claude-sonnet-5-5',
        effort: 'high',
      },
    })
    expect(out.lines.join('\n')).toContain(
      'claude2-sonnet (claude, claude-sonnet-5-5, high) on Brief PRJ-EFF'
    )
  })

  it('forwards the explicit worktree branch, base and plan folder to delegation.start', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: {
        taskId: 'agex_child_wt',
        executionId: 'agex_child_wt',
        briefId: 'brief_wt',
        runId: 'run_cli',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })
    fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
      data: { id: 'brief_wt', key: 'PRJ-WT', title: 'WT brief' },
      error: null,
    })
    fakeClient.call.mockResolvedValueOnce({
      ok: true,
      executionId: 'agex_child_wt',
      route: 'claude',
      state: 'running',
      warnings: [],
    })

    const out = collector()
    expect(
      await runCli(
        [
          'delegate',
          '--confirm-timeout',
          '0',
          '--task',
          'Isolated task',
          '--worktree',
          'worker/phase-1',
          '--base',
          'origin/main',
          '--plan-folder',
          'plans/rollout',
        ],
        env,
        out
      )
    ).toBe(0)
    expect(fakeClient.call).toHaveBeenCalledWith(
      'delegation.start',
      expect.objectContaining({
        executionId: 'agex_child_wt',
        worktree: true,
        worktreeSetup: { branch: 'worker/phase-1', base: 'origin/main', planFolder: 'plans/rollout' },
      }),
      expect.any(Number)
    )
  })

  it('rejects worktree setup flags before creating a delegation when isolation is not selected', async () => {
    for (const setup of [['--base', 'main'], ['--plan-folder', 'plans/rollout']]) {
      const out = collector()
      expect(await runCli(['delegate', '--task', 'Isolated task', ...setup], env, out)).toBe(2)
      expect(out.lines.join(' ')).toContain('require --worktree')
    }
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
  })

  it('forwards --issue to delegations.create and rejects a missing --issue value (PROJ-246)', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'

    const missingOut = collector()
    expect(
      await runCli(
        ['delegate', '--task', 'Fix board', '--issue'],
        env,
        missingOut
      )
    ).toBe(2)
    expect(missingOut.lines).toEqual(['--issue needs an Issue key or ID.'])
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()

    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: {
        taskId: 'agex_child_iss',
        executionId: 'agex_child_iss',
        briefId: 'brief_iss',
        runId: 'run_246',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })
    fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
      data: { id: 'brief_iss', key: 'PRJ-246', title: 'Fleet board' },
      error: null,
    })
    fakeClient.call.mockResolvedValueOnce({
      ok: true,
      executionId: 'agex_child_iss',
      route: 'codex',
      state: 'running',
      warnings: [],
    })

    const out = collector()
    expect(
      await runCli(
        [
          'delegate',
          '--confirm-timeout',
          '0',
          '--task',
          'Fix board',
          '--issue',
          'PROJ-246',
        ],
        env,
        out
      )
    ).toBe(0)
    expect(fakeApi.projects.delivery.delegations.create).toHaveBeenCalledWith(
      'org_test',
      expect.objectContaining({
        task: 'Fix board',
        issue: 'PROJ-246',
        parentExecutionId: 'agex_parent_root',
      }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
  })

  it('previews route, machine, and admission on --dry-run without creating a delegation or starting a worker (PROJ-255)', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    await mkdir(join(tempHome, '.876'), { recursive: true })
    await writeFile(
      join(tempHome, '.876', 'machine-id'),
      '11111111-1111-4111-8111-111111111111\n'
    )
    await writeFile(
      join(tempHome, '.876', 'machine.json'),
      JSON.stringify({ label: 'hz-main', role: 'agents', roots: [] })
    )
    const binDir = join(tempHome, 'bin')
    await mkdir(binDir, { recursive: true })
    await writeFile(join(binDir, 'codex'), '#!/bin/sh\necho "codex 1.0.0"\n')
    await chmod(join(binDir, 'codex'), 0o755)
    env = { ...env, pathDirs: [binDir, '/usr/bin'] }
    await writeInstalls(env, {
      profiles: {
        codex: { harness: 'codex', model: 'gpt-5', effort: 'medium' },
      },
    })

    const fleetData = {
      machines: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          label: 'hz-main',
          role: 'agents',
          online: true,
          draining: false,
          facts: { totalMemoryBytes: 8 * 1024 ** 3, cpuCount: 4 },
          snapshot: {
            availableMemoryBytes: 0,
            workerHeadroom: { workers: 3, maxWorkers: 3 },
            memoryPressure: 90,
            queuedCount: 0,
          },
          agents: Array.from({ length: 2 }, () => ({
            provenance: 'managed',
            state: 'running',
          })),
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          label: 'foxy-boxy',
          role: 'agents',
          online: true,
          draining: false,
          facts: { totalMemoryBytes: 16 * 1024 ** 3, cpuCount: 8 },
          snapshot: {
            availableMemoryBytes: 6000 * 1024 ** 2,
            workerHeadroom: { workers: 0, maxWorkers: 4 },
            memoryPressure: 1,
            queuedCount: 0,
          },
          agents: [],
        },
      ],
      accounts: [],
    }
    fakeApi.projects.delivery.fleet = {
      retrieve: vi.fn().mockResolvedValue({ data: fleetData, error: null }),
    }
    fakeApi.projects.delivery.machines = {
      executionBoard: vi
        .fn()
        .mockResolvedValue({ data: { machines: [] }, error: null }),
    }
    daemonMock.createDaemonClient.mockReturnValue(undefined)

    await writeFile(
      join(tempHome, '.876', 'profiles.json'),
      JSON.stringify({
        profiles: {
          preview: {
            harness: 'codex',
            account: 'codex',
            model: 'gpt-5',
            effort: 'low',
          },
        },
      })
    )
    const jsonOut = collector()
    const jsonCode = await runCli(
      [
        'delegate',
        '--confirm-timeout',
        '0',
        '--task',
        'Preview only',
        '--profile',
        'preview',
        '--effort',
        'medium',
        '--dry-run',
        '--json',
      ],
      env,
      jsonOut
    )
    expect(jsonCode).toBe(0)
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
    expect(daemonMock.ensureDaemon).not.toHaveBeenCalled()
    expect(fakeClient.call).not.toHaveBeenCalled()
    const payload = JSON.parse(jsonOut.lines.join('\n'))
    const warning = '3 workers running, hz-main allows 3; new launches wait for a slot.'
    expect(payload).toMatchObject({
      ok: true,
      dryRun: true,
      status: 'dry-run',
      route: 'codex, gpt-5, medium',
      harness: 'codex',
      model: 'gpt-5',
      effort: 'medium',
      machine: {
        id: '11111111-1111-4111-8111-111111111111',
        label: 'hz-main',
        local: true,
      },
      admission: {
        decision: 'admitted',
        reasonCode: null,
        numbers: {
          availableMb: 0,
          pressure: 90,
          requiredMb: 1500,
          workers: 3,
          maxWorkers: 3,
        },
        warnings: [{ code: 'MACHINE_AT_CAPACITY', message: warning }],
      },
      warnings: [warning],
    })

    const textOut = collector()
    const textCode = await runCli(
      ['delegate', '--task', 'Preview only', '--account', 'codex', '--dry-run'],
      env,
      textOut
    )
    expect(textCode).toBe(0)
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
    const text = textOut.lines.join('\n')
    expect(text).toContain('Dry run')
    expect(text).toContain('admitted')
    expect(text).toContain(`warning: ${warning}`)
  })

  it('prints admission hold reason with numbers and suggests an online machine with room in text and --json (PROJ-247)', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    await mkdir(join(tempHome, '.876'), { recursive: true })
    await writeFile(
      join(tempHome, '.876', 'machine-id'),
      '11111111-1111-4111-8111-111111111111\n'
    )
    await writeFile(
      join(tempHome, '.876', 'machine.json'),
      JSON.stringify({ label: 'hz-main', role: 'agents', roots: [] })
    )

    const fleetData = {
      machines: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          label: 'hz-main',
          role: 'agents',
          online: true,
          draining: false,
          facts: { totalMemoryBytes: 8 * 1024 ** 3, cpuCount: 4 },
          snapshot: {
            availableMemoryBytes: 420 * 1024 ** 2,
            workerHeadroom: { workers: 0, maxWorkers: 2 },
            memoryPressure: 2,
            queuedCount: 1,
          },
          agents: [],
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          label: 'foxy-boxy',
          role: 'agents',
          online: true,
          draining: false,
          facts: { totalMemoryBytes: 16 * 1024 ** 3, cpuCount: 8 },
          snapshot: {
            availableMemoryBytes: 7200 * 1024 ** 2,
            workerHeadroom: { workers: 0, maxWorkers: 4 },
            memoryPressure: 1,
            queuedCount: 0,
          },
          agents: [],
        },
      ],
      accounts: [],
    }
    fakeApi.projects.delivery.fleet = {
      retrieve: vi.fn().mockResolvedValue({ data: fleetData, error: null }),
    }
    fakeApi.projects.delivery.machines = {
      executionBoard: vi
        .fn()
        .mockResolvedValue({ data: { machines: [] }, error: null }),
    }

    const scenarios = [
      {
        code: 'DEPENDENCY_PENDING',
        reason: 'waiting for agex_dependency',
        numbers: { availableMb: 0, pressure: 90 },
      },
      {
        code: 'FAIR_SHARE',
        reason:
          'orchestrator already has 1 queued request on this machine (limit 1)',
        numbers: { orchestratorQueued: 1, queuedCount: 2 },
      },
      {
        code: 'MACHINE_AT_CAPACITY',
        reason: '2 workers running, this machine allows 2',
        numbers: { workers: 2, maxWorkers: 2 },
      },
    ]

    for (const scenario of scenarios) {
      for (const json of [false, true]) {
        fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
          data: {
            taskId: 'agex_queued_1',
            executionId: 'agex_queued_1',
            briefId: 'brief_q',
            runId: 'run_q',
            status: 'queued',
            workState: 'none',
            hasPendingQuestion: false,
          },
          error: null,
        })
        fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
          data: { id: 'brief_q', key: 'PRJ-247', title: 'Admission' },
          error: null,
        })
        fakeClient.call.mockResolvedValueOnce({
          ok: true,
          executionId: 'agex_queued_1',
          route: 'codex',
          state: 'queued',
          queuedReason: scenario.reason,
          admission: {
            decision: 'queued',
            reasonCode: scenario.code,
            reason: scenario.reason,
            queuePosition: 2,
            numbers: scenario.numbers,
          },
          warnings: [],
        })

        const out = collector()
        const exitCode = await runCli(
          ['delegate', '--task', 'Queued work', ...(json ? ['--json'] : [])],
          env,
          out
        )
        expect(exitCode).toBe(0)
        if (json) {
          const parsed = JSON.parse(out.lines.join('\n'))
          expect(parsed).toMatchObject({
            status: 'queued',
            admission: {
              decision: 'queued',
              reasonCode: scenario.code,
              reason: scenario.reason,
              queuePosition: 2,
              numbers: scenario.numbers,
              suggestedMachines: [
                expect.objectContaining({
                  label: 'foxy-boxy',
                  availableMb: 7200,
                }),
              ],
            },
          })
          expect(parsed.queuedReason).toContain(scenario.code)
        } else {
          const text = out.lines.join('\n')
          expect(text).toContain(scenario.code)
          expect(text).toContain(scenario.reason)
          expect(text).toContain('queue #2')
          expect(text).toContain('foxy-boxy')
          expect(text).toContain('--machine foxy-boxy')
        }
      }
    }
  })

  it('targets another enrolled machine under the verified remote parent with --on and skips local workspace-missing check (PROJ-247)', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    await mkdir(join(tempHome, '.876'), { recursive: true })
    await writeFile(
      join(tempHome, '.876', 'machine-id'),
      '11111111-1111-4111-8111-111111111111\n'
    )
    const fleetData = {
      machines: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          label: 'hz-main',
          role: 'agents',
          online: true,
          draining: false,
          agents: [],
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          label: 'foxy-boxy',
          role: 'agents',
          online: true,
          draining: false,
          facts: { totalMemoryBytes: 16 * 1024 ** 3, cpuCount: 8 },
          snapshot: {
            availableMemoryBytes: 8000 * 1024 ** 2,
            memoryPressure: 0,
            queuedCount: 0,
          },
          agents: [],
        },
        {
          id: '33333333-3333-4333-8333-333333333333',
          label: 'dead-box',
          role: 'agents',
          online: false,
          draining: false,
          agents: [],
        },
      ],
      accounts: [],
    }
    fakeApi.projects.delivery.fleet = {
      retrieve: vi.fn().mockResolvedValue({ data: fleetData, error: null }),
    }
    fakeApi.projects.delivery.machines = {
      executionBoard: vi
        .fn()
        .mockResolvedValue({ data: { machines: [] }, error: null }),
    }
    const submitDelegateStart = vi.fn().mockResolvedValue({
      data: {
        object: 'daemon-command',
        id: 'dcmd_remote_1',
        kind: 'delegate_start',
        machineId: '22222222-2222-4222-8222-222222222222',
        machineLabel: 'foxy-boxy',
        status: 'pending',
        executionId: 'agex_remote_child',
        runId: 'run_remote',
        requestedByExecutionId: 'agex_parent_root',
        payload: {
          executionId: 'agex_remote_child',
          cwd: '/foxy/only/workspace',
        },
        result: null,
        createdAt: 100,
        acknowledgedAt: null,
        startedAt: null,
        finishedAt: null,
        expiresAt: 400,
      },
      error: null,
    })
    const retrieveCmd = vi.fn().mockResolvedValue({
      data: {
        object: 'daemon-command',
        id: 'dcmd_remote_1',
        kind: 'delegate_start',
        machineId: '22222222-2222-4222-8222-222222222222',
        machineLabel: 'foxy-boxy',
        status: 'succeeded',
        executionId: 'agex_remote_child',
        runId: 'run_remote',
        requestedByExecutionId: 'agex_parent_root',
        payload: {
          executionId: 'agex_remote_child',
          cwd: '/foxy/only/workspace',
        },
        result: {
          exitCode: 0,
          busy: false,
          outputTail: null,
          worktreeRemoved: null,
          error: null,
          delegation: {
            ok: true,
            executionId: 'agex_remote_child',
            route: 'codex',
            harness: 'codex',
            model: 'gpt-5',
            state: 'running',
            admission: {
              machineId: '22222222-2222-4222-8222-222222222222',
              machineLabel: 'foxy-boxy',
              decision: 'admitted',
              reasonCode: null,
              reason: null,
            },
            warnings: [],
          },
        },
        createdAt: 100,
        acknowledgedAt: 101,
        startedAt: 101,
        finishedAt: 102,
        expiresAt: 400,
      },
      error: null,
    })
    fakeApi.projects.delivery.daemonCommands = {
      submitDelegateStart,
      retrieve: retrieveCmd,
    }

    // Offline target is rejected cleanly before creating a delegation.
    const offlineOut = collector()
    expect(
      await runCli(
        ['delegate', '--task', 'Remote work', '--machine', 'dead-box'],
        env,
        offlineOut
      )
    ).toBe(1)
    expect(offlineOut.lines.join('\n')).toContain('projects/machine-offline')
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()

    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: {
        taskId: 'agex_remote_child',
        executionId: 'agex_remote_child',
        briefId: 'brief_r',
        runId: 'run_remote',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })
    fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
      data: { id: 'brief_r', key: 'PRJ-REM', title: 'Remote' },
      error: null,
    })

    fakeApi.projects.agentSessions.retrieve.mockResolvedValueOnce({
      data: { id: 'agex_parent_root', state: 'active', processAuthority: 'projects' }, error: null,
    })
    const out = collector()
    const code = await runCli(
      [
        'delegate',
        '--confirm-timeout',
        '0',
        '--task',
        'Remote work',
        '--on',
        'foxy-boxy',
        '--parent',
        'agex_parent_root',
        '--account',
        'codex',
        '--cwd',
        '/foxy/only/workspace',
        '--json',
      ],
      env,
      out
    )
    expect(code).toBe(0)
    expect(fakeApi.projects.delivery.delegations.create).toHaveBeenCalledWith(
      'org_test',
      expect.objectContaining({
        machineId: '22222222-2222-4222-8222-222222222222',
        parentExecutionId: 'agex_parent_root',
      }),
      expect.anything()
    )
    expect(submitDelegateStart).toHaveBeenCalledWith(
      'org_test',
      expect.objectContaining({
        machine: '22222222-2222-4222-8222-222222222222',
        executionId: 'agex_remote_child',
        cwd: '/foxy/only/workspace',
        requestedByExecutionId: 'agex_parent_root',
      }),
      expect.anything()
    )
    expect(daemonMock.ensureDaemon).not.toHaveBeenCalled()
    expect(JSON.parse(out.lines.join('\n'))).toMatchObject({
      status: 'unconfirmed',
      commandId: 'dcmd_remote_1',
      machine: {
        id: '22222222-2222-4222-8222-222222222222',
        label: 'foxy-boxy',
        local: false,
      },
      admission: {
        decision: 'admitted',
      },
    })
  })

  it('auto-places launch on another enrolled machine when --cwd exists only there (PROJ-247)', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    await mkdir(join(tempHome, '.876'), { recursive: true })
    await writeFile(
      join(tempHome, '.876', 'machine-id'),
      '11111111-1111-4111-8111-111111111111\n'
    )
    await writeFile(
      join(tempHome, '.876', 'machine.json'),
      JSON.stringify({ label: 'hz-main', role: 'agents', roots: [] })
    )
    const fleetSummary = {
      machines: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          label: 'hz-main',
          role: 'agents',
          online: true,
          draining: false,
          agents: [],
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          label: 'foxy-boxy',
          role: 'agents',
          online: true,
          draining: false,
          facts: { totalMemoryBytes: 16 * 1024 ** 3, cpuCount: 8 },
          snapshot: {
            availableMemoryBytes: 7000 * 1024 ** 2,
            memoryPressure: 0,
            queuedCount: 0,
          },
          agents: [],
        },
      ],
      accounts: [],
    }
    const foxyDetail = {
      machines: [
        {
          ...fleetSummary.machines[1]!,
          inventories: {
            checkouts: [
              {
                path: '/foxy/repo',
                remote: null,
                branch: 'main',
                dirty: false,
              },
            ],
            tools: [],
            credentials: [],
          },
        },
      ],
      accounts: [],
    }
    fakeApi.projects.delivery.fleet = {
      retrieve: vi.fn(async (_org: string, query?: { machine?: string }) => ({
        data: query?.machine ? foxyDetail : fleetSummary,
        error: null,
      })),
    }
    fakeApi.projects.delivery.machines = {
      executionBoard: vi
        .fn()
        .mockResolvedValue({ data: { machines: [] }, error: null }),
    }
    fakeApi.projects.delivery.daemonCommands = {
      submitDelegateStart: vi.fn().mockResolvedValue({
        data: {
          object: 'daemon-command',
          id: 'dcmd_auto_1',
          kind: 'delegate_start',
          machineId: '22222222-2222-4222-8222-222222222222',
          machineLabel: 'foxy-boxy',
          status: 'succeeded',
          executionId: 'agex_auto_child',
          runId: 'run_auto',
          requestedByExecutionId: 'agex_parent_root',
          payload: {
            executionId: 'agex_auto_child',
            cwd: '/foxy/repo/packages/app',
          },
          result: {
            exitCode: 0,
            busy: false,
            outputTail: null,
            worktreeRemoved: null,
            error: null,
            delegation: {
              ok: true,
              executionId: 'agex_auto_child',
              route: 'codex',
              state: 'running',
              warnings: [],
            },
          },
          createdAt: 100,
          acknowledgedAt: 101,
          startedAt: 101,
          finishedAt: 102,
          expiresAt: 400,
        },
        error: null,
      }),
      retrieve: vi.fn(),
    }
    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: {
        taskId: 'agex_auto_child',
        executionId: 'agex_auto_child',
        briefId: 'brief_auto',
        runId: 'run_auto',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })
    fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
      data: { id: 'brief_auto', key: 'PRJ-AUTO', title: 'Auto remote' },
      error: null,
    })

    const out = collector()
    const code = await runCli(
      [
        'delegate',
        '--confirm-timeout',
        '0',
        '--task',
        'Work on foxy repo',
        '--cwd',
        '/foxy/repo/packages/app',
      ],
      env,
      out
    )
    expect(code).toBe(0)
    const text = out.lines.join('\n')
    expect(text).toContain('placing launch on foxy-boxy')
    expect(text).toContain('on foxy-boxy')
    expect(
      fakeApi.projects.delivery.daemonCommands.submitDelegateStart
    ).toHaveBeenCalledWith(
      'org_test',
      expect.objectContaining({
        machine: '22222222-2222-4222-8222-222222222222',
        cwd: '/foxy/repo/packages/app',
      }),
      expect.anything()
    )
  })

  it('rejects unknown flags and never exits 0 silently on failure states', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'

    const unknownJson = collector()
    expect(
      await runCli(
        ['delegate', '--task', 'Check flags', '--bogus-flag', '--json'],
        env,
        unknownJson
      )
    ).toBe(2)
    expect(JSON.parse(unknownJson.lines.join('\n'))).toMatchObject({
      ok: false,
      error: expect.stringContaining('--bogus-flag'),
    })
    expect(unknownJson.errors.join('\n')).toContain('--bogus-flag')
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()

    // Missing calling execution in --json mode exits 2 with JSON error + stderr.
    delete process.env.PROJECTS_EXECUTION_ID
    const missingParent = collector()
    expect(
      await runCli(
        ['delegate', '--task', 'No parent', '--json'],
        env,
        missingParent
      )
    ).toBe(2)
    expect(JSON.parse(missingParent.lines.join('\n'))).toMatchObject({
      ok: false,
      error: expect.stringContaining('No calling session could be started'),
    })
    expect(missingParent.errors.join('\n')).toContain(
      'No calling session could be started'
    )

    // Unexpected exited state from daemon never silently exits 0.
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: {
        taskId: 'agex_bad_state',
        executionId: 'agex_bad_state',
        briefId: null,
        runId: 'run_bad',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })
    fakeClient.call.mockResolvedValueOnce({
      ok: true,
      executionId: 'agex_bad_state',
      route: 'codex',
      state: 'exited',
      warnings: [],
    })
    const badStateOut = collector()
    expect(
      await runCli(['delegate', '--task', 'Unexpected exit'], env, badStateOut)
    ).toBe(1)
    expect(badStateOut.lines.join('\n')).toContain('unexpected state "exited"')
  })

  it('prints held reason when a remote launch is held by a non-polling or stale-build daemon (PROJ-706)', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    await mkdir(join(tempHome, '.876'), { recursive: true })
    await writeFile(
      join(tempHome, '.876', 'machine-id'),
      '11111111-1111-4111-8111-111111111111\n'
    )
    await writeFile(
      join(tempHome, '.876', 'machine.json'),
      JSON.stringify({ label: 'hz-main', role: 'agents', roots: [] })
    )
    const stalePollAt = Math.floor(Date.now() / 1000) - 120
    const buildApi = (
      remoteMachine: Record<string, unknown>,
      board: unknown = { machines: [] }
    ) => ({
      organizationId: 'org_test',
      projects: {
        agentSessions: { retrieve: vi.fn() },
        delivery: {
          fleet: {
            retrieve: vi.fn().mockResolvedValue({
              data: {
                machines: [
                  {
                    id: '11111111-1111-4111-8111-111111111111',
                    label: 'hz-main',
                    role: 'agents',
                    online: true,
                    draining: false,
                    agents: [],
                  },
                  {
                    id: '22222222-2222-4222-8222-222222222222',
                    label: 'foxy-boxy',
                    role: 'agents',
                    online: true,
                    draining: false,
                    agents: [],
                    ...remoteMachine,
                  },
                ],
                accounts: [],
              },
              error: null,
            }),
          },
          machines: {
            executionBoard: vi
              .fn()
              .mockResolvedValueOnce({ data: { machines: [] }, error: null })
              .mockResolvedValue({ data: board, error: null }),
          },
          daemonCommands: {
            submitDelegateStart: vi.fn().mockResolvedValue({
              data: {
                object: 'daemon-command',
                id: 'dcmd_held_1',
                kind: 'delegate_start',
                machineId: '22222222-2222-4222-8222-222222222222',
                machineLabel: 'foxy-boxy',
                status: 'pending',
                executionId: 'agex_held_1',
                runId: 'run_held',
                requestedByExecutionId: 'agex_parent_root',
                payload: {
                  executionId: 'agex_held_1',
                  cwd: '/foxy/repo',
                },
                result: null,
                createdAt: 100,
                acknowledgedAt: null,
                startedAt: null,
                finishedAt: null,
                expiresAt: 400,
              },
              error: null,
            }),
          },
          delegations: {
            create: vi.fn().mockResolvedValue({
              data: {
                taskId: 'agex_held_1',
                executionId: 'agex_held_1',
                briefId: 'brief_held',
                runId: 'run_held',
                status: 'queued',
                workState: 'none',
                hasPendingQuestion: false,
              },
              error: null,
            }),
          },
          briefs: {
            retrieve: vi.fn().mockResolvedValue({
              data: { id: 'brief_held', key: 'PRJ-HELD', title: 'Held' },
              error: null,
            }),
          },
        },
      },
    })

    apiMock.resolveDelegationApi.mockResolvedValueOnce(
      buildApi({ lastHeartbeatAt: stalePollAt, sampledAt: stalePollAt })
    )
    const notPollingOut = collector()
    const code1 = await runCli(
      [
        'delegate',
        '--confirm-timeout',
        '0',
        '--task',
        'Remote work',
        '--machine',
        'foxy-boxy',
        '--cwd',
        '/foxy/repo',
      ],
      env,
      notPollingOut
    )
    expect(code1).toBe(0)
    expect(notPollingOut.lines.join('\n')).toContain(
      `held: foxy-boxy daemon not polling since ${new Date(stalePollAt * 1000).toISOString()}`
    )

    apiMock.resolveDelegationApi.mockResolvedValueOnce(
      buildApi({
        lastHeartbeatAt: Math.floor(Date.now() / 1000) - 5,
        daemonBuildStale: true,
      })
    )
    const staleBuildOut = collector()
    const code2 = await runCli(
      [
        'delegate',
        '--confirm-timeout',
        '0',
        '--task',
        'Remote work',
        '--machine',
        'foxy-boxy',
        '--cwd',
        '/foxy/repo',
      ],
      env,
      staleBuildOut
    )
    expect(code2).toBe(0)
    expect(staleBuildOut.lines.join('\n')).toContain(
      'held: foxy-boxy daemon build is stale'
    )
    const board = {
      machines: [{
        machineId: '22222222-2222-4222-8222-222222222222',
        label: 'foxy-boxy',
        requests: [
          { key: 'unrelated_running', state: 'running' },
          { key: 'agex_held_1', state: 'blocked', reasonCode: 'OPERATION_LOCK_HELD', reasonDetail: 'waiting on deploy lock' },
        ],
      }],
    }
    for (const json of [false, true]) {
      const pending = buildApi({
        lastHeartbeatAt: Math.floor(Date.now() / 1000),
        snapshot: { memoryPressure: 0, availableMemoryBytes: 2672 * 1024 * 1024 },
      }, board)
      apiMock.resolveDelegationApi.mockResolvedValueOnce(pending)
      const out = collector()
      expect(await runCli(
        ['delegate', '--confirm-timeout', '0', '--task', 'Remote queued work',
          '--machine', 'foxy-boxy', '--cwd', '/foxy/repo', ...(json ? ['--json'] : [])],
        env,
        out
      )).toBe(0)
      expect(pending.projects.delivery.machines.executionBoard).toHaveBeenCalledTimes(2)
      if (json) {
        expect(JSON.parse(out.lines.join('\n'))).toMatchObject({
          status: 'queued',
          admission: {
            reasonCode: 'OPERATION_LOCK_HELD',
            reason: 'waiting on deploy lock',
            queuePosition: 1,
            numbers: { availableMb: 2672, pressure: 0 },
          },
        })
      } else {
        expect(out.lines.join('\n')).toContain('OPERATION_LOCK_HELD: waiting on deploy lock (queue #1)')
      }
    }

  })
})

describe('eight76 delegate never fails silently (PROJ-220)', () => {
  const env = { homeDir: '/nonexistent-proj220' } as HostEnvironment
  beforeEach(() => {
    vi.stubEnv('PROJECTS_DELEGATION_TOKEN', undefined)
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })
  it('reports a thrown error and exits non-zero, also in --json mode', async () => {
    apiMock.resolveDelegationApi.mockRejectedValue(new Error('boom'))
    for (const json of [false, true]) {
      const out = collector()
      const code = await runCli(
        ['delegate', '--task', 'x', ...(json ? ['--json'] : [])],
        env,
        out
      )
      expect(code).toBe(1)
      expect(out.lines.join('\n')).toContain('boom')
      if (json) expect(out.errors.join('\n')).toContain('boom')
    }
  })
  it('turns a closed-Run API error into stderr output in --json mode', async () => {
    apiMock.resolveDelegationApi.mockResolvedValue({
      organizationId: 'org',
      projects: {
        agentSessions: { retrieve: vi.fn().mockResolvedValue({ data: { id: 'agex_p', state: 'active' }, error: null }) },
        delivery: {
          delegations: {
            create: vi.fn(async () => ({
              data: null,
              error: {
                code: 'projects/run-immutable',
                message: 'Run 3 (run_x, completed) is closed. Pass --issue.',
              },
            })),
          },
          briefs: { retrieve: vi.fn() },
        },
      },
    })
    const out = collector()
    const code = await runCli(
      ['delegate', '--task', 'x', '--parent', 'agex_p', '--json'],
      env,
      out
    )
    expect(code).toBe(1)
    expect(out.errors.join('\n')).toContain('Run 3')
  })
})
