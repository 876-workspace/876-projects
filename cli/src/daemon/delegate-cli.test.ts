import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runCli, type CliOutput } from '../cli.js'
import type { HostEnvironment } from '../env.js'
import { writeProfilesConfig } from './profiles.js'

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
      delivery: {
        delegations: {
          create: ReturnType<typeof vi.fn>
        }
        briefs: {
          retrieve: ReturnType<typeof vi.fn>
        }
      }
    }
  }

  beforeEach(async () => {
    vi.clearAllMocks()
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
    await rm(tempHome, { recursive: true, force: true })
  })

  it('prints usage including --parent and returns 2 when neither task nor brief is passed', async () => {
    const out = collector()
    const code = await runCli(['delegate'], env, out)
    expect(code).toBe(2)
    expect(out.lines.join('\n')).toContain(
      'Usage: eight76 delegate --task <text>|--brief <id> [--parent <id>]'
    )
  })

  it('launches through the daemon and prints launched summary', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    const binDir = join(tempHome, 'bin')
    await mkdir(binDir, { recursive: true })
    await writeFile(join(binDir, 'claude'), '#!/bin/sh\necho "claude 1.0.0"\n')
    await chmod(join(binDir, 'claude'), 0o755)
    env = { ...env, pathDirs: [binDir, '/usr/bin'] }
    await writeProfilesConfig(env, {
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
          profile: 'claude',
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
        '--task',
        'Run CLI delegation test',
        '--role',
        'implementer',
        '--profile',
        'claude',
      ],
      env,
      out
    )

    expect(code).toBe(0)
    const output = out.lines.join('\n')
    expect(output).toContain(
      'Started claude (claude, default) on Brief PRJ-B100 as task agex_child_cli.'
    )
    expect(output).toContain('You will get a notice when it finishes')
    expect(fakeClient.call).toHaveBeenCalledWith(
      'delegation.start',
      expect.objectContaining({
        executionId: 'agex_child_cli',
      }),
      expect.any(Number)
    )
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
        profile: 'claude',
        state: 'running',
        warnings: [],
      })
    }

    process.env.PROJECTS_EXECUTION_ID = 'agex_exec_fallback'
    process.env.PROJECTS_PARENT_EXECUTION_ID = 'agex_parent_env'
    mockSuccess()
    expect(
      await runCli(
        ['delegate', '--task', 'Check env precedence'],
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

    mockSuccess()
    expect(
      await runCli(
        [
          'delegate',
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
      profile: 'claude',
      state: 'running',
      warnings: [],
    })

    const out = collector()
    const code = await runCli(
      ['delegate', '--brief', 'impbrf_blocked', '--allow-open-decisions'],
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

  it('prints daemon unreachable summary with native command when daemon cannot be reached', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'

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
        '--task',
        'Run unreachable test',
        '--harness',
        'codex',
        '--model',
        'gpt-5',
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
    expect(output).toContain('PROJECTS_PARENT_SESSION=agex_parent_root')
    expect(output).toMatch(/ codex exec .*--model gpt-5/)
    expect(output).toContain('projects_context')
    expect(output).toContain('Ship the down fix')
  })

  it('reports no launch profile instead of an unrunnable command when none can be determined', async () => {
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
    const code = await runCli(['delegate', '--task', 'No profile'], env, out)
    expect(code).toBe(1)
    expect(out.lines.join('\n')).toContain('No launch profile found')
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
          code: 'no-quota',
          error:
            '876-no-quota: claude-sonnet-5-5\n  claude2 (claude)  exhausted',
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
    expect(JSON.parse(out.lines.join('\n'))).toEqual({
      ok: false,
      code: 'projects/no-quota',
      error: '876-no-quota: claude-sonnet-5-5\n  claude2 (claude)  exhausted',
    })
    expect(out.errors).toEqual([
      'Error [projects/no-quota]: 876-no-quota: claude-sonnet-5-5 claude2 (claude) exhausted',
    ])
    expect(out.errors[0]).not.toContain('\n')
  })

  it('refuses unknown or invalid profiles before creating an Execution on the API', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    await writeProfilesConfig(env, {
      profiles: {
        bad_access: {
          harness: 'agy',
          model: 'gemini-4-argon-high',
          access: 'trusted',
        },
      },
    })

    const missingOut = collector()
    expect(
      await runCli(
        ['delegate', '--task', 'Check profile', '--profile', 'ghost'],
        env,
        missingOut
      )
    ).toBe(1)
    expect(missingOut.lines.join('\n')).toContain(
      'Error [projects/profile-not-found]'
    )
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()

    const badAccessOut = collector()
    expect(
      await runCli(
        ['delegate', '--task', 'Check access', '--profile', 'bad_access'],
        env,
        badAccessOut
      )
    ).toBe(1)
    expect(badAccessOut.lines.join('\n')).toContain(
      'Error [projects/access-unsupported]'
    )
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
  })

  it('forwards --worktree to delegation.start', async () => {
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
      profile: 'claude',
      state: 'running',
      warnings: [],
    })

    const out = collector()
    expect(
      await runCli(
        ['delegate', '--task', 'Isolated task', '--worktree'],
        env,
        out
      )
    ).toBe(0)
    expect(fakeClient.call).toHaveBeenCalledWith(
      'delegation.start',
      expect.objectContaining({
        executionId: 'agex_child_wt',
        worktree: true,
      }),
      expect.any(Number)
    )
  })
})
