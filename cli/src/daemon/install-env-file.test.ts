import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { HostEnvironment } from '../env.js'
import { readAccountsConfig, writeAccountsConfig } from './accounts.js'
import {
  findProfileSecrets,
  importProfiles,
  readLegacyLaunchProfile,
} from './import-profiles.js'
import { readInstallEnvFile } from './install-env-file.js'
import { resolveLaunchTarget } from './launch-target.js'
import { headlessInstallEnv } from './root-sandbox.js'

// A made-up key in the gateway's format; never a real credential.
const KEY = 'vck_' + 'x'.repeat(40)

describe('install secrets live in an env file, never in profiles or accounts', () => {
  let home: string
  let env: HostEnvironment
  let keys: string

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), '876-env-file-'))
    env = { homeDir: home, pathDirs: [], platform: 'linux', pathSeparator: ':' }
    await mkdir(join(home, '.876'), { recursive: true })
    keys = join(home, 'gateway.env')
    await writeFile(
      keys,
      `# Vercel AI Gateway\nexport AI_GATEWAY_API_KEY="${KEY}"\nOTHER=plain\n`
    )
    await chmod(keys, 0o600)
  })
  afterEach(() => rm(home, { recursive: true, force: true }))

  const writeProfiles = (profiles: Record<string, unknown>) =>
    writeFile(join(home, '.876', 'profiles.json'), JSON.stringify({ profiles }))

  it('reads NAME=value lines from a 0600 file and refuses a file others can read', async () => {
    expect(readInstallEnvFile(keys, home)).toEqual({
      AI_GATEWAY_API_KEY: KEY,
      OTHER: 'plain',
    })
    await chmod(keys, 0o644)
    expect(() => readInstallEnvFile(keys, home)).toThrow(/chmod 600/)
  })

  it('gives a launched worker the env file values from the install, keeping them out of accounts.json', async () => {
    await writeAccountsConfig(home, {
      accounts: {
        deepseek: {
          accountKey: 'deepseek',
          label: 'DeepSeek',
          providerKey: 'openai',
          kind: 'api',
        },
      },
      instances: {
        'codex-deepseek': {
          id: 'codex-deepseek',
          harness: 'codex',
          accountKey: 'deepseek',
          envFile: keys,
        },
      },
    })
    expect(
      await readFile(join(home, '.876', 'accounts.json'), 'utf8')
    ).not.toContain(KEY)
    const resolved = resolveLaunchTarget({
      target: { account: 'codex-deepseek', model: 'gpt-5' },
      accounts: await readAccountsConfig(home),
    })
    expect(resolved.route.envFile).toBe(keys)
    expect(headlessInstallEnv(resolved.route, false)).toMatchObject({
      AI_GATEWAY_API_KEY: KEY,
    })
  })

  it('refuses to save an install with a literal secret', async () => {
    await expect(
      writeAccountsConfig(home, {
        accounts: {},
        instances: {
          leaky: {
            id: 'leaky',
            harness: 'codex',
            accountKey: 'leaky',
            env: { AI_GATEWAY_API_KEY: KEY },
          },
        },
      })
    ).rejects.toThrow(/envFile/)
  })

  it('returns a launch profile that names a secret variable and never its value', async () => {
    await writeProfiles({
      'codex-deepseek-flash': {
        harness: 'codex',
        model: 'deepseek-flash',
        env: { AI_GATEWAY_API_KEY: KEY },
      },
      clean: { harness: 'codex', model: 'gpt-5', envFile: keys },
    })
    const kept = await readLegacyLaunchProfile(env, 'codex-deepseek-flash')
    expect(kept.ok).toBe(true)
    if (!kept.ok) return
    expect(kept.warning).toContain('AI_GATEWAY_API_KEY')
    expect(kept.warning).not.toContain(KEY)
    expect(JSON.stringify(kept)).not.toContain(KEY)
    expect(kept.profile).toEqual({ harness: 'codex', model: 'deepseek-flash' })
    expect((await readLegacyLaunchProfile(env, 'clean')).ok).toBe(true)
    const problems = await findProfileSecrets(env)
    expect(problems.map((problem) => problem.name)).toEqual([
      'codex-deepseek-flash',
    ])
    await expect(importProfiles(env, true)).rejects.toThrow(/envFile/)
  })

  it('imports a profile’s envFile reference onto the install', async () => {
    await writeProfiles({
      'codex-deepseek-pro': {
        harness: 'codex',
        model: 'deepseek-pro',
        envFile: keys,
      },
    })
    await importProfiles(env)
    const config = await readAccountsConfig(home)
    expect(config.instances['codex-deepseek-pro']?.envFile).toBe(keys)
  })
})
