import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runCli, type CliOutput } from '../cli.js'
import type { HostEnvironment } from '../env.js'

const apiMock = vi.hoisted(() => ({
  resolveDelegationApi: vi.fn(),
}))

const recipeMock = vi.hoisted(() => ({
  buildLaunchRecipe: vi.fn(),
}))

const rexLauncherMock = vi.hoisted(() => ({
  launchRexRecipe: vi.fn(),
}))

const commandsMock = vi.hoisted(() => ({
  commandWait: vi.fn(),
}))

vi.mock('./delegations.js', async (orig) => ({
  ...(await orig<typeof import('./delegations.js')>()),
  resolveDelegationApi: apiMock.resolveDelegationApi,
}))

vi.mock('./launch-recipe.js', async (orig) => ({
  ...(await orig<typeof import('./launch-recipe.js')>()),
  buildLaunchRecipe: recipeMock.buildLaunchRecipe,
}))

vi.mock('./rex-recipe-launcher.js', async (orig) => {
  const actual = await orig<typeof import('./rex-recipe-launcher.js')>()
  return {
    ...actual,
    launchRexRecipe: rexLauncherMock.launchRexRecipe,
  }
})

vi.mock('./commands.js', async (orig) => {
  const actual = await orig<typeof import('./commands.js')>()
  return {
    ...actual,
    commandWait: commandsMock.commandWait,
  }
})

import { RexLaunchError } from '../runtimes/rex-runner.js'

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

const recipeFixture = (home: string) => ({
  executionId: 'agex_child_rex',
  label: 'agex_child_rex',
  machine: 'fixture',
  runtime: 'rex' as const,
  cwd: home,
  command: ['codex', 'exec'],
  envFile: join(home, 'secret.json'),
  after: ['agex_dependency'],
  route: {
    harness: 'codex',
    model: 'gpt-5',
    effort: null,
    account: 'codex',
  },
  warnings: [],
  checks: [],
  advice: {
    usage: [],
    machine: {
      availableMemoryMb: 4000,
      readAt: '2026-12-20T00:00:00Z',
      runningWorkers: 0,
    },
    suggestion: null,
  },
})

