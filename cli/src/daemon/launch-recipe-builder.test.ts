import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from 'vitest'
import { hostEnvironmentFromProcess } from '../env.js'
import { buildLaunchRecipe, LaunchRecipeError } from './launch-recipe.js'
import { readLaunchRecord } from './launch/launch-record.js'
import { getHarnessAuthCheckCommand, runPreflight } from './preflight.js'
import type { DelegationRejectReason, LaunchRecipeInput } from '@876/projects'
import type { DelegationApi } from './delegations.js'
import { prepareRecipe } from './recipe-launch.js'

const fixture = vi.hoisted(() => ({
  harness: 'codex',
  model: 'gpt-6.2-sol',
  memory: 4000,
  auth: true,
  rows: [] as Array<Record<string, unknown>>,
  catalog: true,
  rowsFail: false,
  route: {} as Record<string, unknown>,
  targetInput: undefined as unknown,
}))
vi.mock('./launch-target.js', () => ({
  resolveLaunchWithSdk: async (...args: unknown[]) => {
    fixture.targetInput = args[3]
    return {
      routeName: fixture.harness,
      route: {
        harness: fixture.harness,
        model: fixture.model,
        account: fixture.harness,
        ...fixture.route,
      },
    }
  },
}))
vi.mock('./delegation-access.js', () => ({
  readDelegationAccess: async () => ({ verified: true, mode: 'trusted' }),
  clampDelegatedRoute: (route: unknown) => route,
}))
vi.mock('./preflight.js', () => ({
  getHarnessAuthCheckCommand: vi.fn(() => ['fixture', 'status']),
  runPreflight: vi.fn(async () =>
    fixture.auth
      ? { ok: true }
      : { ok: false, code: 'auth-required', message: 'Not signed in.' }
  ),
}))
vi.mock('./accounts.js', () => ({
  resolveRouteAccount: async () => ({ accountRef: fixture.harness }),
  detectAccounts: async () => (fixture.auth ? [{ harness: 'agy' }] : []),
}))
vi.mock('./queue.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  availableMemoryMb: async () => fixture.memory,
}))
vi.mock('./machine.js', () => ({
  machineConfig: async () => ({
    label: 'fixture-machine',
    workerMemoryMaxMb: 2048,
  }),
  machineId: async () => 'fixture-machine',
}))
vi.mock('./usage-preflight.js', () => ({
  createUsageDependencies: () => ({
    ledger: {
      read: async () => {
        if (fixture.rowsFail) throw new Error('usage unreadable')
        return fixture.rows
      },
    },
  }),
}))
vi.mock('./launch/worker-prompt.js', () => ({
  buildLaunchPreamble: () => 'Read the Brief.',
}))
vi.mock('./processes.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./processes.js')>()
  return {
    ...actual,
    scopedWorkerCommand: (
      command: string[],
      id: string,
      _support: unknown,
      limits: { memoryMaxMb: number }
    ) => actual.scopedWorkerCommand(command, id, 'system', limits),
  }
})
const response = <T>(data: T) => ({ data, error: null })
/** The worker that the fixture launch follows with `--after`. */
const dependency: { finishedAt: number | null } = { finishedAt: 1 }

