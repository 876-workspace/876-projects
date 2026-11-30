import { describe, expect, it } from 'vitest'

import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'

import {
  findHermesCli,
  hermesWrapperTarget,
  interpretListing,
  probeMcpLoading,
  probeMcpLoadingAccounts,
  runListing,
} from './mcp-loading.js'
import type { HostEnvironment } from '../env.js'

/** Real output captured on hz-main (2026-11-29). */
const fixture = (name: string) =>
  readFile(
    join(import.meta.dirname, '__fixtures__', 'mcp-loading', name),
    'utf8'
  )

describe('interpretListing', () => {
  it('loads the real opencode `mcp list` row with its check mark', async () => {
    const output = await fixture('opencode-mcp-list.txt')
    expect(interpretListing(output, '876-projects')).toEqual({
      state: 'loaded',
      reason: '✓ 876-projects  connected',
    })
  })
  it('reports a pending opencode row as still starting', async () => {
    expect(
      interpretListing(
        await fixture('opencode-mcp-list-pending.txt'),
        '876-projects'
      )
    ).toEqual({
      state: 'unverified',
      reason: 'still starting: ○ 876-projects  pending',
    })
  })
  it('reports a failed opencode row, and never matches a longer server name', () => {
    expect(
      interpretListing('✗ 876-projects  failed', '876-projects').state
    ).toBe('not-loaded')
    expect(
      interpretListing('✓ 876-projects-dev  connected', '876-projects')
    ).toEqual({
      state: 'not-loaded',
      reason: '876-projects is not in its list',
    })
  })
  it('loads a connected claude entry', () => {
    expect(
      interpretListing(
        'x: y - √ Connected\n876-projects: /bin/mcp  - √ Connected',
        '876-projects'
      ).state
    ).toBe('loaded')
  })
  it('loads an enabled codex/agy/command-code row', () => {
    for (const row of [
      '876-projects  /home/user/.local/bin/876-projects-mcp  -  -  -  enabled  Unsupported',
      '  876-projects  stdio  user     -     enabled',
    ])
      expect(interpretListing(row, '876-projects').state).toBe('loaded')
  })
  it('reports opencode with no servers as not loaded', () => {
    expect(
      interpretListing('No MCP servers configured', '876-projects')
    ).toEqual({ state: 'not-loaded', reason: 'harness reports no MCP servers' })
  })
  it('reports a missing, unauthenticated or disabled entry as not loaded', () => {
    expect(
      interpretListing('other: x - √ Connected', '876-projects').state
    ).toBe('not-loaded')
    expect(
      interpretListing(
        '876-projects: x - ! Needs authentication',
        '876-projects'
      ).state
    ).toBe('not-loaded')
    expect(
      interpretListing('876-projects  stdio  disabled', '876-projects').state
    ).toBe('not-loaded')
  })
  it('uses the harness server name (grok)', () => {
    expect(
      interpretListing('  projects876: /bin/mcp', 'projects876').state
    ).toBe('loaded')
  })
})

describe('hermesWrapperTarget', () => {
  it('reads the program the real wrappers exec', async () => {
    expect(hermesWrapperTarget(await fixture('hermes-agent-wrapper.sh'))).toBe(
      '/usr/local/lib/hermes-agent/.hermes/bin/hermes'
    )
    // Running that wrapper on hz-main fails exactly there: the install is gone.
    expect(await fixture('hermes-agent-help.txt')).toContain(
      'exec: /usr/local/lib/hermes-agent/.hermes/bin/hermes: not found'
    )
    expect(hermesWrapperTarget('\x7fELF binary')).toBeNull()
  })
})

describe('probeMcpLoading', () => {
  const env = {
    homeDir: '/nonexistent-home',
    pathDirs: ['/bin', '/usr/bin'],
    platform: 'linux',
  } as unknown as HostEnvironment
  it('asks the harness itself', async () => {
    const result = await probeMcpLoading(
      env,
      'opencode',
      {},
      async () => ({ ok: true, output: 'No MCP servers configured' }),
      async () => {}
    )
    // opencode is not installed in CI; accept either answer path.
    expect(['not-loaded', 'unverified']).toContain(result.state)
  })
  it('has no probe for a harness without a listing command', async () => {
    expect((await probeMcpLoading(env, 'cline', {})).state).toBe('unverified')
  })
})

