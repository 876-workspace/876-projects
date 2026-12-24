import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { KeepAliveSettings } from '@876/projects/accounts'

import { createBucketMap } from './buckets.js'
import {
  bucketReading,
  buildPingCommand,
  createKeepAliveRunner,
  decideByPolicy,
  decideKeepAlive,
  dueScheduleSlot,
  keepAliveStatus,
  pickPingModel,
  readKeepAliveFile,
  runKeepAliveTick,
  type BucketReading,
  type KeepAliveAccount,
  type KeepAliveDeps,
  type PingRecord,
} from './keepalive.js'
import { normalizeLedgerRow, type LedgerRow } from './usage-ledger.js'

const NOW = 1_000_000
const H = 3600

const reading = (over: Partial<BucketReading> = {}): BucketReading => ({
  usedPercent: 10,
  resetsAt: NOW + 2 * H,
  observedAt: NOW - 60,
  exhausted: false,
  dropped: false,
  ...over,
})
const ping = (over: Partial<PingRecord> = {}): PingRecord => ({
  at: NOW - 6 * H,
  account: 'ref1',
  bucket: 'claude',
  model: 'm',
  outcome: 'ok',
  pong: true,
  ...over,
})
const decide = (over: Partial<Parameters<typeof decideKeepAlive>[0]> = {}) =>
  decideKeepAlive({
    reading: reading(),
    accountReadAt: NOW - 60,
    pings: [],
    now: NOW,
    ...over,
  })

describe('decideKeepAlive', () => {
  it('skips a running window', () => {
    expect(decide()).toEqual({ action: 'skip', reason: 'window running' })
  })
  it('pings when the reading shows no window', () => {
    expect(decide({ reading: null })).toMatchObject({
      action: 'ping',
      reason: 'no window running',
    })
    expect(decide({ reading: reading({ resetsAt: NOW - 10 }) }).action).toBe(
      'ping'
    )
    expect(decide({ reading: reading({ dropped: true }) }).action).toBe('ping')
  })
  it('does not take a sliding idle reset for a running window', () => {
    const idle = reading({
      usedPercent: 0,
      observedAt: NOW - 60,
      resetsAt: NOW - 60 + 5 * H,
    })
    expect(decide({ reading: idle }).action).toBe('ping')
    expect(decide({ reading: { ...idle, usedPercent: 3 } }).action).toBe('skip')
  })
  it('reads first when the reading is older than 30 minutes, then pings without one', () => {
    const stale = { reading: null, accountReadAt: NOW - 31 * 60 }
    expect(decide(stale)).toMatchObject({ action: 'read-first' })
    expect(decide({ ...stale, afterRead: true })).toMatchObject({
      action: 'ping',
      reason: 'no fresh reading',
    })
    expect(decide({ reading: null, accountReadAt: null }).action).toBe(
      'read-first'
    )
  })
  it('allows one ping per 5 hours while no fresh reading exists', () => {
    const stale = {
      reading: null,
      accountReadAt: NOW - 31 * 60,
      afterRead: true,
    }
    expect(
      decide({ ...stale, pings: [ping({ at: NOW - 2 * H })] }).action
    ).toBe('skip')
    expect(
      decide({
        ...stale,
        pings: [ping({ at: NOW - 2 * H, outcome: 'failed', pong: false })],
      }).action
    ).toBe('ping')
    expect(
      decide({ ...stale, pings: [ping({ at: NOW - 5 * H - 1 })] }).action
    ).toBe('ping')
  })
  it('keeps pings 15 minutes apart and at most 3 per 4 hours', () => {
    const idle = { reading: null }
    expect(
      decide({ ...idle, pings: [ping({ at: NOW - 14 * 60 })] })
    ).toMatchObject({ action: 'skip' })
    expect(
      decide({ ...idle, pings: [ping({ at: NOW - 16 * 60 })] }).action
    ).toBe('ping')
    const three = [1, 2, 3].map((n) => ping({ at: NOW - n * H - 1000 }))
    expect(decide({ ...idle, pings: three })).toMatchObject({
      action: 'skip',
      reason: expect.stringContaining('3 pings'),
    })
    expect(
      decide({
        ...idle,
        pings: [...three.slice(0, 2), ping({ at: NOW - 4.5 * H })],
      }).action
    ).toBe('ping')
  })
  it('skips an exhausted bucket until its reset', () => {
    expect(decide({ reading: reading({ exhausted: true }) }).action).toBe(
      'skip'
    )
    const spent = ping({
      at: NOW - 20 * 60,
      outcome: 'quota-exhausted',
      pong: false,
      until: NOW + H,
    })
    expect(decide({ reading: null, pings: [spent] })).toMatchObject({
      action: 'skip',
      reason: expect.stringContaining('quota'),
    })
    expect(
      decide({ reading: null, pings: [{ ...spent, until: NOW - 1 }] }).action
    ).toBe('ping')
  })
})

