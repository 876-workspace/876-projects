import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { writeAccountsConfig } from './accounts.js'
import { cappedFetch } from './usage-collect.js'
import { commandUsage } from './usage-command.js'
import { UsageLedger } from './usage-ledger.js'
import type { RunResult } from './usage-collector.js'
import type { UsageReaderDeps } from './usage-preflight.js'
import { collectUsageSnapshot } from './usage-snapshot.js'

const output = (stdout: string, exitCode = 0): RunResult => ({
  exitCode,
  stdout,
  stderr: '',
  timedOut: false,
})

const claudeUsage = JSON.stringify({
  type: 'result',
  num_turns: 0,
  result:
    'Current session: 12% used · resets Jan 1, 5pm (UTC)\nCurrent week (all models): 40% used · resets Jan 5, 5pm (UTC)',
})

describe('eight76 usage collect', () => {
  let home: string
  let deps: UsageReaderDeps
  let commands: string[]
  let signedOut: Set<string>

  const instance = (id: string, harness: string, dir: string) => ({
    id,
    harness,
    accountKey: id,
    configDir: join(home, dir),
    confidence: 'high' as const,
  })
  const account = (accountKey: string, providerKey: string) => ({
    accountKey,
    providerKey,
    label: accountKey,
    kind: 'subscription' as const,
    status: 'active' as const,
  })

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), '876-usage-collect-'))
    vi.stubEnv('PROJECTS_DAEMON_DIR', join(home, 'runtime'))
    await writeAccountsConfig(home, {
      accounts: {
        claude: account('claude', 'anthropic'),
        claude2: account('claude2', 'anthropic'),
      },
      instances: {
        claude: instance('claude', 'claude', '.claude'),
        claude2: instance('claude2', 'claude', '.claude-account2'),
      },
    })
    commands = []
    signedOut = new Set()
    deps = {
      host: {
        homeDir: home,
        platform: 'linux',
        pathDirs: [],
        pathSeparator: ':',
      },
      ledger: new UsageLedger({ homeDir: home }),
      run: vi.fn(async (command, options) => {
        commands.push(command.join(' '))
        const dir = options.env.CLAUDE_CONFIG_DIR ?? ''
        if (command[1] === 'auth') return output('{"loggedIn": false}')
        return signedOut.has(dir)
          ? output('{"num_turns":0,"result":"Total cost: $0"}')
          : output(claudeUsage)
      }),
    }
  })
  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  })

  async function collect(...flags: string[]) {
    const lines: string[] = []
    const code = await commandUsage(
      deps.host,
      { log: (line) => lines.push(line) },
      ['collect', ...flags],
      { usage: deps, readFleet: async () => null }
    )
    return { code, text: lines.join('\n') }
  }

  it('reports one result per account and records the readings', async () => {
    const { code, text } = await collect('--json')

    expect(code).toBe(0)
    expect(JSON.parse(text).accounts).toEqual([
      expect.objectContaining({
        account: 'claude',
        harness: 'claude',
        status: 'read',
        error: null,
      }),
      expect.objectContaining({ account: 'claude2', status: 'read' }),
    ])
    expect((await deps.ledger.cached()).length).toBeGreaterThan(0)
  })

  it('runs only reads that start no model turn', async () => {
    signedOut.add(join(home, '.claude-account2'))

    const { code, text } = await collect('--json')

    expect(code).toBe(0)
    expect(JSON.parse(text).accounts[1]).toMatchObject({
      account: 'claude2',
      status: 'failed',
      error: 'Signed out. Sign in to this account again.',
    })
    expect([...new Set(commands)].sort()).toEqual([
      'claude -p /usage --output-format json',
      'claude auth status',
    ])
  })

  it('exits non-zero when no account could be read', async () => {
    deps.run = vi.fn(async () => output('', 1))

    const { code, text } = await collect('--json')

    expect(code).toBe(1)
    expect(
      JSON.parse(text).accounts.map((row: { status: string }) => row.status)
    ).toEqual(['failed', 'failed'])
  })

  it('reads only the named account', async () => {
    const { code, text } = await collect('--account', 'claude2')

    expect(code).toBe(0)
    expect(text).toBe('claude2: ok')
    expect(commands).toHaveLength(1)
  })

  it('says so when no account has that name', async () => {
    const { code, text } = await collect('--account', 'nobody', '--json')

    expect(code).toBe(1)
    expect(JSON.parse(text)).toMatchObject({
      accounts: [],
      error: 'No account named nobody is installed on this machine.',
    })
    expect(commands).toEqual([])
  })

  it('records what it read when the time runs out', async () => {
    const deadline = new AbortController()
    deps.run = vi.fn(async (_command, options) => {
      if (!options.env.CLAUDE_CONFIG_DIR?.endsWith('account2')) {
        setTimeout(() => deadline.abort(), 20)
        return output(claudeUsage)
      }
      await new Promise((resolve) =>
        options.signal!.addEventListener('abort', resolve, { once: true })
      )
      return { ...output('', 1), timedOut: true }
    })

    const { snapshot } = await collectUsageSnapshot(deps, {
      record: true,
      onDemand: true,
      parallel: 2,
      deadline: deadline.signal,
    })

    expect(
      snapshot.accounts.map((row) => [row.account, row.status, row.notRead])
    ).toEqual([
      ['claude', 'read', null],
      ['claude2', 'paused', 'out-of-time'],
    ])
    expect((await deps.ledger.cached()).length).toBeGreaterThan(0)
  })

  it('rejects an unknown flag', async () => {
    const { code, text } = await collect('--refresh')

    expect(code).toBe(2)
    expect(text).toContain('usage collect')
  })
})

describe('the request limit of a collection', () => {
  const hang: typeof fetch = async (_input, init) =>
    new Promise((_resolve, reject) =>
      init!.signal!.addEventListener('abort', () =>
        reject(init!.signal!.reason)
      )
    )

  it('cuts a slow request and then skips the API', async () => {
    const fetcher = vi.fn(hang)
    const api = cappedFetch({
      fetcher,
      timeoutMs: 10,
      stopAfterFailure: true,
    })

    await expect(api.fetch('http://api.test/fleet')).rejects.toThrow()
    await expect(api.fetch('http://api.test/usage')).rejects.toThrow(
      'did not answer'
    )
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(api.failed()).toBe(true)
  })

  it('keeps trying a provider after one of its requests fails', async () => {
    const fetcher = vi.fn(hang)
    const provider = cappedFetch({ fetcher, timeoutMs: 10 })

    await expect(provider.fetch('http://provider.test/a')).rejects.toThrow()
    await expect(provider.fetch('http://provider.test/b')).rejects.toThrow()
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})