describe('probeMcpLoadingAccounts with faked harness commands', () => {
  const dirs: string[] = []
  afterEach(async () => {
    for (const dir of dirs.splice(0))
      await rm(dir, { recursive: true, force: true })
  })
  async function fake(names: string[]): Promise<HostEnvironment> {
    const homeDir = await mkdtemp(join(tmpdir(), 'mcp-loading-'))
    dirs.push(homeDir)
    const bin = join(homeDir, 'bin')
    await mkdir(bin)
    for (const name of names)
      await writeFile(join(bin, name), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
    return {
      homeDir,
      pathDirs: [bin],
      platform: 'linux',
      pathSeparator: ':',
    } as HostEnvironment
  }

  it('asks the hermes CLI, never the hermes-agent runner', async () => {
    const calls: string[][] = []
    const run = async (command: string, args: string[]) => {
      calls.push([command.split('/').pop()!, ...args])
      return { ok: true, output: '  876-projects  stdio  enabled' }
    }
    const only = await fake(['hermes-agent'])
    const [none] = await probeMcpLoadingAccounts(only, 'hermes', {}, run)
    expect(none!.state).toBe('unverified')
    expect(calls).toEqual([])
    const both = await fake(['hermes-agent', 'hermes'])
    const [answer] = await probeMcpLoadingAccounts(both, 'hermes', {}, run)
    expect(answer!.state).toBe('loaded')
    expect(calls).toEqual([['hermes', 'mcp', 'list']])
  })

  it('finds the hermes CLI behind the real hermes-agent wrapper', async () => {
    const env = await fake([])
    const real = join(env.homeDir, 'hermes-home', '.hermes', 'bin')
    await mkdir(real, { recursive: true })
    const wrapper = (await fixture('hermes-agent-wrapper.sh')).replace(
      '/usr/local/lib/hermes-agent/.hermes/bin',
      real
    )
    await writeFile(join(env.pathDirs[0]!, 'hermes-agent'), wrapper, {
      mode: 0o755,
    })
    expect(await findHermesCli(env)).toEqual({
      reason: `hermes-agent runs ${join(real, 'hermes')}, but the hermes CLI ${join(real, 'hermes')} is missing`,
    })
    await writeFile(join(real, 'hermes'), '#!/bin/sh\nexit 0\n', {
      mode: 0o755,
    })
    const calls: string[][] = []
    const [answer] = await probeMcpLoadingAccounts(
      env,
      'hermes',
      {},
      async (command, args) => {
        calls.push([command, ...args])
        return { ok: true, output: '  876-projects  stdio  enabled' }
      }
    )
    expect(answer!.state).toBe('loaded')
    expect(calls).toEqual([[join(real, 'hermes'), 'mcp', 'list']])
  })

  it('names the missing install behind the hermes-acp wrapper as the reason', async () => {
    const env = await fake([])
    await writeFile(
      join(env.pathDirs[0]!, 'hermes-acp'),
      await fixture('hermes-acp-wrapper.sh'),
      { mode: 0o755 }
    )
    const [answer] = await probeMcpLoadingAccounts(env, 'hermes', {})
    expect(answer).toEqual({
      account: 'hermes',
      state: 'unverified',
      reason:
        'hermes-acp runs /usr/local/lib/hermes-agent/.hermes/bin/hermes-acp, but the hermes CLI /usr/local/lib/hermes-agent/.hermes/bin/hermes is missing',
    })
  })

  it('asks opencode from home and again until its server has started', async () => {
    const env = await fake(['opencode'])
    const outputs = await Promise.all(
      [
        'opencode-mcp-list-cold.txt',
        'opencode-mcp-list-pending.txt',
        'opencode-mcp-list.txt',
      ].map(fixture)
    )
    const cwds: (string | undefined)[] = []
    const pauses: number[] = []
    const [answer] = await probeMcpLoadingAccounts(
      env,
      'opencode',
      {},
      async (_command, _args, _env, cwd) => {
        cwds.push(cwd)
        return { ok: true, output: outputs[cwds.length - 1]! }
      },
      async (ms) => {
        pauses.push(ms)
      }
    )
    expect(answer).toEqual({
      account: 'opencode',
      state: 'loaded',
      reason: '✓ 876-projects  connected',
    })
    expect(cwds).toEqual([env.homeDir, env.homeDir, env.homeDir])
    expect(pauses).toEqual([2000, 2000])
  })

  it('stops asking opencode after four answers that never settle', async () => {
    const env = await fake(['opencode'])
    let calls = 0
    const [answer] = await probeMcpLoadingAccounts(
      env,
      'opencode',
      {},
      async () => {
        calls += 1
        return { ok: true, output: 'No MCP servers configured' }
      },
      async () => {}
    )
    expect(calls).toBe(4)
    expect(answer!.reason).toBe('harness reports no MCP servers')
  })

  it('reports an opencode config it rejects (opencode 1.18 reading a v2 file) as not loaded, without asking again', async () => {
    const env = await fake(['opencode'])
    let calls = 0
    const output = await fixture('opencode-1.18-mcp-list-invalid-config.txt')
    const [answer] = await probeMcpLoadingAccounts(
      env,
      'opencode',
      {},
      async () => {
        calls += 1
        return { ok: false, output }
      },
      async () => {}
    )
    expect(calls).toBe(1)
    expect(answer).toMatchObject({
      state: 'not-loaded',
      reason:
        'listing failed: Error: Configuration is invalid at /root/.config/opencode/opencode.json',
    })
  })

  it('reports a failing listing command as not loaded', async () => {
    const env = await fake(['hermes'])
    const [answer] = await probeMcpLoadingAccounts(
      env,
      'hermes',
      {},
      async () => ({
        ok: false,
        output: 'boom\n',
      })
    )
    expect(answer).toMatchObject({ state: 'not-loaded', account: 'hermes' })
    expect(answer!.reason).toContain('listing failed: boom')
  })

  it('answers separately for the second Claude account', async () => {
    const env = await fake(['claude'])
    await mkdir(join(env.homeDir, '.claude-account2'))
    const run = async (
      _c: string,
      _a: string[],
      e: Record<string, string | undefined>
    ) =>
      e.CLAUDE_CONFIG_DIR
        ? { ok: true, output: '876-projects: x - ! Needs authentication' }
        : { ok: true, output: '876-projects: x - √ Connected' }
    const answers = await probeMcpLoadingAccounts(env, 'claude', {}, run)
    expect(answers.map((a) => [a.account, a.state])).toEqual([
      ['claude', 'loaded'],
      ['claude2', 'not-loaded'],
    ])
    expect((await probeMcpLoading(env, 'claude', {}, run)).reason).toMatch(
      /^claude2: /
    )
  })

  it('reports harnesses without a listing command as unverified', async () => {
    const env = await fake(['cline', 'cursor-agent', 'copilot'])
    for (const id of ['cline', 'cursor', 'copilot'] as const) {
      const [answer] = await probeMcpLoadingAccounts(env, id, {})
      expect(answer!.state).toBe('unverified')
    }
  })
})

describe('listing deadline', () => {
  const dirs: string[] = []
  afterEach(async () => {
    for (const dir of dirs.splice(0))
      await rm(dir, { recursive: true, force: true })
  })

  it('settles at the deadline even when a grandchild keeps the output open', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mcp-listing-'))
    dirs.push(dir)
    const shim = join(dir, 'harness')
    // A shim that leaves a background child holding stdout, like the pnpm
    // and npm wrappers around harness CLIs.
    await writeFile(shim, '#!/bin/sh\nsleep 30 &\nsleep 30\n', { mode: 0o755 })
    const started = Date.now()
    const result = await runListing(shim, ['mcp', 'list'], {}, undefined, 300)
    expect(result).toMatchObject({ ok: false, timedOut: true })
    expect(Date.now() - started).toBeLessThan(3000)
  })

  it('reports a listing that timed out as unverified, without retrying', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'mcp-listing-'))
    dirs.push(homeDir)
    const bin = join(homeDir, 'bin')
    await mkdir(bin)
    await writeFile(join(bin, 'opencode'), '#!/bin/sh\nexit 0\n', {
      mode: 0o755,
    })
    const env = {
      homeDir,
      pathDirs: [bin],
      platform: 'linux',
      pathSeparator: ':',
    } as HostEnvironment
    let calls = 0
    const [answer] = await probeMcpLoadingAccounts(
      env,
      'opencode',
      {},
      async () => {
        calls += 1
        return { ok: false, output: '', timedOut: true }
      },
      async () => {}
    )
    expect(answer).toMatchObject({ state: 'unverified' })
    expect(answer!.reason).toContain('did not answer within')
    expect(calls).toBe(1)
  })
})