describe('build launch recipe', () => {
  let home: string
  let api: DelegationApi
  beforeEach(async () => {
    vi.clearAllMocks()
    dependency.finishedAt = 1
    home = await mkdtemp(join(tmpdir(), 'recipe-test-'))
    Object.assign(fixture, {
      harness: 'codex',
      model: 'gpt-6.2-sol',
      memory: 4000,
      auth: true,
      rows: [],
      catalog: true,
      rowsFail: false,
      route: {},
    })
    api = {
      organizationId: 'org_fixture',
      projects: {
        delivery: {
          executions: {
            retrieve: async (_org: string, id: string) =>
              response({
                ...(id === 'exec_dependency'
                  ? { finishedAt: dependency.finishedAt, status: 'completed' }
                  : {}),
                runId: 'run_fixture',
                briefId: 'brief_fixture',
                parentExecutionId: 'exec_parent',
                harnessKey: fixture.harness,
                rawModelIdentifier: fixture.model,
              }),
            policyEligibility: async () =>
              response({ results: [{ eligible: true }] }),
          },
          runs: { retrieve: async () => response({ createdByUserId: null }) },
          briefs: { retrieve: async () => response({ id: 'brief_fixture' }) },
          delegations: {
            recipe: async (
              _org: string,
              _parent: string,
              input: LaunchRecipeInput
            ) =>
              response({
                ...input,
                label: input.executionId,
                after: ['exec_dependency'],
              }),
            list: async () =>
              response({
                data: [
                  { executionId: 'exec_fixture', after: ['exec_dependency'] },
                ],
              }),
          },
          fleet: { retrieve: async () => response({ machines: [] }) },
          catalog: {
            harnessModels: async () =>
              response({
                data: fixture.catalog
                  ? [
                      {
                        id: 'hm_fixture',
                        harnessKey: fixture.harness,
                        modelKey: fixture.model,
                        rawModelIdentifier: fixture.model,
                        displayName: null,
                        status: 'active',
                        optionDescriptors: [],
                        lastSeenAt: 1,
                      },
                    ]
                  : [],
                has_more: false,
              }),
          },
        },
        agentConfiguration: { routing: async () => response({ policy: {} }) },
        preferences: {
          list: async () => response({ preferences: [], unknownKeys: [] }),
        },
      },
      launch: {
        issueDelegationToken: vi.fn(async () =>
          response({
            id: 'token_fixture',
            token: 'fixture-secret',
            expiresAt: 1_800_000_000,
          })
        ),
      },
    } as unknown as DelegationApi
  })
  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  })
  const build = (homeDir: string, api: DelegationApi) =>
    buildLaunchRecipe({
      api,
      executionId: 'exec_fixture',
      host: { ...hostEnvironmentFromProcess(), homeDir },
      cwd: homeDir,
    })
  for (const [harness, model] of [
    ['codex', 'gpt-6.2-sol'],
    ['claude', 'claude-sonnet-5-5'],
    ['agy', 'gemini-3-pro'],
  ]) {
    it(`returns a secret-free ${harness} recipe and private environment`, async () => {
      Object.assign(fixture, { harness, model })
      const recipe = await build(home, api)
      expect(recipe.executionId).toBe(recipe.label)
      expect(recipe.after).toEqual(['exec_dependency'])
      expect(recipe.cwd).toBe(home)
      expect(recipe.command).toContain('MemoryMax=2048M')
      expect(JSON.stringify(recipe)).not.toContain('fixture-secret')
      expect(recipe.command.join(' ')).not.toContain('Read the Brief.')
      const promptFile = recipe.command.find((arg) => arg.endsWith('.txt'))!
      expect(await readFile(promptFile, 'utf8')).toBe('Read the Brief.')
      expect((await stat(promptFile)).mode & 0o777).toBe(0o600)
      expect((await stat(recipe.envFile)).mode & 0o777).toBe(0o600)
      expect(
        JSON.parse(await readFile(recipe.envFile, 'utf8'))
          .PROJECTS_DELEGATION_TOKEN
      ).toBe('fixture-secret')
    })
  }
  for (const tracking of ['on', 'off']) {
    it(`gives a Claude recipe a session id, and telemetry only with tracking ${tracking}`, async () => {
      Object.assign(fixture, { harness: 'claude', model: 'claude-sonnet-5-5' })
      // The person's own Claude settings must not decide the result.
      vi.stubEnv('CLAUDE_CONFIG_DIR', home)
      Object.assign(api, { userId: 'user_fixture' })
      Object.assign(api.projects, {
        preferences: {
          list: async () =>
            response({
              preferences: [{ key: 'usage.tracking', value: tracking }],
              unknownKeys: [],
            }),
        },
      })
      Object.assign(api.projects.delivery.runs, {
        retrieve: async () =>
          response({ createdByUserId: null, projectId: 'proj_fixture' }),
      })
      Object.assign(api.launch, {
        registerObserver: async () => response({ id: 'observer_fixture' }),
        mintObserverCredential: async () =>
          response({
            id: 'rtcred_fixture',
            token: 'otlp-secret',
            expiresAt: 1,
            acceptsLogs: true,
          }),
        runtimeOtlpEndpoint: () => 'https://projects.example/otlp',
      })
      const recipe = await build(home, api)
      const flag = recipe.command.indexOf('--session-id')
      const sessionId = recipe.command[flag + 1]
      expect(flag).toBeGreaterThan(-1)
      expect(JSON.stringify(recipe)).not.toContain('otlp-secret')
      const env = JSON.parse(await readFile(recipe.envFile, 'utf8'))
      expect(env.CLAUDE_CODE_ENABLE_TELEMETRY).toBe(
        tracking === 'on' ? '1' : undefined
      )
      expect(Boolean(env.OTEL_EXPORTER_OTLP_LOGS_HEADERS)).toBe(
        tracking === 'on'
      )
      const record = await readLaunchRecord(home, 'exec_fixture')
      expect(record?.nativeRef).toBe(`claude-code:${sessionId}`)
      expect(record?.telemetryCredentialId).toBe(
        tracking === 'on' ? 'rtcred_fixture' : undefined
      )
    })
  }
  it('writes the environment under .876/run/env (0700) and reports when the credential expires', async () => {
    const recipe = await build(home, api)
    const dir = join(home, '.876', 'run', 'env')
    expect(recipe.envFile.startsWith(`${dir}/`)).toBe(true)
    expect((await stat(dir)).mode & 0o777).toBe(0o700)
    expect(recipe.expiresAt).toBe(1_800_000_000)
  })
  // The age that decided was the lifetime of the new credential, so a short
  // launch removed the file of a recipe that was still waiting to be started.
  it('keeps the file of a prepared recipe beside a short launch, and removes a spent one', async () => {
    const dir = join(home, '.876', 'run', 'env')
    await mkdir(dir, { recursive: true })
    const now = Math.floor(Date.now() / 1000)
    const spent = join(dir, `recipe-exp${now - 1}-a.env.json`)
    const prepared = join(dir, `recipe-exp${now + 3600}-b.env.json`)
    await writeFile(spent, '{}')
    await writeFile(prepared, '{}')
    const past = new Date(Date.now() - 3 * 3_600_000)
    await utimes(prepared, past, past)
    await buildLaunchRecipe({
      api,
      executionId: 'exec_fixture',
      host: { ...hostEnvironmentFromProcess(), homeDir: home },
      cwd: home,
      maxRuntimeMs: 60_000,
    })
    await expect(stat(spent)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(stat(prepared)).resolves.toBeDefined()
  })
  it('issues the credential only after the workers of --after ended, and leaves the daemon what it needs', async () => {
    dependency.finishedAt = null
    const sleep = vi.fn(async () => {
      expect(api.launch.issueDelegationToken).not.toHaveBeenCalled()
      dependency.finishedAt = 2
    })
    const before = Date.now()
    await buildLaunchRecipe({
      api,
      executionId: 'exec_fixture',
      host: { ...hostEnvironmentFromProcess(), homeDir: home },
      cwd: home,
      maxRuntimeMs: 3 * 3_600_000,
      waitClock: { sleep },
    })
    expect(sleep).toHaveBeenCalledTimes(1)
    // One credential lasts two hours; the daemon renews it for the third.
    expect(api.launch.issueDelegationToken).toHaveBeenCalledWith(
      'exec_fixture',
      expect.objectContaining({ ttlSeconds: 7200 })
    )
    const record = await readLaunchRecord(home, 'exec_fixture')
    expect(record?.credential).toEqual({
      tokenId: 'token_fixture',
      createdByExecutionId: 'exec_parent',
      ttlSeconds: 7200,
      expiresAt: 1_800_000_000,
    })
    expect(record?.deadlineAt).toBeGreaterThanOrEqual(before + 3 * 3_600_000)
    expect(JSON.stringify(record)).not.toContain('fixture-secret')
  })
  it('refuses the launch when --max-wait runs out, and ends its execution', async () => {
    dependency.finishedAt = null
    let at = 0
    const runtimeUpdate = vi.fn(async () => response({}))
    Object.assign(api.projects.delivery, { delegation: { runtimeUpdate } })
    await expect(
      prepareRecipe({
        api,
        executionId: 'exec_fixture',
        host: { ...hostEnvironmentFromProcess(), homeDir: home },
        cwd: home,
        maxWaitMs: 90_000,
        waitClock: {
          now: () => at,
          sleep: async (ms) => {
            at += ms
          },
        },
      })
    ).rejects.toThrow('Gave up after waiting 90s for exec_dependency.')
    expect(api.launch.issueDelegationToken).not.toHaveBeenCalled()
    expect(runtimeUpdate).toHaveBeenCalledWith(
      'org_fixture',
      'exec_fixture',
      expect.objectContaining({ runtimeStatus: 'startup_failed' })
    )
  })
  it('launches an unknown model with one warning and still issues a credential', async () => {
    fixture.catalog = false
    const recipe = await build(home, api)
    expect(recipe.warnings.join(' ')).toContain('Launching it as typed')
    expect(recipe.route.model).toBe(fixture.model)
    expect(api.launch.issueDelegationToken).toHaveBeenCalled()
  })
  // Regression: PROJ-1554, the recipe path launched without the rules
  it('ends the launch when the rules cannot be read, before it issues a credential', async () => {
    const list = vi.fn(async () => ({ data: null, error: { message: 'down' } }))
    Object.assign(api.projects, { preferences: { list } })
    await expect(build(home, api)).rejects.toMatchObject({
      code: 'launch-rules-unavailable',
      message: expect.stringContaining('No rule was changed. Try again'),
    })
    expect(list).toHaveBeenCalledTimes(3)
    expect(api.launch.issueDelegationToken).not.toHaveBeenCalled()
  })
  it('checks a route that it chooses itself against the rules', async () => {
    const denied = [{ model: 'gpt-6.2-sol' }]
    Object.assign(api.projects, {
      preferences: {
        list: async () =>
          response({
            preferences: [{ key: 'delegation.models.denied', value: denied }],
            unknownKeys: [],
          }),
      },
    })
    const { executions } = api.projects.delivery
    const { retrieve } = executions
    // Only the launch's own Execution names no route; `--after` reads others.
    vi.spyOn(executions, 'retrieve').mockImplementation(async (org, id) => {
      const read = await retrieve(org, id)
      return id === 'exec_fixture'
        ? ({
            ...read,
            data: { ...read.data, harnessKey: null, rawModelIdentifier: null },
          } as never)
        : read
    })
    await build(home, api)
    expect(fixture.targetInput).toMatchObject({ rules: { denied } })
  })
  it('names the login command when signed out', async () => {
    fixture.auth = false
    await expect(build(home, api)).rejects.toThrow('codex login')
  })
  it('uses an explicit authCheck before an install API key variable', async () => {
    const apiKeyEnv = 'SYNTH_CODEX_CUSTOM_CHECK_KEY'
    vi.stubEnv(apiKeyEnv, undefined)
    fixture.route = {
      authCheck: ['custom-auth', 'status'],
      apiKeyEnv,
    }
    await build(home, api)
    expect(vi.mocked(runPreflight).mock.calls[0]?.[0].route.authCheck).toEqual([
      'custom-auth',
      'status',
    ])
    expect(getHarnessAuthCheckCommand).not.toHaveBeenCalled()
  })
  it('accepts an API key from the daemon environment without a login command', async () => {
    const apiKeyEnv = 'SYNTH_CODEX_PROCESS_KEY'
    vi.stubEnv(apiKeyEnv, 'synthetic-process-key')
    fixture.route = { apiKeyEnv }
    await build(home, api)
    expect(
      vi.mocked(runPreflight).mock.calls[0]?.[0].route.authCheck
    ).toBeUndefined()
    expect(getHarnessAuthCheckCommand).not.toHaveBeenCalled()
  })
  it('accepts an API key from the install env file without a login command', async () => {
    const envFile = join(home, 'codex.env')
    const apiKeyEnv = 'SYNTH_CODEX_ENV_FILE_KEY'
    const key = 'synthetic-env-file-key'
    vi.stubEnv(apiKeyEnv, undefined)
    await writeFile(envFile, `${apiKeyEnv}=${key}\n`, { mode: 0o600 })
    fixture.route = { apiKeyEnv, envFile }
    const recipe = await build(home, api)
    expect(
      vi.mocked(runPreflight).mock.calls[0]?.[0].route.authCheck
    ).toBeUndefined()
    expect(getHarnessAuthCheckCommand).not.toHaveBeenCalled()
    expect(JSON.parse(await readFile(recipe.envFile, 'utf8'))[apiKeyEnv]).toBe(
      key
    )
  })
  it('falls back to the harness login command without authCheck or apiKeyEnv', async () => {
    await build(home, api)
    expect(getHarnessAuthCheckCommand).toHaveBeenCalledWith('codex')
    expect(vi.mocked(runPreflight).mock.calls[0]?.[0].route.authCheck).toEqual([
      'fixture',
      'status',
    ])
  })
  it('refuses a missing API key, naming the variable and env file without values', async () => {
    const envFile = join(home, 'codex.env')
    const apiKeyEnv = 'SYNTH_CODEX_MISSING_KEY'
    const unrelatedSecret = 'synthetic-secret-that-must-not-print'
    vi.stubEnv(apiKeyEnv, undefined)
    await writeFile(envFile, `OTHER_SECRET=${unrelatedSecret}\n`, {
      mode: 0o600,
    })
    fixture.route = { apiKeyEnv, envFile }
    const error = await build(home, api).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(LaunchRecipeError)
    expect(error).toMatchObject({
      code: 'auth-required',
      reason: 'invalid-credentials',
    })
    const message = (error as Error).message
    expect(message).toContain(apiKeyEnv)
    expect(message).toContain(envFile)
    expect(message).not.toContain(unrelatedSecret)
    expect(runPreflight).not.toHaveBeenCalled()
    expect(api.launch.issueDelegationToken).not.toHaveBeenCalled()
  })
  it('builds the recipe with a warning below the live memory floor', async () => {
    fixture.memory = 100
    const recipe = await build(home, api)
    expect(recipe.warnings).toEqual(['Live memory is 100 MB, below 1500 MB.'])
    const check = recipe.checks.find((item) => item.name === 'memory')
    expect(check?.ok).toBe(false)
    expect(check?.message).not.toContain('overridden')
    expect(recipe.command).toContain('MemoryMax=2048M')
    expect(api.launch.issueDelegationToken).toHaveBeenCalled()
  })
  it('has no warnings when live memory is enough', async () => {
    expect((await build(home, api)).warnings).toEqual([])
  })
  it('builds the recipe with a warning when the fleet read fails', async () => {
    vi.spyOn(api.projects.delivery.fleet, 'retrieve').mockRejectedValue(
      new Error('fleet down')
    )
    const recipe = await build(home, api)
    expect(recipe.warnings.join(' ')).toContain('fleet down')
    expect(recipe.advice.machine.runningWorkers).toBe(0)
  })
  it('builds the recipe when the usage reader throws', async () => {
    fixture.rowsFail = true
    const recipe = await build(home, api)
    expect(recipe.checks.find((check) => check.name === 'quota')?.ok).toBe(true)
  })
  it('rejects only with one of the three reasons', async () => {
    fixture.auth = false
    const error = await build(home, api).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(LaunchRecipeError)
    expect((error as LaunchRecipeError).reason).toBe('invalid-credentials')
    // @ts-expect-error quota is advice and cannot be a reject reason (D17)
    new LaunchRecipeError('quota', 'x', 'quota')
    // @ts-expect-error memory is advice and cannot be a reject reason (D17)
    new LaunchRecipeError('memory', 'x', 'memory')
    expectTypeOf<
      ConstructorParameters<typeof LaunchRecipeError>[2]
    >().toEqualTypeOf<DelegationRejectReason | undefined>()
  })
  it('returns exhausted and stale readings as advice', async () => {
    const now = Math.floor(Date.now() / 1000)
    fixture.rows = [
      {
        accountRef: 'codex',
        windowKind: '5h',
        state: 'exhausted',
        usedPercent: 100,
        observedAt: now,
        resetsAt: now + 300,
      },
      {
        accountRef: 'claude3',
        windowKind: '5h',
        state: 'available',
        usedPercent: 42,
        observedAt: now,
        resetsAt: now + 300,
      },
      {
        accountRef: 'old',
        windowKind: '5h',
        state: 'exhausted',
        usedPercent: 100,
        observedAt: now - 301,
        resetsAt: now + 300,
      },
    ]
    const recipe = await build(home, api)
    expect(recipe.checks.find((check) => check.name === 'quota')?.ok).toBe(
      false
    )
    expect(recipe.advice.suggestion).toContain('claude3 has 58%')
    expect(recipe.advice.suggestion).toContain(
      new Date((now + 300) * 1000).toISOString()
    )
    expect(recipe.advice.usage[2]?.stale).toBe(true)
  })
  it('fails when Projects is unavailable', async () => {
    vi.spyOn(api.projects.delivery.executions, 'retrieve').mockRejectedValue(
      new Error('Projects unreachable')
    )
    await expect(build(home, api)).rejects.toThrow('Projects unreachable')
    expect(api.launch.issueDelegationToken).not.toHaveBeenCalled()
  })
})
