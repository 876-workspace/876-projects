import { describe, expect, it } from 'vitest'
import { resolveLaunchTarget } from './launch-target.js'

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
  it('rejects unknown accounts and malformed models', () => {
    expect(() =>
      resolveLaunchTarget({ accounts, target: { account: 'missing' } })
    ).toThrowError(/No install/)
    expect(() =>
      resolveLaunchTarget({ accounts, target: { model: '--bad' } })
    ).toThrowError(/Invalid model/)
  })
})
