import { describe, expect, it, vi } from 'vitest'

import { createBucketMap } from './buckets.js'
import {
  commandKeepAlive,
  readKeepAlivePreferences,
} from './keepalive-command.js'
import type { KeepAliveDeps } from './keepalive.js'

const host = {
  homeDir: '/h',
  pathDirs: [],
  platform: 'linux' as const,
  pathSeparator: ':',
}
const deps = (allowed: boolean): KeepAliveDeps => ({
  now: () => 1000,
  stateDir: '/nonexistent-keepalive',
  buckets: createBucketMap(),
  preferences: async () => ({ allowed, enabled: true }),
  accounts: async () => [
    {
      name: 'claude',
      harness: 'claude',
      accountRef: 'abcdef123456',
      display: 'claude max',
      status: 'active',
      env: {},
      profile: { harness: 'claude', model: 'haiku' } as never,
    },
  ],
  settings: async () =>
    new Map([
      [
        'abcdef123456',
        {
          enabled: true,
          policy: 'after-reset' as const,
          model: 'claude-haiku-5-5',
          effort: 'low',
          schedule: [],
        },
      ],
    ]),
  readLedger: async () => [],
  lease: async () => null,
  readAccount: vi.fn(),
  offeredModels: async () => ['claude-haiku-5-5'],
  run: vi.fn(),
})

describe('eight76 keepalive status', () => {
  it('prints the decision and the preferences, as text and JSON', async () => {
    const lines: string[] = []
    const out = { log: (m: string) => lines.push(m) }
    expect(
      await commandKeepAlive(host, out, ['status'], { keepAlive: deps(true) })
    ).toBe(0)
    expect(lines.join('\n')).toContain('Keep-alive on')
    expect(lines.join('\n')).toContain(
      'claude max [abcdef12] claude: read-first'
    )
    lines.length = 0
    await commandKeepAlive(host, out, ['status', '--json'], {
      keepAlive: deps(false),
    })
    const parsed = JSON.parse(lines[0]!)
    expect(parsed).toMatchObject({ allowed: false, enabled: true })
    expect(parsed.accounts[0]).toMatchObject({
      bucket: 'claude',
      decision: { action: 'read-first' },
      lastPing: null,
    })
  })
  it('says an account has no keep-alive model set', async () => {
    const lines: string[] = []
    await commandKeepAlive(
      host,
      { log: (m: string) => lines.push(m) },
      ['status'],
      {
        keepAlive: { ...deps(true), settings: async () => new Map() },
      }
    )
    expect(lines.join('\n')).toContain('skip · no keep-alive model set')
  })
  it('rejects other commands', async () => {
    const out = { log: vi.fn() }
    expect(await commandKeepAlive(host, out, ['start'])).toBe(2)
  })
})

describe('keep-alive preferences', () => {
  it('reads both values and fails closed', async () => {
    const list = vi.fn().mockResolvedValue({
      data: [
        { key: 'usage.keepAlive.allowed', value: true },
        { key: 'usage.keepAlive.enabled', value: true },
      ],
    })
    const projects = { preferences: { list } } as never
    expect(await readKeepAlivePreferences(projects, 'org', 'user')()).toEqual({
      allowed: true,
      enabled: true,
    })
    expect(list).toHaveBeenCalledWith(
      'org',
      {
        userId: 'user',
        keys: ['usage.keepAlive.allowed', 'usage.keepAlive.enabled'],
      },
      expect.anything()
    )
    list.mockResolvedValue({ error: {} })
    expect(await readKeepAlivePreferences(projects, 'org', 'user')()).toEqual({
      allowed: false,
      enabled: false,
    })
    expect(await readKeepAlivePreferences(undefined, 'org', 'user')()).toEqual({
      allowed: false,
      enabled: false,
    })
  })
})