describe('bucketReading', () => {
  const row = (over: Partial<LedgerRow>): LedgerRow =>
    normalizeLedgerRow({
      harnessKey: 'claude',
      accountRef: 'ref1',
      bucket: 'claude',
      windowKind: 'five_hour',
      windowMinutes: 300,
      scopeModel: null,
      state: 'available',
      provenance: 'reported',
      usedPercent: 5,
      resetsAt: NOW + H,
      observedAt: NOW - 30,
      ...over,
    })
  const scope = {
    harnessKey: 'claude',
    accountRef: 'ref1',
    bucket: 'claude',
    model: 'claude-haiku-5-5',
  }
  it('picks the bucket five-hour window and flags a dropped one', () => {
    const rows = [
      row({}),
      row({ windowKind: 'weekly', usedPercent: 50 }),
      row({ bucket: 'other' }),
    ]
    expect(bucketReading(rows, scope, NOW).reading).toMatchObject({
      usedPercent: 5,
      resetsAt: NOW + H,
      dropped: false,
    })
    const later = row({ windowKind: 'weekly', observedAt: NOW - 5 })
    expect(
      bucketReading([row({ observedAt: NOW - 200 }), later], scope, NOW).reading
        ?.dropped
    ).toBe(true)
  })
  it('ignores per-model windows of other models and other accounts', () => {
    const rows = [
      row({ scopeModel: 'opus', state: 'exhausted', usedPercent: 100 }),
      row({ accountRef: 'ref2' }),
    ]
    expect(bucketReading(rows, scope, NOW)).toEqual({
      reading: null,
      accountReadAt: NOW - 30,
    })
  })
  it('marks an exhausted window until its reset', () => {
    const rows = [
      row({
        windowKind: 'weekly',
        state: 'exhausted',
        usedPercent: 100,
        resetsAt: NOW + H,
      }),
    ]
    expect(bucketReading(rows, scope, NOW).reading?.exhausted).toBe(true)
    expect(
      bucketReading(rows, scope, NOW + 2 * H).reading?.exhausted ?? false
    ).toBe(false)
  })
})

