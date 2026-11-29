import { describe, expect, it } from 'vitest'

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'

import {
  interpretListing,
  probeMcpLoading,
  probeMcpLoadingAccounts,
} from './mcp-loading.js'
import type { HostEnvironment } from '../env.js'

describe('interpretListing', () => {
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
      '876-projects  /root/.local/bin/876-projects-mcp  -  -  -  enabled  Unsupported',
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

describe('probeMcpLoading', () => {
  const env = {
    homeDir: '/nonexistent-home',
    pathDirs: ['/bin', '/usr/bin'],
    platform: 'linux',
  } as unknown as HostEnvironment
  it('asks the harness itself', async () => {
    const result = await probeMcpLoading(env, 'opencode', {}, async () => ({
      ok: true,
      output: 'No MCP servers configured',
    }))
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
