import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hostEnvironmentFromProcess } from '../env.js'
import { writeAccountsConfig } from './accounts.js'
import * as preflight from './preflight.js'
import {
  LaunchTargetError,
  resolveLaunchTarget,
  resolveLaunchWithSdk,
} from './launch-target.js'

const accounts = {
  accounts: {},
  instances: {
    codex: {
      id: 'codex',
      harness: 'codex',
      accountKey: 'codex',
      configDir: '/codex',
    },
    agy3: {
      id: 'agy3',
      harness: 'agy',
      accountKey: 'agy3',
      env: { HOME: '/agy3' },
    },
    agy2: {
      id: 'agy2',
      harness: 'agy',
      accountKey: 'agy2',
      env: { HOME: '/agy2' },
    },
  },
}
const policy = {
  harnessOrder: ['agy', 'codex'],
  modelsByHarness: { codex: 'gpt-test', agy: 'gemini-test' },
}

describe('resolveLaunchTarget', () => {
  it('keeps every account of a tool named with no model', () => {
    const result = resolveLaunchTarget({
      accounts,
      target: { harness: 'agy', omitModelFlag: true },
    })
    expect(result.route).toMatchObject({ model: '', omitModelFlag: true })
    expect(result.candidates.map((route) => route.instanceId)).toEqual([
      'agy3',
      'agy2',
    ])
    expect(result.label).toBe('agy3')
  })
  it('copies apiKeyEnv from the install onto the route', () => {
    const result = resolveLaunchTarget({
      accounts: {
        accounts: {},
        instances: {
          codex: {
            id: 'codex',
            harness: 'codex',
            accountKey: 'codex',
            configDir: '/codex',
            apiKeyEnv: 'OPENAI_API_KEY',
          },
        },
      },
      target: { harness: 'codex', model: 'gpt-test' },
    })
    expect(result.route.apiKeyEnv).toBe('OPENAI_API_KEY')
  })
  it('refuses a denied tool named with no model', () => {
    expect(() =>
      resolveLaunchTarget({
        accounts,
        target: { harness: 'codex', omitModelFlag: true },
        rules: { allowed: [], denied: [{ harness: 'codex' }], sizeLimits: [] },
      })
    ).toThrow('No allowed model route')
  })
  it('orders catalog bindings and returns all installs for the selected harness', () => {
    const result = resolveLaunchTarget({
      accounts,
      policy,
      target: { model: 'test' },
      catalog: { bindings: { test: ['codex-cli', 'antigravity'] } },
    })
    expect(result.candidates.map((route) => route.instanceId)).toEqual([
      'agy3',
      'agy2',
    ])
    expect(result.label).toBe('agy3·test')
  })
  it('uses local models and resolves aliases', () => {
    const result = resolveLaunchTarget({
      accounts,
      policy,
      target: { model: 'alias' },
      catalog: { aliases: { alias: 'gpt-test' } },
      localModels: { codex: ['gpt-test'] },
    })
    expect(result.route).toMatchObject({
      harness: 'codex',
      model: 'gpt-test',
      env: { CODEX_HOME: '/codex' },
    })
  })
  it('warns and uses the first installed harness for an unknown model', () => {
    const result = resolveLaunchTarget({
      accounts,
      policy,
      target: { model: 'unknown-model-x' },
    })
    expect(result.route.harness).toBe('agy')
    expect(result.warnings).toEqual([
      'Model "unknown-model-x" is not in the catalog or any harness model list; launching on agy.',
    ])
  })
  it('uses the policy model for an explicit harness or account', () => {
    expect(
      resolveLaunchTarget({ accounts, policy, target: { harness: 'codex' } })
        .route.model
    ).toBe('gpt-test')
    expect(
      resolveLaunchTarget({ accounts, policy, target: { account: 'agy2' } })
        .route.instanceId
    ).toBe('agy2')
  })
  it('splits and reconstructs an effort in an agy model', () => {
    const options = {
      accounts,
      policy,
      localModels: { agy: ['gemini-4-neon-high'] },
    }
    for (const target of [
      { model: 'gemini-4-neon', effort: 'high', account: 'agy3' },
      { model: 'gemini-4-neon-high', account: 'agy3' },
    ]) {
      expect(resolveLaunchTarget({ ...options, target }).route).toMatchObject({
        model: 'gemini-4-neon',
        effort: 'high',
        rawModelIdentifier: 'gemini-4-neon-high',
      })
    }
  })
  it('finds a harness whose local model list contains only the suffixed model', () => {
    const result = resolveLaunchTarget({
      accounts,
      policy: { ...policy, harnessOrder: ['codex', 'agy'] },
      target: { model: 'gemini-4-neon', effort: 'high' },
      localModels: { agy: ['gemini-4-neon-high'] },
    })
    expect(result.route).toMatchObject({
      harness: 'agy',
      model: 'gemini-4-neon',
      effort: 'high',
      rawModelIdentifier: 'gemini-4-neon-high',
    })
    expect(result.warnings).toEqual([])
  })
  it('refuses unsupported effort and a policy that denies every route', () => {
    expect(() =>
      resolveLaunchTarget({
        accounts,
        target: { harness: 'cursor', model: 'model', effort: 'high' },
      })
    ).toThrowError(/does not support effort selection/)
    expect(() =>
      resolveLaunchTarget({
        accounts,
        policy,
        target: { model: 'gpt-test', harness: 'codex' },
        rules: { allowed: [], denied: [{ harness: 'codex' }], sizeLimits: [] },
      })
    ).toThrowError(/No allowed model route/)
  })
  it('expands a saved tilde config dir into the launch environment', () => {
    // Regression: PROJ-1243 — GROK_HOME must be absolute, or Grok creates
    // a literal "~/.grok" directory and reports that it is not signed in.
    const result = resolveLaunchTarget({
      homeDir: '/home/owner',
      accounts: {
        accounts: {},
        instances: {
          grok: {
            id: 'grok',
            harness: 'grok',
            accountKey: 'grok',
            configDir: '~/.grok',
          },
        },
      },
      target: { harness: 'grok', omitModelFlag: true },
    })
    expect(result.route.env).toEqual({ GROK_HOME: '/home/owner/.grok' })
    expect(result.route).toMatchObject({ model: '', omitModelFlag: true })
  })
  it('rejects unknown accounts and malformed models', () => {
    expect(() =>
      resolveLaunchTarget({ accounts, target: { account: 'missing' } })
    ).toThrowError(/No install/)
    expect(() =>
      resolveLaunchTarget({ accounts, target: { model: '--bad' } })
    ).toThrowError(/Invalid model/)
  })
})