describe('buildPingCommand', () => {
  const account = {
    binary: 'bin',
    env: { HOME: '/h', CLAUDE_CONFIG_DIR: '/c' },
    workDir: '/state/work',
  }
  it('builds the Claude ping with no tools, MCP or hooks', () => {
    const built = buildPingCommand('claude', account, {
      model: 'claude-haiku-5-5',
      effort: 'low',
    })
    expect(built.command).toEqual([
      'bin',
      '--safe-mode',
      '--strict-mcp-config',
      '--tools',
      '',
      '--system-prompt',
      'Reply with exactly: pong',
      '-p',
      'ping',
      '--model',
      'claude-haiku-5-5',
      '--effort',
      'low',
      '--output-format',
      'json',
    ])
    expect(built).toMatchObject({ cwd: '/state/work', timeoutMs: 120_000 })
    expect(built.env).toMatchObject({
      CLAUDE_CONFIG_DIR: '/c',
      DISABLE_AUTOUPDATER: '1',
    })
  })
  it('builds the Codex ping read-only with low effort', () => {
    const built = buildPingCommand(
      'codex',
      { ...account, env: { CODEX_HOME: '/x' } },
      { model: 'gpt-6-luna', effort: 'low' }
    )
    expect(built.command.slice(0, 2)).toEqual(['bin', 'exec'])
    expect(built.command).toEqual(
      expect.arrayContaining([
        '--skip-git-repo-check',
        '--ephemeral',
        '-m',
        'gpt-6-luna',
        '-s',
        'read-only',
        'model_reasoning_effort="low"',
      ])
    )
    expect(built.command.at(-1)).toBe('ping')
    expect(built.env).toEqual({ CODEX_HOME: '/x' })
  })
  it('builds the agy ping with the account home, and without the agent on retry', () => {
    const built = buildPingCommand('agy', account, {
      model: 'gemini-4-hydrogen-low',
    })
    expect(built.command).toEqual([
      'bin',
      '-p',
      'ping',
      '--model',
      'gemini-4-hydrogen-low',
      '--agent',
      'ping',
      '--print-timeout',
      '100s',
      '--output-format',
      'json',
    ])
    expect(built.env.HOME).toBe('/h')
    expect(
      buildPingCommand('agy', account, { model: 'm' }, { withoutAgent: true })
        .command
    ).not.toContain('--agent')
  })
  it('passes no effort the setting does not name', () => {
    expect(
      buildPingCommand('claude', account, { model: 'm' }).command
    ).not.toContain('--effort')
    expect(
      buildPingCommand('codex', account, { model: 'm' }).command.join(' ')
    ).not.toContain('model_reasoning_effort')
  })
  it('refuses a harness without a ping', () => {
    expect(() =>
      buildPingCommand('opencode', account, { model: 'm' })
    ).toThrow()
  })
})

