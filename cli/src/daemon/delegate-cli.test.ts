import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeState } from '@876/projects/agent-session-state'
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
      'Usage: eight76 delegate --task <text>|--brief <id> [--issue <key>] [--parent <id>]'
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
        'orchestrator',
        '--grant',
        'issue.update, goal.manage',
        '--profile',
        'claude',
      ],
      env,
      out
    )

    expect(code).toBe(0)
    const output = out.lines.join('\n')
    expect(output).toContain(
      'Started claude (claude, sonnet) on Brief PRJ-B100 as task agex_child_cli.'
    )
    expect(output).toContain('You will get a notice when it finishes')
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
        profile: 'claude',
        state: 'running',
        warnings: [],
      })

      const out = collector()
      const code = await runCli(
        ['delegate', '--task', 'Native session task'],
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
          'Call projects_session start and retry'
        )
        expect(create).not.toHaveBeenCalled()
      }
    }
  )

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
    await writeFile(join(tempHome, 'codex'), '#!/bin/sh\necho "codex 1.0.0"\n', {
      mode: 0o755,
    })
    env = { ...env, pathDirs: [tempHome, ...env.pathDirs] }
    await writeProfilesConfig(env, {
      profiles: { local: { harness: 'codex', model: 'gpt-5', effort: 'medium' } },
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
        '--task',
        'Run unreachable test',
        '--profile',
        'local',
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
    expect(output).toContain('env -u PROJECTS_DELEGATION_TOKEN -u PROJECTS_EXECUTION_ID')
    expect(output).toContain('-u PROJECTS_PARENT_EXECUTION_ID -u PROJECTS_PARENT_SESSION')
    expect(output).toContain('PROJECTS_PARENT_SESSION=agex_parent_root')
    expect(output).toMatch(/ codex exec .*--model gpt-5/)
    expect(output).toContain('model_reasoning_effort="high"')
    expect(output).toContain('projects_context')
    expect(output).toContain('Ship the down fix')
  })

  it.each([
    { recorded: ['agex_first', 'agex_second'], expected: 0 },
    { recorded: ['agex_first'], expected: 1 },
  ])('launches only when Projects records all --after dependencies ($expected)', async ({ recorded, expected }) => {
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
      profile: 'codex',
      queuedReason: 'waiting for agex_first, agex_second',
    })
    const out = collector()

    const code = await runCli(
      [
        'delegate',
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
  })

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
    expect(out.lines).toEqual(['--after needs an Execution ID for each occurrence.'])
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

  it('refuses --effort for a profile whose harness cannot take one (PROJ-230)', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    await writeProfilesConfig(env, {
      profiles: { editor: { harness: 'cursor', model: 'auto' } },
    })
    const out = collector()
    expect(
      await runCli(
        [
          'delegate',
          '--task',
          'Effort task',
          '--profile',
          'editor',
          '--effort',
          'high',
        ],
        env,
        out
      )
    ).toBe(1)
    expect(out.lines.join('\n')).toContain(
      'Error [projects/invalid-model]: Effort "high" was requested for editor, but cursor does not support effort selection.'
    )
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
  })

  it('sends --effort with --profile and prints the effective route (PROJ-230)', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    const binDir = join(tempHome, 'bin')
    await mkdir(binDir, { recursive: true })
    await writeFile(join(binDir, 'claude'), '#!/bin/sh\necho "claude 1.0.0"\n')
    await chmod(join(binDir, 'claude'), 0o755)
    env = { ...env, pathDirs: [binDir, '/usr/bin'] }
    await writeProfilesConfig(env, {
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
      profile: 'claude2-sonnet',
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
        '--task',
        'Effort task',
        '--profile',
        'claude2-sonnet',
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
        profile: 'claude2-sonnet',
        harness: 'claude',
        model: 'claude-sonnet-5-5',
        effort: 'high',
      },
    })
    expect(out.lines.join('\n')).toContain(
      'Started claude2-sonnet (claude, claude-sonnet-5-5, high) on Brief PRJ-EFF'
    )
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

  it('forwards --issue to delegations.create and rejects a missing --issue value (PROJ-246)', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'

    const missingOut = collector()
    expect(
      await runCli(['delegate', '--task', 'Fix board', '--issue'], env, missingOut)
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
      profile: 'codex',
      state: 'running',
      warnings: [],
    })

    const out = collector()
    expect(
      await runCli(
        ['delegate', '--task', 'Fix board', '--issue', 'PROJ-246'],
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
})

describe('eight76 delegate never fails silently (PROJ-220)', () => {
  const env = { homeDir: '/nonexistent-proj220' } as HostEnvironment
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
        agentSessions: { retrieve: vi.fn() },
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