describe('eight76 delegate launch recipe', () => {
  let home: string
  let env: HostEnvironment
  let create: ReturnType<typeof vi.fn>
  let retrieve: ReturnType<typeof vi.fn>
  let runtimeUpdate: ReturnType<typeof vi.fn>

  beforeEach(async () => {
    vi.clearAllMocks()
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'agex_parent_root')
    vi.stubEnv('PROJECTS_PARENT_EXECUTION_ID', undefined)
    vi.stubEnv('PROJECTS_DELEGATION_TOKEN', undefined)
    home = await mkdtemp(join(tmpdir(), '876-delegate-recipe-'))
    env = {
      homeDir: home,
      pathDirs: ['/usr/bin'],
      platform: 'linux',
      pathSeparator: ':',
    }
    create = vi.fn().mockResolvedValue({
      data: {
        taskId: 'agex_child_rex',
        executionId: 'agex_child_rex',
        briefId: 'brief_rex',
        runId: 'run_rex',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })
    runtimeUpdate = vi.fn(async () => ({
      data: { updated: true },
      error: null,
    }))
    // A worker that already filed its report passes the start check at once.
    retrieve = vi.fn(async () => ({
      data: { state: 'ended', report: { synthetic: false } },
      error: null,
    }))
    apiMock.resolveDelegationApi.mockResolvedValue({
      organizationId: 'org_test',
      projects: {
        agentSessions: { retrieve },
        delivery: {
          delegations: { create },
          delegation: { runtimeUpdate },
          briefs: { retrieve: vi.fn() },
        },
      },
    })
    recipeMock.buildLaunchRecipe.mockResolvedValue(recipeFixture(home))
    rexLauncherMock.launchRexRecipe.mockResolvedValue({
      blockRef: 'block:rex_cli',
      pid: 123,
      machineId: 'machine_cli',
      bindingRecorded: true,
    })
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  })

  it('shows the last reported state when Rex has not confirmed startup', async () => {
    retrieve.mockResolvedValue({ data: { state: 'queued' }, error: null })
    const out = collector()
    await runCli(
      ['delegate', '--task', 'x', '--confirm-timeout', '1ms', '--cwd', home],
      env,
      out
    )
    expect(JSON.parse(out.lines[0]!)).toMatchObject({
      state: 'waiting',
      executionId: 'agex_child_rex',
      queuedReason: expect.stringContaining('queued'),
    })
  })

  it('answers refused when the Rex worker ended at once without a report', async () => {
    retrieve.mockResolvedValue({
      data: {
        state: 'ended',
        endReason: { reason: 'startup-failed', detail: 'Not signed in.' },
      },
      error: null,
    })
    const out = collector()
    const code = await runCli(
      ['delegate', '--task', 'x', '--runtime', 'rex', '--cwd', home],
      env,
      out
    )

    expect(code).toBe(1)
    expect(JSON.parse(out.lines[0]!)).toEqual({
      ok: false,
      executionId: 'agex_child_rex',
      state: 'refused',
      error: 'startup-failed: Not signed in.',
    })
  })

  it.each([
    [
      'the recipe cannot be prepared',
      () =>
        recipeMock.buildLaunchRecipe.mockRejectedValue(
          new Error('The workspace is not installed.')
        ),
      'The workspace is not installed.',
    ],
    [
      'Rex cannot start it',
      () =>
        rexLauncherMock.launchRexRecipe.mockRejectedValue(
          new Error('Rex server is not running.')
        ),
      'Rex server is not running.',
    ],
    [
      'the recipe is for T3',
      () =>
        recipeMock.buildLaunchRecipe.mockResolvedValue({
          ...recipeFixture(home),
          runtime: 't3',
        }),
      'T3 recipes run in T3',
    ],
  ])('ends the execution when %s', async (_step, arrange, detail) => {
    arrange()
    const code = await runCli(
      ['delegate', '--task', 'x', '--cwd', home],
      env,
      collector()
    )

    expect(code).toBe(1)
    expect(runtimeUpdate).toHaveBeenCalledWith(
      'org_test',
      'agex_child_rex',
      expect.objectContaining({
        runtimeStatus: 'startup_failed',
        endReason: 'startup-failed',
        endDetail: expect.stringContaining(detail),
      })
    )
  })

  it('passes the recipe fields to the shared Rex launcher', async () => {
    const out = collector()
    const code = await runCli(
      [
        'delegate',
        '--task',
        'Start in Rex',
        '--runtime',
        'rex',
        '--after',
        'agex_dependency',
        '--cwd',
        home,
      ],
      env,
      out
    )

    expect(code).toBe(0)
    expect(recipeMock.buildLaunchRecipe).toHaveBeenCalledWith(
      expect.objectContaining({ runtime: 'rex' })
    )
    expect(rexLauncherMock.launchRexRecipe).toHaveBeenCalledWith(
      expect.objectContaining({
        projects: expect.objectContaining({
          delivery: expect.objectContaining({
            delegations: expect.objectContaining({ create }),
          }),
        }),
        organizationId: 'org_test',
        homeDir: home,
        executionId: 'agex_child_rex',
        label: 'agex_child_rex',
        cwd: home,
        command: ['codex', 'exec'],
        envFile: recipeFixture(home).envFile,
        after: ['agex_dependency'],
      })
    )
    expect(out.lines).toHaveLength(1)
    const result = JSON.parse(out.lines[0]!)
    expect(result).toEqual({
      ok: true,
      state: 'running',
      executionId: 'agex_child_rex',
      label: 'agex_child_rex',
      machine: 'fixture',
      machineId: 'machine_cli',
      route: recipeFixture(home).route,
      cwd: home,
      after: ['agex_dependency'],
      blockRef: 'block:rex_cli',
      pid: 123,
      bindingPending: false,
      warnings: [],
    })
    expect(out.lines[0]).not.toContain('secret.json')
  })

  it('prints usage readings only with --usage and turns a failed quota check into one warning', async () => {
    const usage = [
      {
        account: 'codex',
        window: 'five_hour',
        usedPercent: 100,
        state: 'exhausted' as const,
        readAt: '2026-12-20T00:00:00Z',
        stale: false,
      },
    ]
    const withQuota = {
      ...recipeFixture(home),
      checks: [{ name: 'quota', ok: false, message: 'codex is exhausted.' }],
      advice: { ...recipeFixture(home).advice, usage },
    }
    recipeMock.buildLaunchRecipe.mockResolvedValueOnce(withQuota)
    const quiet = collector()
    expect(
      await runCli(
        [
          'delegate',
          '--task',
          'x',
          '--runtime',
          'rex',
          '--cwd',
          home,
          '--json',
        ],
        env,
        quiet
      )
    ).toBe(0)
    const compact = JSON.parse(quiet.lines[0]!)
    expect(compact.warnings).toEqual(['codex is exhausted.'])
    expect(compact).not.toHaveProperty('advice')
    expect(compact).not.toHaveProperty('checks')

    recipeMock.buildLaunchRecipe.mockResolvedValueOnce(withQuota)
    const detailed = collector()
    expect(
      await runCli(
        [
          'delegate',
          '--task',
          'x',
          '--runtime',
          'rex',
          '--cwd',
          home,
          '--usage',
        ],
        env,
        detailed
      )
    ).toBe(0)
    expect(JSON.parse(detailed.lines[0]!)).toMatchObject({
      checks: withQuota.checks,
      advice: { usage },
    })
  })

  it('prints exactly one JSON document even when more than one result is logged', async () => {
    const { withOneJsonDocument } = await import('../cli.js')
    const out = collector()
    const code = await withOneJsonDocument(out, async (inner) => {
      inner.log(JSON.stringify({ ok: true, state: 'running' }))
      inner.log('Rex printed a note')
      inner.log(JSON.stringify({ ok: false, error: 'Rex refused the block.' }))
      return 1
    })
    expect(code).toBe(1)
    expect(out.lines).toEqual([
      JSON.stringify({ ok: false, error: 'Rex refused the block.' }),
    ])
    expect(out.errors).toEqual(['Rex printed a note'])
  })

  it('reports a pending binding in the single result document', async () => {
    rexLauncherMock.launchRexRecipe.mockResolvedValueOnce({
      blockRef: 'block:rex_cli',
      pid: 123,
      machineId: 'machine_cli',
      bindingRecorded: false,
      bindingError: 'Projects is down',
    })
    const out = collector()
    const code = await runCli(
      ['delegate', '--task', 'Start in Rex', '--runtime', 'rex', '--cwd', home],
      env,
      out
    )
    expect(code).toBe(0)
    expect(out.lines).toHaveLength(1)
    expect(JSON.parse(out.lines[0]!)).toMatchObject({
      state: 'running',
      bindingPending: true,
    })
  })

  it('records preflight failure after creating the execution', async () => {
    recipeMock.buildLaunchRecipe.mockRejectedValueOnce(
      new Error('Route refused')
    )
    const out = collector()
    expect(
      await runCli(
        ['delegate', '--task', 'Start in Rex', '--cwd', home],
        env,
        out
      )
    ).toBe(1)
    expect(runtimeUpdate).toHaveBeenCalledWith('org_test', 'agex_child_rex', {
      runtimeStatus: 'startup_failed',
      endReason: 'startup-failed',
      endDetail: 'Recipe preflight failed: Route refused',
      endClass: 'crash',
    })
    expect(rexLauncherMock.launchRexRecipe).not.toHaveBeenCalled()
  })

  it('prints the recipe as prepared without launching', async () => {
    const out = collector()
    const code = await runCli(
      ['recipe', '--task', 'Prepare only', '--runtime', 'rex', '--cwd', home],
      env,
      out
    )
    expect(code).toBe(0)
    expect(rexLauncherMock.launchRexRecipe).not.toHaveBeenCalled()
    expect(out.lines).toHaveLength(1)
    expect(JSON.parse(out.lines[0]!)).toMatchObject({
      ...recipeFixture(home),
      state: 'prepared',
    })
  })

  it('rejects --runtime none as an unknown delegate option', async () => {
    const out = collector()
    const code = await runCli(
      [
        'delegate',
        '--task',
        'Run directly',
        '--runtime',
        'none',
        '--cwd',
        home,
      ],
      env,
      out
    )
    expect(code).toBe(2)
    expect(out.lines).toHaveLength(1)
    expect(JSON.parse(out.lines[0]!)).toEqual({
      ok: false,
      error: 'Unknown option for delegate: --runtime none.',
    })
    expect(recipeMock.buildLaunchRecipe).not.toHaveBeenCalled()
  })

  it('refuses to launch a T3 recipe from the CLI, leaving its env file untouched', async () => {
    const envFile = join(home, 'refused-env.json')
    await writeFile(envFile, '{}')
    recipeMock.buildLaunchRecipe.mockResolvedValue({
      ...recipeFixture(home),
      runtime: 't3' as const,
      after: [],
      envFile,
    })
    const out = collector()
    const code = await runCli(
      ['delegate', '--task', 'Cannot launch', '--runtime', 't3', '--cwd', home],
      env,
      out
    )
    expect(code).toBe(1)
    expect(out.lines).toHaveLength(1)
    expect(JSON.parse(out.lines[0]!)).toEqual({
      ok: false,
      kind: 'runtime-not-launchable',
      error: 'T3 recipes run in T3: open the recipe there.',
    })
    expect(rexLauncherMock.launchRexRecipe).not.toHaveBeenCalled()
    await expect(readFile(envFile, 'utf8')).rejects.toMatchObject({
      code: 'ENOENT',
    })
  })

  it('prints one error document with install and doctor guidance when Rex is unavailable', async () => {
    rexLauncherMock.launchRexRecipe.mockRejectedValueOnce(
      new RexLaunchError(
        'rex-unavailable',
        'Rex is unavailable: Rex server is not running.'
      )
    )
    const out = collector()
    const code = await runCli(
      ['delegate', '--task', 'Start in Rex', '--runtime', 'rex', '--cwd', home],
      env,
      out
    )

    expect(code).toBe(1)
    expect(out.lines).toHaveLength(1)
    expect(JSON.parse(out.lines[0]!)).toEqual({
      ok: false,
      kind: 'rex-unavailable',
      error:
        'Rex is unavailable: Rex server is not running. Install or start Rex, then run `rex server run`. Run `eight76 doctor` to check the setup.',
    })
    expect(out.lines[0]).not.toContain('--runtime none')
  })

  it('includes recipe warnings in the single result document', async () => {
    recipeMock.buildLaunchRecipe.mockResolvedValueOnce({
      ...recipeFixture(home),
      warnings: ['Live memory is 100 MB, below 512 MB.'],
    })
    const out = collector()
    const code = await runCli(
      ['delegate', '--task', 'Start in Rex', '--runtime', 'rex', '--cwd', home],
      env,
      out
    )
    expect(code).toBe(0)
    expect(rexLauncherMock.launchRexRecipe).toHaveBeenCalled()
    expect(out.lines).toHaveLength(1)
    expect(JSON.parse(out.lines[0]!)).toMatchObject({
      state: 'running',
      warnings: ['Live memory is 100 MB, below 512 MB.'],
    })
  })

  it('no longer accepts --force, so nothing overrides a reading', async () => {
    const out = collector()
    await runCli(
      ['recipe', '--task', 'x', '--runtime', 'rex', '--force', '--cwd', home],
      env,
      out
    )
    expect(recipeMock.buildLaunchRecipe).not.toHaveBeenCalledWith(
      expect.objectContaining({ force: expect.anything() })
    )
  })

  it('names the reject reason when a refusal is one of the three', async () => {
    const { LaunchRecipeError } = await import('./launch-recipe.js')
    recipeMock.buildLaunchRecipe.mockRejectedValueOnce(
      new LaunchRecipeError('policy-refused', 'No.', 'unauthorized')
    )
    const out = collector()
    const code = await runCli(
      ['delegate', '--task', 'x', '--runtime', 'rex', '--cwd', home],
      env,
      out
    )
    expect(code).toBe(1)
    expect(JSON.parse(out.lines[0]!)).toEqual({
      ok: false,
      kind: 'policy-refused',
      error: 'No.',
      reason: 'unauthorized',
    })
  })

  it('keeps a Rex launch failure a runtime failure with no reject reason', async () => {
    rexLauncherMock.launchRexRecipe.mockRejectedValueOnce(
      new RexLaunchError('rex-unavailable', 'Rex is unavailable: down.')
    )
    const out = collector()
    await runCli(
      ['delegate', '--task', 'x', '--runtime', 'rex', '--cwd', home],
      env,
      out
    )
    expect(JSON.parse(out.lines[0]!)).not.toHaveProperty('reason')
  })

  // Regression: PROJ-1172, delegate recipe accepted --wait and --timeout but returned at launch.
  it('waits for the worker with --wait and returns the wait exit code', async () => {
    commandsMock.commandWait.mockResolvedValue(3)
    const out = collector()
    const code = await runCli(
      [
        'delegate',
        '--task',
        'x',
        '--runtime',
        'rex',
        '--cwd',
        home,
        '--wait',
        '--timeout',
        '1234',
        '--inactivity-timeout',
        '5m',
      ],
      env,
      out
    )

    expect(code).toBe(3)
    expect(commandsMock.commandWait).toHaveBeenCalledOnce()
    expect(commandsMock.commandWait).toHaveBeenCalledWith(
      env,
      expect.anything(),
      ['agex_child_rex', '--timeout', '1234', '--inactivity-timeout', '5m'],
      expect.objectContaining({ warnings: [] })
    )
    expect(out.lines).toEqual([])
  })

  it('passes the default timeout and --json through to wait', async () => {
    commandsMock.commandWait.mockResolvedValue(2)
    const out = collector()
    const code = await runCli(
      [
        'delegate',
        '--task',
        'x',
        '--runtime',
        'rex',
        '--cwd',
        home,
        '--wait',
        '--json',
      ],
      env,
      out
    )

    expect(code).toBe(2)
    expect(commandsMock.commandWait).toHaveBeenCalledWith(
      env,
      expect.anything(),
      ['agex_child_rex', '--timeout', '600000', '--json'],
      expect.any(Object)
    )
  })

  it('does not wait without --wait', async () => {
    const code = await runCli(
      ['delegate', '--task', 'x', '--runtime', 'rex', '--cwd', home],
      env,
      collector()
    )
    expect(code).toBe(0)
    expect(commandsMock.commandWait).not.toHaveBeenCalled()
  })

  it('forwards --install and --no-install to the launch recipe', async () => {
    await runCli(
      [
        'delegate',
        '--task',
        'x',
        '--runtime',
        'rex',
        '--cwd',
        home,
        '--install',
      ],
      env,
      collector()
    )
    expect(recipeMock.buildLaunchRecipe).toHaveBeenLastCalledWith(
      expect.objectContaining({ install: true })
    )

    await runCli(
      [
        'delegate',
        '--task',
        'x',
        '--runtime',
        'rex',
        '--cwd',
        home,
        '--no-install',
      ],
      env,
      collector()
    )
    expect(recipeMock.buildLaunchRecipe).toHaveBeenLastCalledWith(
      expect.objectContaining({ install: false })
    )

    await runCli(
      ['delegate', '--task', 'x', '--runtime', 'rex', '--cwd', home],
      env,
      collector()
    )
    expect(recipeMock.buildLaunchRecipe.mock.lastCall?.[0]).not.toHaveProperty(
      'install'
    )
  })
})
