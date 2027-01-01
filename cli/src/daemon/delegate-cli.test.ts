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

const recipeMock = vi.hoisted(() => ({ buildLaunchRecipe: vi.fn() }))
const rexMock = vi.hoisted(() => ({ launchRexRecipe: vi.fn() }))

vi.mock('./launch-recipe.js', async (orig) => ({
  ...(await orig<typeof import('./launch-recipe.js')>()),
  buildLaunchRecipe: recipeMock.buildLaunchRecipe,
}))

vi.mock('./rex-recipe-launcher.js', async (orig) => ({
  ...(await orig<typeof import('./rex-recipe-launcher.js')>()),
  launchRexRecipe: rexMock.launchRexRecipe,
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
        retrieveStatus: ReturnType<typeof vi.fn>
      }
      delivery: {
        delegations: {
          create: ReturnType<typeof vi.fn>
        }
        delegation: {
          runtimeUpdate: ReturnType<typeof vi.fn>
        }
        briefs: {
          retrieve: ReturnType<typeof vi.fn>
        }
        fleet?: {
          retrieve: ReturnType<typeof vi.fn>
        }
        machines?: {
          executionBoard: ReturnType<typeof vi.fn>
        }
      }
    }
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.stubEnv('PROJECTS_DELEGATION_TOKEN', undefined)
    vi.stubEnv('PROJECTS_EXECUTION_ID', undefined)
    vi.stubEnv('PROJECTS_PARENT_EXECUTION_ID', undefined)
    vi.stubEnv('PROJECTS_PARENT_SESSION', undefined)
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
        agentSessions: { retrieveStatus: vi.fn() },
        delivery: {
          delegations: {
            create: vi.fn(),
          },
          delegation: { runtimeUpdate: vi.fn() },
          briefs: {
            retrieve: vi.fn(),
          },
        },
      },
    }
    fakeApi.projects.delivery.delegations.create.mockResolvedValue({
      data: { taskId: 'agex_child', executionId: 'agex_child' },
      error: null,
    })
    recipeMock.buildLaunchRecipe.mockResolvedValue({
      executionId: 'agex_child',
      label: 'agex_child',
      machine: 'hz-main',
      runtime: 'rex',
      cwd: tempHome,
      command: ['codex', 'exec'],
      envFile: join(tempHome, 'env.json'),
      after: [],
      route: { harness: 'codex', model: null, effort: null, account: null },
      warnings: [],
      checks: [],
      advice: { usage: [], machine: null, suggestion: null },
    })
    rexMock.launchRexRecipe.mockResolvedValue({
      blockRef: 'block:1',
      pid: 123,
      machineId: 'machine_1',
      bindingRecorded: true,
    })
    apiMock.resolveDelegationApi.mockResolvedValue(fakeApi as never)
  })

  afterEach(async () => {
    delete process.env.PROJECTS_EXECUTION_ID
    delete process.env.PROJECTS_PARENT_EXECUTION_ID
    vi.unstubAllEnvs()
    await rm(tempHome, { recursive: true, force: true })
  })

  const created = () =>
    fakeApi.projects.delivery.delegations.create.mock.calls.at(-1)?.[1] as
      Record<string, unknown> | undefined
  const run = async (...args: string[]) => {
    const out = collector()
    const code = await runCli(['delegate', ...args], env, out)
    return { code, out, printed: () => JSON.parse(out.lines.join('\n')) }
  }
  const expectNothingCreated = () => {
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
    expect(rexMock.launchRexRecipe).not.toHaveBeenCalled()
  }

  it('prints usage including --issue and --parent and returns 2 when neither task nor brief is passed', async () => {
    const out = collector()
    const code = await runCli(['delegate'], env, out)
    expect(code).toBe(2)
    expect(out.lines.join('\n')).toContain(
      'Usage: eight76 delegate [<harness>] --task <text>|--brief <id> [--issue <key>] [--parent <id>]'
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
    [['--task', 'x', '--issue'], '--issue needs an Issue key or ID.'],
    [
      ['--task', 'x', '--after'],
      '--after needs an Execution ID for each occurrence.',
    ],
    [
      ['--task', 'x', '--bogus-flag'],
      'Unknown option for delegate: --bogus-flag.',
    ],
  ] satisfies [string[], string][])(
    'rejects invalid delegate arguments %j',
    async (args, message) => {
      const { code, out, printed } = await run(...args)
      expect(code).toBe(2)
      expect(printed()).toEqual({ ok: false, error: message })
      expect(out.errors.join('\n')).toContain(message)
      expectNothingCreated()
    }
  )

  it('starts the worker in Rex, without a daemon, and prints one result', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    daemonMock.ensureDaemon.mockResolvedValue(null)
    const { code, printed } = await run('--task', 'Run CLI delegation test')
    expect(code).toBe(0)
    expect(printed()).toMatchObject({
      ok: true,
      state: 'running',
      executionId: 'agex_child',
      machineId: 'machine_1',
      pid: 123,
    })
    expect(daemonMock.ensureDaemon).not.toHaveBeenCalled()
    expect(fakeClient.call).not.toHaveBeenCalled()
  })

  it('refuses to delegate without a calling session', async () => {
    const { code, printed } = await run('--task', 'No parent')
    expect(code).toBe(1)
    expect(printed()).toMatchObject({
      ok: false,
      error:
        'No calling session was found, and the launch names no Issue or Brief whose orchestrator could be its parent. Pass --parent <id>, or run eight76 delegate where your session runs, with --machine <name of this machine>.',
    })
    expectNothingCreated()
  })

  it('delegates from the native harness session bound on this machine', async () => {
    vi.stubEnv('PROJECTS_PARENT_SESSION', 'codex:native-delegate')
    await writeState(tempHome, 'native-delegate', {
      harness: 'codex',
      organizationId: 'org_test',
      sessionId: 'agex_native_parent',
    })
    const { code } = await run('--task', 'Native session task')
    expect(code).toBe(0)
    expect(created()).toMatchObject({ parentExecutionId: 'agex_native_parent' })
  })

  it('never launches when the API refuses the requested parent', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_env_parent'
    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'agent-sessions/not-found',
        message: 'agex_gone is missing.',
      },
    })
    const { code, printed } = await run('--task', 'x', '--parent', 'agex_gone')
    expect(code).toBe(1)
    expect(created()).toMatchObject({ parentExecutionId: 'agex_gone' })
    expect(printed()).toMatchObject({
      ok: false,
      error: 'agex_gone is missing.',
    })
    expect(recipeMock.buildLaunchRecipe).not.toHaveBeenCalled()
    expect(rexMock.launchRexRecipe).not.toHaveBeenCalled()
  })

  it.each([
    {
      data: null,
      error: { code: 'agent-sessions/not-found', message: 'missing' },
    },
    { data: { id: 'agex_gone', state: 'ended' }, error: null },
    {
      data: null,
      error: { code: 'projects/forbidden', message: 'not allowed' },
    },
  ])(
    'previews nothing for a requested parent that cannot be used',
    async (response) => {
      process.env.PROJECTS_EXECUTION_ID = 'agex_env_parent'
      fakeApi.projects.agentSessions.retrieveStatus.mockResolvedValueOnce(
        response
      )
      const { code, out } = await run(
        '--task',
        'Use my explicit parent',
        '--parent',
        'agex_gone',
        '--dry-run',
        '--json'
      )
      expect(code).toBe(1)
      expect(out.lines.join('\n')).toContain('Nothing was launched')
      expectNothingCreated()
    }
  )

  it('uses PROJECTS_PARENT_EXECUTION_ID over PROJECTS_EXECUTION_ID and honors --parent first', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_exec_fallback'
    process.env.PROJECTS_PARENT_EXECUTION_ID = 'agex_parent_env'
    expect((await run('--task', 'Check env precedence')).code).toBe(0)
    expect(created()).toMatchObject({ parentExecutionId: 'agex_parent_env' })
    expect(
      (await run('--task', 'Check flag precedence', '--parent', 'agex_flag'))
        .code
    ).toBe(0)
    expect(created()).toMatchObject({ parentExecutionId: 'agex_flag' })
  })

  it('sends the Brief, Issue, dependencies and open-decision override to the API', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    const { code } = await run(
      '--brief',
      'impbrf_blocked',
      '--issue',
      'ISS-246',
      '--allow-open-decisions',
      '--after',
      'agex_first',
      '--after',
      'agex_second'
    )
    expect(code).toBe(0)
    expect(created()).toMatchObject({
      parentExecutionId: 'agex_parent_root',
      briefId: 'impbrf_blocked',
      issue: 'ISS-246',
      allowOpenDecisions: true,
      after: ['agex_first', 'agex_second'],
    })
  })

  it('refuses a signed-out install before creating an Execution', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    const binary = join(tempHome, 'claude')
    await writeFile(binary, '#!/bin/sh\necho \'{"loggedIn":false}\'\n', {
      mode: 0o755,
    })
    env = { ...env, pathDirs: [tempHome] }
    await writeInstalls(env, { profiles: { claude3: { harness: 'claude' } } })
    const { code, printed } = await run('--task', 'x', '--account', 'claude3')
    expect(code).toBe(1)
    expect(printed()).toMatchObject({
      error: expect.stringContaining('claude auth login'),
    })
    expectNothingCreated()
  })

  it('sends the requested account and effort as the target', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    const { code } = await run(
      'codex',
      '--task',
      'Effort task',
      '--account',
      'second',
      '--effort',
      'high'
    )
    expect(code).toBe(0)
    expect(created()).toMatchObject({
      target: { harness: 'codex', account: 'second', effort: 'high' },
    })
  })

  it('prepares the worktree with the given branch, base and plan folder', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    const { code } = await run(
      '--task',
      'Isolated task',
      '--worktree',
      'worker/phase-1',
      '--base',
      'origin/main',
      '--plan-folder',
      'plans/rollout'
    )
    expect(code).toBe(0)
    expect(recipeMock.buildLaunchRecipe).toHaveBeenCalledWith(
      expect.objectContaining({
        executionId: 'agex_child',
        worktree: true,
        worktreeSetup: {
          branch: 'worker/phase-1',
          base: 'origin/main',
          planFolder: 'plans/rollout',
        },
      })
    )
  })

  it('rejects worktree setup flags before creating a delegation when isolation is not selected', async () => {
    for (const setup of [
      ['--base', 'main'],
      ['--plan-folder', 'plans/rollout'],
    ]) {
      const out = collector()
      expect(
        await runCli(
          ['delegate', '--task', 'Isolated task', ...setup],
          env,
          out
        )
      ).toBe(2)
      expect(out.lines.join(' ')).toContain('require --worktree')
    }
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
  })

  it('refuses a missing launch profile before creating an Execution', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    const { code, printed } = await run('--task', 'Old flag', '--profile', 'x')
    expect(code).toBe(1)
    expect(printed()).toMatchObject({
      ok: false,
      kind: 'invalid-config',
      error: expect.stringContaining('No launch profiles file found'),
    })
    expectNothingCreated()
  })

  describe('with --machine', () => {
    const LOCAL = '11111111-1111-4111-8111-111111111111'
    const REMOTE = '22222222-2222-4222-8222-222222222222'
    const remoteCwd = '/srv/only-on-foxy/repo'
    let submit: ReturnType<typeof vi.fn>
    let retrieveCommand: ReturnType<typeof vi.fn>

    const command = (fields: Record<string, unknown> = {}) => ({
      data: {
        id: 'dcmd_1',
        kind: 'delegate_start',
        status: 'pending',
        createdAt: 100,
        expiresAt: 400,
        acknowledgedAt: null,
        result: null,
        ...fields,
      },
      error: null,
    })
    const answered = (delegation: Record<string, unknown>) =>
      command({
        status: delegation.ok ? 'succeeded' : 'failed',
        acknowledgedAt: 101,
        result: { delegation, error: null },
      })
    const machine = (id: string, label: string, fields = {}) => ({
      id,
      label,
      online: true,
      draining: false,
      agents: [],
      inventories: { checkouts: [] },
      snapshot: null,
      ...fields,
    })
    const useFleet = (...machines: unknown[]) => {
      fakeApi.projects.delivery.fleet = {
        retrieve: vi
          .fn()
          .mockResolvedValue({ data: { machines, accounts: [] }, error: null }),
      }
    }

    beforeEach(async () => {
      process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
      await mkdir(join(tempHome, '.876'), { recursive: true })
      await writeFile(join(tempHome, '.876', 'machine-id'), `${LOCAL}\n`)
      await writeFile(
        join(tempHome, '.876', 'machine.json'),
        JSON.stringify({ label: 'hz-main', role: 'agents', roots: [] })
      )
      useFleet(machine(LOCAL, 'hz-main'), machine(REMOTE, 'foxy-boxy'))
      fakeApi.projects.delivery.delegation.runtimeUpdate.mockResolvedValue({
        data: {},
        error: null,
      })
      submit = vi.fn().mockResolvedValue(command())
      retrieveCommand = vi.fn().mockResolvedValue(command())
      Object.assign(fakeApi.projects.delivery, {
        daemonCommands: {
          submitDelegateStart: submit,
          retrieve: retrieveCommand,
        },
      })
    })

    const remote = (...args: string[]) =>
      run(
        '--task',
        'x',
        '--machine',
        'foxy-boxy',
        '--cwd',
        remoteCwd,
        '--confirm-timeout',
        '20ms',
        ...args
      )

    // Regression: PROJ-1506, every launch on another machine was refused.
    it('sends the start to that machine once and prints its answer', async () => {
      submit.mockResolvedValue(
        answered({
          ok: true,
          state: 'running',
          executionId: 'agex_child',
          label: 'agex_child',
          machine: 'foxy-boxy',
          machineId: REMOTE,
          cwd: remoteCwd,
          route: { harness: 'codex', model: null, effort: null, account: null },
          blockRef: 'block:9',
          pid: 77,
          bindingPending: false,
          warnings: ['Live memory is low.'],
          checks: [],
          advice: {},
        })
      )
      const { code, printed } = await remote('--worktree', 'worker/one')
      expect(code).toBe(0)
      expect(printed()).toEqual({
        ok: true,
        state: 'running',
        executionId: 'agex_child',
        label: 'agex_child',
        machine: 'foxy-boxy',
        machineId: REMOTE,
        cwd: remoteCwd,
        route: { harness: 'codex', model: null, effort: null, account: null },
        blockRef: 'block:9',
        pid: 77,
        bindingPending: false,
        warnings: ['Live memory is low.'],
      })
      expect(created()).toMatchObject({
        parentExecutionId: 'agex_parent_root',
        machineId: REMOTE,
      })
      expect(submit).toHaveBeenCalledExactlyOnceWith(
        'org_test',
        expect.objectContaining({
          machine: REMOTE,
          executionId: 'agex_child',
          cwd: remoteCwd,
          worktree: true,
          worktreeSetup: { branch: 'worker/one' },
          requestedByExecutionId: 'agex_parent_root',
        }),
        expect.anything()
      )
      expect(recipeMock.buildLaunchRecipe).not.toHaveBeenCalled()
      expect(rexMock.launchRexRecipe).not.toHaveBeenCalled()
    })

    it.each(['hz-main', LOCAL])(
      'launches here when it names this machine as %s',
      async (name) => {
        const { code } = await run('--task', 'x', '--machine', name)
        expect(code).toBe(0)
        expect(rexMock.launchRexRecipe).toHaveBeenCalledOnce()
        expect(submit).not.toHaveBeenCalled()
      }
    )

    it('ends the execution when the machine refuses the launch', async () => {
      const error = `Working directory ${remoteCwd} does not exist on foxy-boxy.`
      submit.mockResolvedValue(
        answered({
          ok: false,
          executionId: 'agex_child',
          kind: 'workspace-missing',
          error,
        })
      )
      const { code, printed } = await remote()
      expect(code).toBe(1)
      expect(printed()).toEqual({ ok: false, kind: 'workspace-missing', error })
      expect(
        fakeApi.projects.delivery.delegation.runtimeUpdate
      ).toHaveBeenCalledWith(
        'org_test',
        'agex_child',
        expect.objectContaining({
          runtimeStatus: 'startup_failed',
          endDetail: error,
        })
      )
    })

    it('reports a queued launch with the reason the machine gives', async () => {
      submit.mockResolvedValue(
        answered({
          ok: true,
          state: 'queued',
          executionId: 'agex_child',
          queuedReason: 'waiting for agex_first',
          after: ['agex_first'],
          warnings: [],
        })
      )
      const { code, printed } = await remote('--after', 'agex_first')
      expect(code).toBe(0)
      expect(printed()).toMatchObject({
        ok: true,
        state: 'queued',
        machine: 'foxy-boxy',
        queuedReason: 'waiting for agex_first',
      })
    })

    it.each([
      ['has not taken it', {}, 'to take the launch'],
      [
        'is still starting it',
        { status: 'acknowledged', acknowledgedAt: 101 },
        'has taken the launch',
      ],
    ])(
      'answers waiting and leaves the execution open when the machine %s in time',
      async (_case, fields, reason) => {
        retrieveCommand.mockResolvedValue(command(fields))
        const { code, printed } = await remote()
        expect(code).toBe(0)
        expect(printed()).toMatchObject({
          ok: true,
          state: 'waiting',
          executionId: 'agex_child',
          commandId: 'dcmd_1',
          machine: 'foxy-boxy',
          queuedReason: expect.stringContaining(reason),
        })
        expect(submit).toHaveBeenCalledOnce()
        expect(
          fakeApi.projects.delivery.delegation.runtimeUpdate
        ).not.toHaveBeenCalled()
      }
    )

    it('ends the execution when the machine never took the launch', async () => {
      submit.mockResolvedValue(command({ status: 'expired' }))
      const { code, printed } = await remote()
      expect(code).toBe(1)
      expect(printed().error).toContain('did not accept launch command dcmd_1')
      expect(
        fakeApi.projects.delivery.delegation.runtimeUpdate
      ).toHaveBeenCalledOnce()
    })

    it.each([
      [
        'an unknown machine',
        ['--machine', 'nowhere'],
        'Enrolled machines: hz-main',
      ],
      [
        'a machine that is offline',
        ['--machine', 'sleepy', '--cwd', remoteCwd],
        'is offline',
      ],
      [
        'a relative folder on another machine',
        ['--machine', 'foxy-boxy', '--cwd', 'repo'],
        'is relative',
      ],
      [
        'a folder that only another machine has',
        ['--cwd', remoteCwd],
        '--machine foxy-boxy',
      ],
      [
        'a folder that no machine has',
        ['--cwd', '/srv/nowhere'],
        'Working directory /srv/nowhere does not exist on hz-main.',
      ],
      [
        'the T3 runtime on another machine',
        ['--machine', 'foxy-boxy', '--cwd', remoteCwd, '--runtime', 't3'],
        'T3 recipes run in T3',
      ],
      [
        'standard access',
        ['--machine', 'foxy-boxy', '--cwd', remoteCwd, '--access', 'standard'],
        'require full worker access',
      ],
    ])(
      'refuses %s before anything is created, also in the preview',
      async (_case, args, message) => {
        useFleet(
          machine(LOCAL, 'hz-main'),
          machine(REMOTE, 'foxy-boxy', {
            inventories: { checkouts: [{ path: '/srv/only-on-foxy' }] },
          }),
          machine('m3', 'sleepy', { online: false })
        )
        for (const mode of [[], ['--dry-run', '--json']]) {
          const { code, printed } = await run('--task', 'x', ...args, ...mode)
          expect(code).toBe(1)
          expect(printed().error).toContain(message)
        }
        expect(submit).not.toHaveBeenCalled()
        expectNothingCreated()
      }
    )

    it('previews the machine the launch goes to', async () => {
      const { code, printed } = await remote('--dry-run', '--json')
      expect(code).toBe(0)
      expect(printed()).toMatchObject({
        dryRun: true,
        machine: { id: REMOTE, label: 'foxy-boxy', local: false },
      })
      expectNothingCreated()
    })

    it('refuses the preview when a launch would find no parent', async () => {
      delete process.env.PROJECTS_EXECUTION_ID
      // A conversation that names itself would get a session of its own.
      for (const name of [
        'CLAUDE_SESSION_ID',
        'CLAUDE_CODE_SESSION_ID',
        'CODEX_THREAD_ID',
        'CODEX_SESSION_ID',
        'OPENCODE_SESSION_ID',
        'GEMINI_SESSION_ID',
      ])
        vi.stubEnv(name, undefined)
      for (const mode of [[], ['--dry-run', '--json']]) {
        const { code, printed } = await remote(...mode)
        expect(code).toBe(1)
        expect(printed().error).toContain('No calling session was found')
      }
    })

    it('prints no recipe for another machine and names the launch command', async () => {
      const out = collector()
      const code = await runCli(
        ['recipe', '--task', 'x', '--machine', 'foxy-boxy', '--cwd', remoteCwd],
        env,
        out
      )
      expect(code).toBe(1)
      expect(out.lines.join('')).toContain(
        'eight76 delegate --machine foxy-boxy'
      )
      expectNothingCreated()
    })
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
    const warning =
      '3 workers running, hz-main allows 3; new launches wait for a slot.'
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
})

describe('eight76 delegate never fails silently', () => {
  let env: HostEnvironment
  beforeEach(async () => {
    env = {
      homeDir: await mkdtemp(join(tmpdir(), '876-delegate-fails-')),
    } as HostEnvironment
    vi.stubEnv('PROJECTS_DELEGATION_TOKEN', undefined)
  })
  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(env.homeDir, { recursive: true, force: true })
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
      expect(JSON.parse(out.lines.join('\n'))).toEqual({
        ok: false,
        kind: 'recipe-failed',
        error: 'boom',
      })
      expect(out.errors.join('\n')).toContain('boom')
    }
  })
  it('turns a closed-Run API error into stderr output in --json mode', async () => {
    apiMock.resolveDelegationApi.mockResolvedValue({
      organizationId: 'org',
      projects: {
        agentSessions: { retrieveStatus: vi.fn() },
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
