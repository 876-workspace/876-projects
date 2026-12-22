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

const recipeMock = vi.hoisted(() => ({
  buildLaunchRecipe: vi.fn(),
  resolveRecipeModel: vi.fn(),
  launchRexRecipe: vi.fn(),
}))

vi.mock('./launch-recipe.js', async (orig) => ({
  ...(await orig<typeof import('./launch-recipe.js')>()),
  buildLaunchRecipe: recipeMock.buildLaunchRecipe,
  resolveRecipeModel: recipeMock.resolveRecipeModel,
}))

vi.mock('./rex-recipe-launcher.js', async (orig) => ({
  ...(await orig<typeof import('./rex-recipe-launcher.js')>()),
  launchRexRecipe: recipeMock.launchRexRecipe,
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
        delegation: { verify: ReturnType<typeof vi.fn> }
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
    vi.resetAllMocks()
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
          delegation: { verify: vi.fn() },
          delegations: {
            create: vi.fn(),
          },
          briefs: {
            retrieve: vi.fn(),
          },
        },
      },
    }
    apiMock.resolveDelegationApi.mockResolvedValue(fakeApi)
    fakeApi.projects.delivery.delegations.create.mockResolvedValue({
      data: { executionId: 'agex_child' },
      error: null,
    })
    recipeMock.buildLaunchRecipe.mockResolvedValue({
      executionId: 'agex_child',
      label: 'Worker',
      runtime: 'rex',
      cwd: tempHome,
      command: ['codex', 'exec'],
      envFile: join(tempHome, 'worker.json'),
      after: [],
      warnings: [],
      checks: [],
    })
    recipeMock.launchRexRecipe.mockResolvedValue({
      blockRef: 'block:worker',
      pid: 123,
      machineId: 'machine_fixture',
      bindingRecorded: true,
    })
    recipeMock.resolveRecipeModel.mockResolvedValue({
      id: 'gpt-6.2-sol',
      harness: 'codex',
    })
  })

  afterEach(async () => {
    delete process.env.PROJECTS_EXECUTION_ID
    delete process.env.PROJECTS_PARENT_EXECUTION_ID
    vi.unstubAllEnvs()
    await rm(tempHome, { recursive: true, force: true })
  })

  it('prints usage and returns 2 when neither task nor brief is passed', async () => {
    const out = collector()
    expect(await runCli(['delegate'], env, out)).toBe(2)
    expect(JSON.parse(out.lines[0]!).error).toContain(
      'Usage: eight76 delegate [<harness>] --task <text>|--brief <id> [--issue <key>] [--parent <id>]'
    )
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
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
    [
      ['--task', 'Work', '--after'],
      '--after needs an Execution ID for each occurrence.',
    ],
    [['--task', 'Work', '--issue'], '--issue needs an Issue key or ID.'],
    [
      ['--task', 'Work', '--base', 'main'],
      '--base and --plan-folder require --worktree.',
    ],
    [
      ['--task', 'Work', '--plan-folder', 'plans/rollout'],
      '--base and --plan-folder require --worktree.',
    ],
  ] satisfies [string[], string][])(
    'rejects invalid arguments %j',
    async (args, message) => {
      const out = collector()
      expect(await runCli(['delegate', ...args], env, out)).toBe(2)
      expect(JSON.parse(out.lines[0]!)).toEqual({ ok: false, error: message })
      expect(
        fakeApi.projects.delivery.delegations.create
      ).not.toHaveBeenCalled()
      expect(recipeMock.buildLaunchRecipe).not.toHaveBeenCalled()
    }
  )

  it.each([
    [undefined, 'agex_execution'],
    ['agex_environment_parent', 'agex_environment_parent'],
    ['agex_environment_parent', 'agex_explicit'],
  ])('selects the parent for a recipe (%s, %s)', async (parent, expected) => {
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'agex_execution')
    vi.stubEnv('PROJECTS_PARENT_EXECUTION_ID', parent)
    const out = collector()
    const flags = expected === 'agex_explicit' ? ['--parent', expected] : []
    expect(
      await runCli(
        ['delegate', '--task', 'Work', '--cwd', tempHome, ...flags],
        env,
        out
      )
    ).toBe(0)
    expect(fakeApi.projects.delivery.delegations.create).toHaveBeenCalledWith(
      'org_test',
      expect.objectContaining({ parentExecutionId: expected, task: 'Work' })
    )
    expect(recipeMock.buildLaunchRecipe).toHaveBeenCalledWith(
      expect.objectContaining({
        executionId: 'agex_child',
        runtime: 'rex',
        cwd: tempHome,
      })
    )
    expect(recipeMock.launchRexRecipe).toHaveBeenCalledWith(
      expect.objectContaining({
        executionId: 'agex_child',
        command: ['codex', 'exec'],
        envFile: join(tempHome, 'worker.json'),
      })
    )
    expect(JSON.parse(out.lines[0]!)).toMatchObject({
      state: 'running',
      blockRef: 'block:worker',
      pid: 123,
      bindingPending: false,
    })
    expect(daemonMock.ensureDaemon).not.toHaveBeenCalled()
  })

  it.each(
    [['codex'], ['--harness', 'codex'], ['codex-cli']].map((flags) => ({
      flags,
    }))
  )('forwards route options $flags', async ({ flags }) => {
    const out = collector()
    expect(
      await runCli(
        [
          'delegate',
          ...flags,
          '--task',
          'Work',
          '--parent',
          'agex_parent',
          '--model',
          'gpt-6.2-sol',
          '--account',
          'second',
          '--effort',
          'high',
        ],
        env,
        out
      )
    ).toBe(0)
    expect(recipeMock.resolveRecipeModel).toHaveBeenCalledWith(
      fakeApi,
      tempHome,
      'codex',
      'gpt-6.2-sol'
    )
    expect(fakeApi.projects.delivery.delegations.create).toHaveBeenCalledWith(
      'org_test',
      expect.objectContaining({
        target: {
          harness: 'codex',
          model: 'gpt-6.2-sol',
          account: 'second',
          effort: 'high',
        },
      })
    )
  })

  it('forwards brief, issue, dependencies, scope and worktree setup to the recipe path', async () => {
    const out = collector()
    expect(
      await runCli(
        [
          'delegate',
          '--brief',
          'brief_cli',
          '--issue',
          'PROJ-246',
          '--parent',
          'agex_parent',
          '--allow-open-decisions',
          '--join',
          '--after',
          'agex_first',
          '--after',
          'agex_second',
          '--scope',
          'src/**',
          '--forbid',
          'src/private/**',
          '--cwd',
          tempHome,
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
    expect(fakeApi.projects.delivery.delegations.create).toHaveBeenCalledWith(
      'org_test',
      expect.objectContaining({
        parentExecutionId: 'agex_parent',
        briefId: 'brief_cli',
        issue: 'PROJ-246',
        after: ['agex_first', 'agex_second'],
        scopePaths: ['src/**'],
        forbiddenPaths: ['src/private/**'],
        allowOpenDecisions: true,
        join: true,
      })
    )
    expect(recipeMock.buildLaunchRecipe).toHaveBeenCalledWith(
      expect.objectContaining({
        cwd: tempHome,
        worktree: true,
        worktreeSetup: {
          branch: 'worker/phase-1',
          base: 'origin/main',
          planFolder: 'plans/rollout',
        },
      })
    )
  })

  it('reports an API refusal and never builds or launches a recipe', async () => {
    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/run-immutable',
        message: 'Run 3 is closed. Pass --issue.',
      },
    })
    const out = collector()
    expect(
      await runCli(
        ['delegate', '--task', 'Work', '--parent', 'agex_parent'],
        env,
        out
      )
    ).toBe(1)
    expect(JSON.parse(out.lines[0]!)).toEqual({
      ok: false,
      kind: 'recipe-failed',
      error: 'Run 3 is closed. Pass --issue.',
    })
    expect(out.errors).toEqual(['Run 3 is closed. Pass --issue.'])
    expect(recipeMock.buildLaunchRecipe).not.toHaveBeenCalled()
    expect(recipeMock.launchRexRecipe).not.toHaveBeenCalled()
  })

  it('refuses a missing launch profile before creating an execution', async () => {
    const out = collector()
    expect(
      await runCli(
        [
          'delegate',
          '--task',
          'Work',
          '--parent',
          'agex_parent',
          '--profile',
          'missing',
        ],
        env,
        out
      )
    ).toBe(1)
    expect(JSON.parse(out.lines[0]!)).toMatchObject({
      ok: false,
      kind: 'invalid-config',
      error: expect.stringContaining('No launch profiles file found'),
    })
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
    expect(recipeMock.buildLaunchRecipe).not.toHaveBeenCalled()
  })

  it('refuses standard access before creating a recipe execution', async () => {
    const out = collector()
    expect(
      await runCli(
        [
          'delegate',
          '--task',
          'Work',
          '--parent',
          'agex_parent',
          '--access',
          'standard',
        ],
        env,
        out
      )
    ).toBe(1)
    expect(JSON.parse(out.lines[0]!)).toEqual({
      ok: false,
      kind: 'invalid-config',
      reason: 'invalid-config',
      error: 'Launch recipes require full worker access.',
    })
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
  })

  it('uses the verified launcher execution and restricts recipe capabilities', async () => {
    vi.stubEnv('PROJECTS_DELEGATION_TOKEN', 'fixture-token')
    fakeApi.projects.delivery.delegation.verify.mockResolvedValue({
      data: {
        executionId: 'agex_verified',
        scopeRole: 'worker',
        capabilities: ['execution.delegate', 'projects.read'],
      },
      error: null,
    })
    const out = collector()
    expect(
      await runCli(
        [
          'delegate',
          '--task',
          'Work',
          '--parent',
          'agex_other',
          '--max-runtime',
          '60000',
        ],
        env,
        out
      )
    ).toBe(0)
    expect(fakeApi.projects.delivery.delegation.verify).toHaveBeenCalledWith(
      'org_test',
      'fixture-token',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(fakeApi.projects.delivery.delegations.create).toHaveBeenCalledWith(
      'org_test',
      expect.objectContaining({ parentExecutionId: 'agex_verified' })
    )
    expect(recipeMock.buildLaunchRecipe).toHaveBeenCalledWith(
      expect.objectContaining({
        maxRuntimeMs: 60000,
        capabilities: ['projects.read', 'execution.delegate'],
      })
    )
  })

  it('refuses a grant outside the verified launcher capabilities', async () => {
    vi.stubEnv('PROJECTS_DELEGATION_TOKEN', 'fixture-token')
    fakeApi.projects.delivery.delegation.verify.mockResolvedValue({
      data: {
        executionId: 'agex_parent',
        scopeRole: 'worker',
        capabilities: ['execution.delegate'],
      },
      error: null,
    })
    const out = collector()
    expect(
      await runCli(
        [
          'delegate',
          '--task',
          'Work',
          '--parent',
          'agex_parent',
          '--grant',
          'issue.create',
        ],
        env,
        out
      )
    ).toBe(1)
    expect(JSON.parse(out.lines[0]!)).toEqual({
      ok: false,
      kind: 'unauthorized',
      reason: 'unauthorized',
      error: 'The launcher credential does not authorize this delegation.',
    })
    expect(fakeApi.projects.delivery.delegations.create).not.toHaveBeenCalled()
  })

  it('reports a thrown credential lookup error and exits nonzero', async () => {
    apiMock.resolveDelegationApi.mockRejectedValueOnce(new Error('boom'))
    const out = collector()
    expect(
      await runCli(
        ['delegate', '--task', 'Work', '--parent', 'agex_parent'],
        env,
        out
      )
    ).toBe(1)
    expect(JSON.parse(out.lines[0]!)).toEqual({
      ok: false,
      kind: 'recipe-failed',
      error: 'boom',
    })
    expect(out.errors).toEqual(['boom'])
    expect(recipeMock.buildLaunchRecipe).not.toHaveBeenCalled()
  })

  it.each([
    { name: 'active', organizationId: 'org_test', state: 'active' },
    { name: 'legacy', organizationId: undefined, state: 'active' },
    { name: 'ended', organizationId: 'org_test', state: 'ended' },
    { name: 'foreign', organizationId: 'org_other', state: 'active' },
  ])(
    'only delegates from a current native harness binding in the caller organization ($name)',
    async ({ name, organizationId, state }) => {
      vi.stubEnv('CODEX_THREAD_ID', 'native-delegate')
      const parentExecutionId = 'agex_native_parent'
      const retrieve = fakeApi.projects.agentSessions.retrieve
      const create = fakeApi.projects.delivery.delegations.create
      await writeState(tempHome, 'native-delegate', {
        harness: 'codex',
        organizationId,
        sessionId: parentExecutionId,
      })
      retrieve.mockResolvedValue({
        data: { id: parentExecutionId, state },
        error: null,
      })

      const out = collector()
      const code = await runCli(
        ['delegate', '--task', 'Native session task'],
        env,
        out
      )

      if (name === 'foreign') expect(retrieve).not.toHaveBeenCalled()
      else
        expect(retrieve).toHaveBeenCalledWith(
          'org_test',
          parentExecutionId,
          expect.objectContaining({ signal: expect.any(AbortSignal) })
        )
      if (name === 'active' || name === 'legacy') {
        expect(code).toBe(0)
        expect(create).toHaveBeenCalledWith(
          'org_test',
          expect.objectContaining({ parentExecutionId })
        )
      } else {
        expect(code).toBe(1)
        expect(JSON.parse(out.lines[0]!)).toMatchObject({
          ok: false,
          reason: 'invalid-credentials',
          error: 'Start a Projects session before requesting a recipe.',
        })
        expect(create).not.toHaveBeenCalled()
      }
    }
  )

  it.each(['--machine', '--on'])(
    'refuses a recipe for another machine (%s) before creating an execution',
    async (flag) => {
      const out = collector()
      expect(
        await runCli(
          [
            'delegate',
            '--task',
            'Work',
            '--parent',
            'agex_parent',
            flag,
            'another-machine',
          ],
          env,
          out
        )
      ).toBe(1)
      expect(JSON.parse(out.lines[0]!)).toMatchObject({
        ok: false,
        reason: 'invalid-config',
        error: 'Request the recipe on the target machine.',
      })
      expect(
        fakeApi.projects.delivery.delegations.create
      ).not.toHaveBeenCalled()
    }
  )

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
})
