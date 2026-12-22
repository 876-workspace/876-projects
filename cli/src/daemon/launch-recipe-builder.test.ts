import { mkdir, mkdtemp, readFile, rm, stat, utimes, writeFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { hostEnvironmentFromProcess } from '../env.js'
import { buildLaunchRecipe, LaunchRecipeError } from './launch-recipe.js'
import type { DelegationRejectReason, LaunchRecipeInput } from '@876/projects'
import type { DelegationApi } from './delegations.js'

const fixture = vi.hoisted(() => ({
  harness: 'codex',
  model: 'gpt-6.2-sol',
  memory: 4000,
  auth: true,
  rows: [] as Array<Record<string, unknown>>,
  catalog: true,
  rowsFail: false,
}))
vi.mock('../model-catalog.js', () => ({
  loadCatalog: async () => ({ models: [] }),
  matchModel: () =>
    fixture.catalog
      ? { id: fixture.model, rawModelIdentifier: fixture.model }
      : null,
  unknownModelMessage: () => 'Unknown model. Valid models: fixture.',
}))
vi.mock('./launch-target.js', () => ({
  resolveLaunchWithSdk: async () => ({
    routeName: fixture.harness,
    route: {
      harness: fixture.harness,
      model: fixture.model,
      account: fixture.harness,
    },
  }),
}))
vi.mock('./delegation-access.js', () => ({
  readDelegationAccess: async () => ({ verified: true, mode: 'trusted' }),
  clampDelegatedRoute: (route: unknown) => route,
}))
vi.mock('./preflight.js', () => ({
  getHarnessAuthCheckCommand: () => ['fixture', 'status'],
  runPreflight: async () =>
    fixture.auth
      ? { ok: true }
      : { ok: false, code: 'auth-required', message: 'Not signed in.' },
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
  buildWorkerPreamble: () => 'Read the Brief.',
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

describe('build launch recipe', () => {
  let home: string
  let api: DelegationApi
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'recipe-test-'))
    Object.assign(fixture, {
      harness: 'codex',
      model: 'gpt-6.2-sol',
      memory: 4000,
      auth: true,
      rows: [],
      catalog: true,
      rowsFail: false,
    })
    api = {
      organizationId: 'org_fixture',
      projects: {
        delivery: {
          executions: {
            retrieve: async () =>
              response({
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
        },
        agentConfiguration: { routing: async () => response({ policy: {} }) },
      },
      launch: {
        issueDelegationToken: vi.fn(async () =>
          response({ id: 'token_fixture', token: 'fixture-secret', expiresAt: 1_800_000_000 })
        ),
      },
    } as unknown as DelegationApi
  })
  afterEach(async () => {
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
  it('writes the environment under .876/run/env (0700) and reports when the credential expires', async () => {
    const recipe = await build(home, api)
    const dir = join(home, '.876', 'run', 'env')
    expect(recipe.envFile.startsWith(`${dir}/`)).toBe(true)
    expect((await stat(dir)).mode & 0o777).toBe(0o700)
    expect(recipe.expiresAt).toBe(1_800_000_000)
  })
  it('removes the prompt and environment files when Projects refuses the recipe', async () => {
    Object.assign(fixture, { harness: 'codex', model: 'gpt-6.2-sol' })
    api.projects.delivery.delegations.recipe = (async () => ({
      data: null,
      error: { code: 'projects/invalid-request', message: 'Refused.' },
    })) as unknown as typeof api.projects.delivery.delegations.recipe
    Object.assign(api.launch, {
      revokeDelegationToken: vi.fn(async () => ({ data: {}, error: null })),
    })
    await expect(build(home, api)).rejects.toThrow('Refused.')
    expect(await readdir(join(home, '.876', 'run', 'prompts'))).toEqual([])
    expect(await readdir(join(home, '.876', 'run', 'env'))).toEqual([])
  })
  it('sweeps abandoned environment files older than the credential lifetime', async () => {
    const dir = join(home, '.876', 'run', 'env')
    await mkdir(dir, { recursive: true })
    const old = join(dir, 'recipe-abandoned.env.json')
    const fresh = join(dir, 'recipe-fresh.env.json')
    await writeFile(old, '{}')
    await writeFile(fresh, '{}')
    const past = new Date(Date.now() - 3 * 3_600_000)
    await utimes(old, past, past)
    await build(home, api)
    await expect(stat(old)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(stat(fresh)).resolves.toBeDefined()
  })
  it('refuses unknown models before issuing credentials', async () => {
    fixture.catalog = false
    await expect(build(home, api)).rejects.toThrow('Valid models')
    expect(api.launch.issueDelegationToken).not.toHaveBeenCalled()
  })
  it('names the login command when signed out', async () => {
    fixture.auth = false
    await expect(build(home, api)).rejects.toThrow('codex login')
  })
  it('builds the recipe with a warning below the live memory floor', async () => {
    fixture.memory = 100
    const recipe = await build(home, api)
    expect(recipe.warnings).toEqual([
      'Live memory is 100 MB, below 1500 MB.',
    ])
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
    expectTypeOf<ConstructorParameters<typeof LaunchRecipeError>[2]>().toEqualTypeOf<
      DelegationRejectReason | undefined
    >()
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
