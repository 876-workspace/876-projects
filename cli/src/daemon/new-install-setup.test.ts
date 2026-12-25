import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { HostEnvironment } from '../env.js'
import {
  readAccountsConfig,
  readAccountsForLaunch,
  siblingRootSandbox,
  writeAccountsConfig,
} from './accounts.js'
import { commandAccounts } from './accounts-command.js'
import { checkLocalInstallBeforeLaunch } from './preflight.js'
import { resolveLaunchTarget } from './launch-target.js'

const quiet = { log: () => {} }

describe('new Claude installs are usable without hand-editing accounts.json', () => {
  let home: string
  let host: HostEnvironment

  const signIn = async (dir: string, uuid: string) => {
    await mkdir(join(home, dir), { recursive: true })
    await writeFile(
      join(home, dir, '.claude.json'),
      JSON.stringify({ oauthAccount: { accountUuid: uuid } })
    )
  }

  /** An existing Claude install with rootSandbox, and a new signed-in ~/.claude-account4. */
  const seed = async () => {
    await signIn('.claude', 'uuid-claude-1')
    await signIn('.claude-account4', 'uuid-claude-4')
    await writeAccountsConfig(home, {
      accounts: {
        claude: {
          accountKey: 'claude',
          label: 'Claude',
          providerKey: 'anthropic',
          kind: 'subscription',
        },
      },
      instances: {
        claude: {
          id: 'claude',
          harness: 'claude',
          accountKey: 'claude',
          configDir: '~/.claude',
          rootSandbox: true,
        },
      },
    })
  }

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), '876-new-install-'))
    host = {
      homeDir: home,
      platform: 'linux',
      pathDirs: ['/usr/bin'],
      pathSeparator: ':',
    }
  })

  afterEach(async () => {
    await rm(home, { recursive: true, force: true })
  })

  it('follows sibling Claude installs only on root machines', async () => {
    await seed()
    const config = await readAccountsConfig(home)
    expect(siblingRootSandbox(config, 'claude', true)).toBe(true)
    expect(siblingRootSandbox(config, 'claude', false)).toBe(false)
    expect(siblingRootSandbox(config, 'codex', true)).toBe(false)
    delete config.instances.claude!.rootSandbox
    expect(siblingRootSandbox(config, 'claude', true)).toBe(false)
  })

  it('adds and maps a detected install the first time a launch names it', async () => {
    await seed()
    const config = await readAccountsForLaunch(host, 'claude4', {
      isRoot: true,
    })
    expect(config.accounts.claude4).toMatchObject({
      accountKey: 'claude4',
      providerKey: 'anthropic',
    })
    expect(config.instances.claude4).toMatchObject({
      harness: 'claude',
      accountKey: 'claude4',
      configDir: '~/.claude-account4',
      rootSandbox: true,
    })
    expect((await readAccountsConfig(home)).instances.claude4).toBeDefined()
  })

  it('leaves the config alone when the target already has an install', async () => {
    await seed()
    const config = await readAccountsForLaunch(host, 'claude', { isRoot: true })
    expect(config.instances.claude4).toBeUndefined()
  })

  it('does not set rootSandbox for a new install when not running as root', async () => {
    await seed()
    const config = await readAccountsForLaunch(host, 'claude4', {
      isRoot: false,
    })
    expect(config.instances.claude4?.rootSandbox).toBeUndefined()
  })

  it('resolves a delegate target for a new install instead of refusing it', async () => {
    await seed()
    const result = await checkLocalInstallBeforeLaunch({
      env: host,
      target: { account: 'claude4', model: 'sonnet' },
      checkBinary: false,
      checkAuth: false,
    })
    expect(result.ok ? 'ok' : result.code).not.toBe('no-install')
    expect((await readAccountsConfig(home)).instances.claude4).toBeDefined()
  })

  it('resolves the launch route for a new Claude install with its sibling root sandbox', async () => {
    await seed()
    const accounts = await readAccountsForLaunch(host, 'claude4', {
      isRoot: true,
    })
    const resolved = resolveLaunchTarget({
      target: { account: 'claude4', model: 'sonnet' },
      accounts,
      availableHarnesses: ['claude'],
    })
    expect(resolved.route).toMatchObject({
      harness: 'claude',
      accountKey: 'claude4',
      rootSandbox: true,
    })
  })

  it('accepts --account claude when that directory is signed in and no account is saved', async () => {
    await signIn('.claude', 'uuid-only')
    const accounts = await readAccountsForLaunch(host, 'claude', {
      isRoot: true,
    })
    const resolved = resolveLaunchTarget({
      target: { account: 'claude', omitModelFlag: true },
      accounts,
      availableHarnesses: ['claude'],
    })
    expect(resolved.route.harness).toBe('claude')
    expect(resolved.route.omitModelFlag).toBe(true)
  })

  it('accounts detect --apply maps the install with its siblings’ root sandbox', async () => {
    await seed()
    expect(
      await commandAccounts(host, quiet, ['detect', '--apply', '--json'], {
        isRoot: true,
        resolveProjectApi: async () => null,
      })
    ).toBe(0)
    expect((await readAccountsConfig(home)).instances.claude4).toMatchObject({
      accountKey: 'claude4',
      rootSandbox: true,
    })
  })

  it('accounts map takes --root-sandbox, defaults it from siblings on root, and honours --no-root-sandbox', async () => {
    await seed()
    const map = (id: string, extra: string[], isRoot: boolean) =>
      commandAccounts(
        host,
        quiet,
        [
          'map',
          id,
          '--harness',
          'claude',
          '--account',
          'claude4',
          '--provider',
          'anthropic',
          '--config-dir',
          join(home, '.claude-account4'),
          ...extra,
        ],
        { isRoot, resolveProjectApi: async () => null }
      )
    expect(await map('by-default', [], true)).toBe(0)
    expect(await map('not-root', [], false)).toBe(0)
    expect(await map('explicit', ['--root-sandbox'], false)).toBe(0)
    expect(await map('opted-out', ['--no-root-sandbox'], true)).toBe(0)
    const { instances } = await readAccountsConfig(home)
    expect(instances['by-default']?.rootSandbox).toBe(true)
    expect(instances['not-root']?.rootSandbox).toBeUndefined()
    expect(instances.explicit?.rootSandbox).toBe(true)
    expect(instances['opted-out']?.rootSandbox).toBeUndefined()
  })
})