describe('resolveLaunchWithSdk', () => {
  let home: string
  afterEach(async () => {
    vi.restoreAllMocks()
    if (home) await rm(home, { recursive: true, force: true })
  })
  async function setup() {
    home = await mkdtemp(join(tmpdir(), 'launch-target-'))
    await writeAccountsConfig(home, accounts)
    vi.spyOn(preflight, 'resolveHarnessModels').mockImplementation(
      async (harness) => (harness === 'agy' ? ['gemini-test'] : ['gpt-test'])
    )
    return {
      env: hostEnvironmentFromProcess({ HOME: home, PATH: '' }),
      client: {
        delivery: { catalog: { resolve: vi.fn(async () => ({ data: null })) } },
      },
    }
  }
  it('resolves a model to both matching installs', async () => {
    const { env, client } = await setup()
    const result = await resolveLaunchWithSdk(env, client, 'org', {
      target: { model: 'gemini-test' },
      policy,
    })
    expect(result).toEqual({
      routeName: 'agy3·gemini-test',
      route: {
        harness: 'agy',
        model: 'gemini-test',
        account: 'agy3',
        env: { HOME: '/agy3' },
      },
      isAdHoc: false,
      candidates: [
        {
          name: 'agy3·gemini-test',
          route: {
            harness: 'agy',
            model: 'gemini-test',
            account: 'agy3',
            env: { HOME: '/agy3' },
          },
        },
        {
          name: 'agy2·gemini-test',
          route: {
            harness: 'agy',
            model: 'gemini-test',
            account: 'agy2',
            env: { HOME: '/agy2' },
          },
        },
      ],
      warnings: [],
    })
  })
  it('selects an explicit account', async () => {
    const { env, client } = await setup()
    const result = await resolveLaunchWithSdk(env, client, 'org', {
      target: { model: 'gemini-test', account: 'agy2' },
      policy,
    })
    expect(result.routeName).toBe('agy2·gemini-test')
    expect(result.candidates).toEqual([
      {
        name: 'agy2·gemini-test',
        route: {
          harness: 'agy',
          model: 'gemini-test',
          account: 'agy2',
          env: { HOME: '/agy2' },
        },
      },
    ])
  })
  it('warns and routes an unknown model', async () => {
    const { env, client } = await setup()
    const result = await resolveLaunchWithSdk(env, client, 'org', {
      target: { model: 'unknown-model-x' },
      policy,
    })
    expect(result.routeName).toBe('agy3·unknown-model-x')
    expect(result.warnings).toEqual([
      'Model "unknown-model-x" is not in the catalog or any harness model list; launching on agy.',
    ])
  })
  it('surfaces launch errors as launch target errors', async () => {
    const { env, client } = await setup()
    await expect(
      resolveLaunchWithSdk(env, client, 'org', {
        target: { account: 'missing', model: 'gemini-test' },
        policy,
      })
    ).rejects.toEqual(
      new LaunchTargetError(
        'no-install',
        'No install for account "missing". Available: codex, agy3, agy2.'
      )
    )
  })
})