describe('runKeepAliveTick', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), '876-keepalive-'))
  })
  afterEach(() => rm(dir, { recursive: true, force: true }))

  const account = (over: Partial<KeepAliveAccount> = {}): KeepAliveAccount => ({
    name: 'claude',
    harness: 'claude',
    accountRef: 'ref1',
    display: 'claude max',
    status: 'active',
    env: { CLAUDE_CONFIG_DIR: '/c' },
    route: {
      harness: 'claude',
      model: 'haiku',
    } as KeepAliveAccount['route'],
    ...over,
  })
  const setting = (
    over: Partial<KeepAliveSettings> = {}
  ): KeepAliveSettings => ({
    enabled: true,
    policy: 'after-reset',
    model: 'claude-haiku-5-5',
    effort: 'low',
    schedule: [],
    ...over,
  })
  const settingsFor =
    (entries: Record<string, KeepAliveSettings>) => async () =>
      new Map(Object.entries(entries))
  const make = (
    over: Partial<KeepAliveDeps> = {},
    accounts: KeepAliveAccount[] = [account()]
  ) => {
    const run = vi.fn<KeepAliveDeps['run']>().mockResolvedValue({
      exitCode: 0,
      stdout: '{"result":"pong"}',
      stderr: '',
      timedOut: false,
    })
    const readAccount = vi.fn().mockResolvedValue(undefined)
    const deps: KeepAliveDeps = {
      now: () => NOW,
      stateDir: dir,
      buckets: createBucketMap(),
      preferences: async () => ({ allowed: true, enabled: true }),
      accounts: async () => accounts,
      lease: async (refs) => new Set(refs),
      readLedger: async () => [],
      settings: async () =>
        new Map(accounts.map((entry) => [entry.accountRef, setting()])),
      readAccount,
      offeredModels: async () => [
        'claude-haiku-5-5',
        'gpt-6-luna',
        'gemini-4-hydrogen-low',
        'claude-sonnet-5-5-low',
      ],
      run,
      ...over,
    }
    return { deps, run, readAccount }
  }
  const fresh = (
    accountRef: string,
    harnessKey: string,
    bucket: string,
    over: Partial<LedgerRow> = {}
  ) =>
    normalizeLedgerRow({
      harnessKey,
      accountRef,
      bucket,
      windowKind: 'five_hour',
      windowMinutes: 300,
      scopeModel: null,
      state: 'available',
      provenance: 'reported',
      usedPercent: 0,
      resetsAt: NOW - 100,
      observedAt: NOW - 20,
      ...over,
    })

  it.each([
    ['organization does not allow it', { allowed: false, enabled: true }],
    ['the person has not turned it on', { allowed: true, enabled: false }],
  ])('does nothing when %s', async (_name, prefs) => {
    const { deps, run, readAccount } = make({ preferences: async () => prefs })
    const result = await runKeepAliveTick(deps)
    expect(result).toEqual({ enabled: false, entries: [] })
    expect(run).not.toHaveBeenCalled()
    expect(readAccount).not.toHaveBeenCalled()
  })

  it('reads before pinging on a stale ledger, pings once and records it', async () => {
    const { deps, run, readAccount } = make({
      readLedger: async () => [
        fresh('ref1', 'claude', 'claude', { observedAt: NOW - 3600 }),
      ],
    })
    const result = await runKeepAliveTick(deps)
    expect(readAccount).toHaveBeenCalled()
    expect(run).toHaveBeenCalledTimes(1)
    expect(run.mock.calls[0]![0]).toContain('claude-haiku-5-5')
    expect(run.mock.calls[0]![1].cwd).toBe(join(dir, 'keepalive-work'))
    expect(result.entries).toEqual([
      expect.objectContaining({ bucket: 'claude', outcome: 'ok' }),
    ])
    const stored = (await readKeepAliveFile(dir)).pings['ref1|claude']
    expect(stored).toEqual([
      expect.objectContaining({
        at: NOW,
        model: 'claude-haiku-5-5',
        outcome: 'ok',
        pong: true,
      }),
    ])
    expect(
      JSON.parse(await readFile(join(dir, 'keepalive.json'), 'utf8')).pings
    ).toBeDefined()
    // A second tick right after does not ping again.
    await runKeepAliveTick(deps)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('pings only leased accounts', async () => {
    const { deps, run } = make(
      {
        lease: async () => new Set(['ref1']),
        readLedger: async () => [
          fresh('ref1', 'claude', 'claude'),
          fresh('ref2', 'claude', 'claude'),
        ],
      },
      [account(), account({ name: 'claude2', accountRef: 'ref2' })]
    )
    await runKeepAliveTick(deps)
    expect(run).toHaveBeenCalledTimes(1)
    expect((await readKeepAliveFile(dir)).pings).toHaveProperty(['ref1|claude'])
    expect((await readKeepAliveFile(dir)).pings).not.toHaveProperty([
      'ref2|claude',
    ])
  })

  it('skips the ping when the collection lease cannot be checked', async () => {
    const { deps, run } = make({ lease: async () => null })
    const result = await runKeepAliveTick(deps)
    expect(result.entries[0]?.decision.reason).toBe('account lease unavailable')
    expect(run).not.toHaveBeenCalled()
  })

  it('skips disabled, suspended and exhausted accounts', async () => {
    const { deps, run } = make({ readLedger: async () => [] }, [
      account({ status: 'disabled' }),
      account({ accountRef: 'r2', status: 'suspended' }),
      account({ accountRef: 'r3', status: 'exhausted' }),
    ])
    await runKeepAliveTick(deps)
    expect(run).not.toHaveBeenCalled()
  })

  it('pings the setting model in its bucket, and skips a model that is not offered', async () => {
    const agy = account({
      name: 'agy2',
      harness: 'agy',
      accountRef: 'ref9',
      env: { HOME: '/h2' },
    })
    const ledger = [
      fresh('ref9', 'agy', 'gemini'),
      fresh('ref9', 'agy', 'claude'),
    ]
    const settings = settingsFor({
      ref9: setting({ model: 'claude-sonnet-5-5-low', effort: null }),
    })
    const one = make({ readLedger: async () => ledger, settings }, [agy])
    const result = await runKeepAliveTick(one.deps)
    expect(one.run).toHaveBeenCalledTimes(1)
    expect(one.run.mock.calls[0]![0]).toContain('claude-sonnet-5-5-low')
    expect(result.entries.map((entry) => entry.bucket)).toEqual(['claude'])

    for (const [offered, reason] of [
      [
        ['gemini-4-hydrogen-low'],
        'ping model claude-sonnet-5-5-low not offered, nor any model in its bucket',
      ],
      [
        null,
        'offered models could not be listed; the account may be signed out',
      ],
    ] as const) {
      const none = make(
        {
          readLedger: async () => ledger,
          settings,
          offeredModels: async () => (offered ? [...offered] : null),
        },
        [agy]
      )
      const skipped = await runKeepAliveTick({
        ...none.deps,
        now: () => NOW + H,
      })
      expect(none.run).not.toHaveBeenCalled()
      expect(skipped.entries[0]?.decision.reason).toBe(reason)
    }
  })

  it('pings the lowest-effort offered model in the bucket when the setting model is not offered', async () => {
    const agy = account({
      name: 'agy2',
      harness: 'agy',
      accountRef: 'ref9',
      env: { HOME: '/h2' },
    })
    const { deps, run } = make(
      {
        readLedger: async () => [fresh('ref9', 'agy', 'gemini')],
        settings: settingsFor({
          ref9: setting({ model: 'gemini-4-hydrogen-low', effort: null }),
        }),
        offeredModels: async () => [
          'claude-sonnet-5-5-low',
          'gemini-4-neon-high',
          'gemini-4-neon-low',
          'gemini-3.8-flash-medium',
        ],
      },
      [agy]
    )
    const result = await runKeepAliveTick(deps)
    expect(run).toHaveBeenCalledTimes(1)
    expect(run.mock.calls[0]![0]).toContain('gemini-4-neon-low')
    expect(result.entries[0]).toMatchObject({ bucket: 'gemini', outcome: 'ok' })
    expect(
      pickPingModel('gemini-4-hydrogen-low', ['claude-opus-5-5-low'], 'agy', createBucketMap())
    ).toBeNull()
  })

  it('logs a lasting skip once per change of state', async () => {
    const logs: string[] = []
    let offered: string[] | null = null
    const { deps } = make({
      readLedger: async () => [fresh('ref1', 'claude', 'claude')],
      offeredModels: async () => offered,
      log: (line) => logs.push(line),
    })
    const notices = new Map<string, string>()
    for (let tick = 0; tick < 3; tick++)
      await runKeepAliveTick({ ...deps, now: () => NOW + tick * H }, { notices })
    const unlisted = (line: string) => line.includes('could not be listed')
    expect(logs.filter(unlisted)).toHaveLength(1)

    offered = ['claude-haiku-5-5']
    await runKeepAliveTick({ ...deps, now: () => NOW + 4 * H }, { notices })
    offered = null
    await runKeepAliveTick({ ...deps, now: () => NOW + 5 * H }, { notices })
    expect(logs.filter(unlisted)).toHaveLength(2)
  })

  it('logs an exhausted account once and pings it again after it recovers', async () => {
    const logs: string[] = []
    const notices = new Map<string, string>()
    const exhausted = make({ log: (line) => logs.push(line) }, [
      account({ status: 'exhausted' }),
    ])
    await runKeepAliveTick(exhausted.deps, { notices })
    await runKeepAliveTick(exhausted.deps, { notices })
    expect(logs).toEqual(['Keep-alive: claude max: account exhausted, skipped'])
    expect(exhausted.run).not.toHaveBeenCalled()
  })

  it('stops pinging a signed-out account until the usage reader reads it again', async () => {
    const { appendPing } = await import('./keepalive.js')
    await appendPing(dir, {
      at: NOW - 2 * H,
      account: 'ref1',
      bucket: 'claude',
      harness: 'claude',
      model: 'claude-haiku-5-5',
      outcome: 'auth-required',
      pong: false,
    })
    const logs: string[] = []
    const notices = new Map<string, string>()
    let ledger = [fresh('ref1', 'claude', 'claude', { observedAt: NOW - 3 * H })]
    const { deps, run } = make({
      readLedger: async () => ledger,
      log: (line) => logs.push(line),
    })
    const first = await runKeepAliveTick(deps, { notices })
    await runKeepAliveTick(deps, { notices })
    expect(first.entries[0]?.decision.reason).toBe(
      'signed out since the last ping; sign in again'
    )
    expect(logs.filter((line) => line.includes('signed out'))).toHaveLength(1)
    expect(run).not.toHaveBeenCalled()

    ledger = [fresh('ref1', 'claude', 'claude')]
    await runKeepAliveTick(deps, { notices })
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('skips an account with no model set, never using the suggested one', async () => {
    const { deps, run, readAccount } = make({ settings: async () => new Map() })
    const result = await runKeepAliveTick(deps)
    expect(result.entries[0]?.decision).toEqual({
      action: 'skip',
      reason: 'no keep-alive model set',
    })
    expect(run).not.toHaveBeenCalled()
    expect(readAccount).not.toHaveBeenCalled()
    expect((await keepAliveStatus(deps))[0]).toMatchObject({
      model: null,
      decision: { reason: 'no keep-alive model set' },
    })
  })

  it('skips an account with keep-alive off, or settings it cannot read', async () => {
    for (const settings of [
      settingsFor({ ref1: setting({ enabled: false }) }),
      async () => null,
    ]) {
      const { deps, run } = make({ settings })
      await runKeepAliveTick(deps)
      expect(run).not.toHaveBeenCalled()
    }
  })

  it('pings after a reset under the after-reset policy', async () => {
    const { deps, run } = make({
      readLedger: async () => [fresh('ref1', 'claude', 'claude')],
    })
    await runKeepAliveTick(deps)
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('pings at a listed local time only, once, and only with the window closed', async () => {
    const at = (seconds: number) =>
      new Date(seconds * 1000).toTimeString().slice(0, 5)
    const slot = NOW - (NOW % 60) - 10 * 60
    const settings = settingsFor({
      ref1: setting({ policy: 'schedule', schedule: [at(slot)] }),
    })
    const ledger = async () => [fresh('ref1', 'claude', 'claude')]
    expect(dueScheduleSlot([at(slot)], NOW)).toBe(slot)
    expect(dueScheduleSlot([at(NOW + H)], NOW)).toBeNull()

    const early = make({
      settings: settingsFor({
        ref1: setting({ policy: 'schedule', schedule: [at(NOW + H)] }),
      }),
      readLedger: ledger,
    })
    const waiting = await runKeepAliveTick(early.deps)
    expect(early.run).not.toHaveBeenCalled()
    expect(waiting.nextScheduledAt).toBeGreaterThan(NOW)

    const running = make({
      settings,
      readLedger: async () => [
        fresh('ref1', 'claude', 'claude', {
          usedPercent: 4,
          resetsAt: NOW + H,
        }),
      ],
    })
    expect(
      (await runKeepAliveTick(running.deps)).entries[0]?.decision.reason
    ).toBe('window running')

    const due = make({ settings, readLedger: ledger })
    await runKeepAliveTick(due.deps)
    expect(
      (await runKeepAliveTick({ ...due.deps, now: () => NOW + 20 * 60 }))
        .entries[0]?.decision.reason
    ).toBe('scheduled time already pinged')
    expect(due.run).toHaveBeenCalledTimes(1)
  })

  it('pings under before-work only for a waiting launch with the window closed', async () => {
    const settings = settingsFor({ ref1: setting({ policy: 'before-work' }) })
    const { deps, run } = make({
      settings,
      readLedger: async () => [fresh('ref1', 'claude', 'claude')],
    })
    expect((await runKeepAliveTick(deps)).entries[0]?.decision.reason).toBe(
      'no launch waiting'
    )
    await runKeepAliveTick(deps, { waitingAccountRef: 'other' })
    expect(run).not.toHaveBeenCalled()
    const runner = createKeepAliveRunner(async () => deps, { now: () => NOW })
    await Promise.all([
      runner.launchWaiting('ref1'),
      runner.launchWaiting('ref1'),
    ])
    expect(run).toHaveBeenCalledTimes(1)
    runner.stop()
    expect(
      decideByPolicy({
        reading: reading(),
        accountReadAt: NOW - 60,
        pings: [],
        now: NOW,
        settings: { policy: 'before-work', schedule: [] },
        launchWaiting: true,
      }).reason
    ).toBe('window running')
  })

  it.each([
    ['organization', { allowed: false, enabled: true }],
    ['person', { allowed: true, enabled: false }],
  ])(
    'keeps a waiting launch behind the %s preference',
    async (_name, prefs) => {
      const { deps, run } = make({
        preferences: async () => prefs,
        settings: settingsFor({ ref1: setting({ policy: 'before-work' }) }),
      })
      await runKeepAliveTick(deps, { waitingAccountRef: 'ref1' })
      expect(run).not.toHaveBeenCalled()
    }
  )

  it('records the quota change on the ping when the next reading shows it', async () => {
    let rows = [fresh('ref1', 'claude', 'claude')]
    const { deps } = make({ readLedger: async () => rows })
    await runKeepAliveTick(deps)
    expect(
      (await readKeepAliveFile(dir)).pings['ref1|claude']![0]!.change
    ).toBeUndefined()
    rows = [
      fresh('ref1', 'claude', 'claude', {
        usedPercent: 2,
        resetsAt: NOW + 5 * H,
        observedAt: NOW + 60,
      }),
    ]
    await runKeepAliveTick({
      ...deps,
      now: () => NOW + 120,
      settings: settingsFor({ ref1: setting({ enabled: false, model: null }) }),
    })
    expect(
      (await readKeepAliveFile(dir)).pings['ref1|claude']![0]!.change
    ).toEqual({
      usedPercentBefore: 0,
      usedPercentAfter: 2,
      resetsAt: NOW + 5 * H,
      observedAt: NOW + 60,
    })
  })

  it('marks a quota-exhausted ping and does not retry before its reset', async () => {
    const { deps, run } = make({
      readLedger: async () => [fresh('ref1', 'claude', 'claude')],
    })
    run.mockResolvedValue({
      exitCode: 1,
      stdout: '',
      stderr: "You've hit your session limit · resets 3am",
      timedOut: false,
    })
    const result = await runKeepAliveTick(deps)
    expect(result.entries[0]?.outcome).toBe('quota-exhausted')
    const [record] = (await readKeepAliveFile(dir)).pings['ref1|claude']!
    expect(record).toMatchObject({ outcome: 'quota-exhausted', pong: false })
    expect(record!.until).toBeGreaterThan(NOW)
    await runKeepAliveTick({ ...deps, now: () => NOW + 20 * 60 })
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('keeps the last 50 pings per account and bucket', async () => {
    const { appendPing } = await import('./keepalive.js')
    for (let i = 0; i < 55; i++)
      await appendPing(dir, ping({ at: i, account: 'ref1', bucket: 'claude' }))
    const list = (await readKeepAliveFile(dir)).pings['ref1|claude']!
    expect(list).toHaveLength(50)
    expect(list[0]!.at).toBe(5)
  })

  it('reports status without pinging', async () => {
    const { deps, run } = make({
      readLedger: async () => [
        fresh('ref1', 'claude', 'claude', {
          usedPercent: 4,
          resetsAt: NOW + H,
        }),
      ],
    })
    const rows = await keepAliveStatus(deps)
    expect(rows).toEqual([
      expect.objectContaining({
        account: 'claude max',
        bucket: 'claude',
        decision: { action: 'skip', reason: 'window running' },
        lastPing: null,
      }),
    ])
    expect(run).not.toHaveBeenCalled()
  })
})
