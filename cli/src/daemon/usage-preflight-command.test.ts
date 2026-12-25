import { mkdtemp, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { commandUsage } from './usage-command.js'
import type { FleetStatus } from '@876/projects'
import { buildRouteHealthScopeKey } from '@876/projects/route-health'
import { installScope } from './account-refusal.js'
import { readInstallRoutes, resolveRouteAccount } from './accounts.js'
import { UsageLedger, normalizeLedgerRow } from './usage-ledger.js'
import { spawnRunner } from './usage-collector.js'
import { writeInstalls } from './test-installs.js'
import type { UsageStepDeps } from './usage-preflight.js'
import { profileEnvironment } from './usage-snapshot.js'

describe('usage commands', () => {
  let home: string
  let deps: UsageStepDeps
  const out = { log: vi.fn() }
  beforeEach(async () => {
    vi.clearAllMocks()
    home = await mkdtemp(join(tmpdir(), '876-usage-command-'))
    deps = {
      host: {
        homeDir: home,
        pathDirs: [],
        platform: 'linux',
        pathSeparator: ':',
      },
      now: 1000,
      ledger: new UsageLedger({ homeDir: home }),
      run: vi.fn(),
    }
  })
  afterEach(async () => {
    await rm(home, { recursive: true, force: true })
  })

  it('returns the fleet context with the default usage snapshot', async () => {
    const fleet: FleetStatus = {
      object: 'fleet',
      accounts: [],
      machines: [],
      suspendedRoutes: [],
      protectedRules: [],
    }
    expect(
      await commandUsage(deps.host, out, ['snapshot', '--json'], {
        readFleet: async () => fleet,
        now: 1000,
      })
    ).toBe(0)
    expect(JSON.parse(out.log.mock.lastCall![0])).toMatchObject({
      fleetContext: {
        generatedAt: '1970-01-01T00:16:40.000Z',
        accounts: [],
        machines: [],
      },
    })
  })

  it('publishes recovery from an explicit refresh after an authenticated local read', async () => {
    await writeInstalls(deps.host, {
      profiles: {
        agy: {
          harness: 'agy',
          account: 'agy1',
          model: 'gemini',
          env: { HOME: home },
        },
      },
    })
    const route = (await readInstallRoutes(deps.host.homeDir)).agy!
    const env = profileEnvironment(route, home)
    const resolved = await resolveRouteAccount(
      deps.host,
      { ...route, env },
      { readOnly: true }
    )
    const install = installScope(undefined, route.harness, env, home)
    const writeRouteRemote = vi.fn(async () => true)
    deps.ledger = new UsageLedger({ homeDir: home, writeRouteRemote })
    const readFleet = vi.fn(
      async () =>
        ({
          suspendedRoutes: [
            {
              id: 'route_1',
              scopeKey: buildRouteHealthScopeKey({
                harnessKey: 'agy',
                accountRef: resolved.accountRef,
                model: null,
                bucket: install,
              }),
              harnessKey: 'agy',
              accountRef: resolved.accountRef,
              model: null,
              bucket: install,
              status: 'suspended',
              reason: 'auth',
              detail: 'Not logged in',
              resetAt: null,
              observedByExecutionId: 'agex_old',
              observedAt: 900,
              createdAt: 900,
              updatedAt: 900,
            },
          ],
        }) as FleetStatus
    )
    const reader = vi.fn(async () => ({ status: 'read' as const, rows: [] }))
    const options = { usage: { ...deps, reader }, readFleet, now: 1000 }

    expect(
      await commandUsage(
        deps.host,
        out,
        ['snapshot', '--local', '--json'],
        options
      )
    ).toBe(0)
    expect(writeRouteRemote).not.toHaveBeenCalled()
    expect(readFleet).not.toHaveBeenCalled()

    expect(
      await commandUsage(
        deps.host,
        out,
        ['snapshot', '--refresh', '--json'],
        options
      )
    ).toBe(0)
    expect(readFleet).toHaveBeenCalledOnce()
    expect(writeRouteRemote).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        accountRef: resolved.accountRef,
        bucket: install,
        status: 'healthy',
        observedAt: 1000,
        observedByExecutionId: null,
      })
    )
  })

  it('records a fresh exhausted reading as advisory during usage check', async () => {
    const fresh = normalizeLedgerRow({
      harnessKey: 'agy',
      accountRef: 'agy',
      bucket: 'claude',
      windowKind: 'weekly',
      windowMinutes: 10080,
      scopeModel: null,
      state: 'exhausted',
      provenance: 'reported',
      usedPercent: 100,
      observedAt: 1000,
      resetsAt: 9000,
    })
    const reader = vi.fn(async () => ({
      status: 'read' as const,
      rows: [fresh],
    }))
    expect(
      await commandUsage(
        deps.host,
        out,
        [
          'check',
          '--harness',
          'agy',
          '--account',
          'agy',
          '--model',
          'claude-sonnet-5-5-high',
        ],
        {
          usage: { ...deps, reader },
          now: 1000,
          probes: { listModels: async () => ['claude-sonnet-5-5-high'] },
        }
      )
    ).toBe(0)
    expect(reader).toHaveBeenCalledTimes(1)
    expect(out.log).toHaveBeenCalledWith(
      expect.stringContaining('agy (claude) was recorded exhausted')
    )
    expect(await deps.ledger.cached()).toEqual([fresh])
  })

  it('snapshots each account with a turn-free command and dates cached readings after a timeout', async () => {
    await writeInstalls(deps.host, {
      profiles: {
        agy: {
          harness: 'agy',
          account: 'agy2',
          model: 'claude-sonnet-5-5-high',
          env: { HOME: '/agy2' },
        },
        gemini: {
          harness: 'agy',
          account: 'agy2',
          model: 'gemini-4-argon-high',
          env: { HOME: '/agy2' },
        },
        claude: {
          harness: 'claude',
          account: 'claude2',
          model: 'sonnet',
          env: { CLAUDE_CONFIG_DIR: '/claude2' },
        },
        codex: {
          harness: 'codex',
          account: 'codex2',
          model: 'gpt-5.4',
          env: { CODEX_HOME: '/codex2' },
        },
      },
    })
    const cached = normalizeLedgerRow({
      harnessKey: 'claude',
      accountRef: 'claude2',
      bucket: 'claude',
      windowKind: 'weekly',
      windowMinutes: 10080,
      scopeModel: null,
      state: 'exhausted',
      provenance: 'reported',
      usedPercent: 100,
      observedAt: 99,
      resetsAt: 999,
    })
    await deps.ledger.record([cached])
    const run = vi.fn<typeof deps.run>(async (command) => {
      const harness = command[0]
      const stdout =
        harness === 'agy'
          ? JSON.stringify({
              command: {
                data: {
                  groups: [
                    {
                      name: 'Claude and GPT',
                      buckets: [{ remaining_fraction: 0.06, window: 'weekly' }],
                    },
                  ],
                },
              },
            })
          : harness === 'codex'
            ? JSON.stringify({
                id: 2,
                result: {
                  rateLimits: {
                    primary: {
                      usedPercent: 12,
                      windowDurationMins: 300,
                      resetsAt: 2000,
                    },
                  },
                },
              })
            : ''
      return {
        exitCode: harness === 'claude' ? null : 0,
        stdout,
        stderr: '',
        timedOut: harness === 'claude',
      }
    })
    expect(
      await commandUsage(deps.host, out, ['snapshot', '--json'], {
        usage: { ...deps, run },
        now: 1000,
      })
    ).toBe(0)
    expect(run.mock.calls).toEqual([
      [
        ['agy', '-p', '/usage', '--output-format', 'json'],
        expect.objectContaining({ timeoutMs: 15000, env: { HOME: '/agy2' } }),
      ],
      [
        ['claude', '-p', '/usage', '--output-format', 'json'],
        expect.objectContaining({
          timeoutMs: 45000,
          env: { CLAUDE_CONFIG_DIR: '/claude2', HOME: deps.host.homeDir },
        }),
      ],
      [
        ['codex', 'app-server', '--listen', 'stdio://'],
        expect.objectContaining({
          timeoutMs: 20000,
          env: { CODEX_HOME: '/codex2', HOME: deps.host.homeDir },
          stdin: expect.stringContaining('account/rateLimits/read'),
        }),
      ],
    ])
    expect(JSON.parse(out.log.mock.lastCall![0])).toMatchObject({
      generatedAt: '1970-01-01T00:16:40.000Z',
      accounts: [
        {
          account: 'agy2',
          status: 'read',
          observedAt: 1000,
          stale: false,
        },
        {
          account: 'claude2',
          status: 'failed',
          authentication: 'unknown',
          collectorHealth: 'failing',
          quota: 'unknown',
          freshness: 'stale',
          observedAt: 99,
          ageSeconds: 901,
          stale: true,
          windows: [{ state: 'needs-verification', stale: true }],
        },
        {
          account: 'codex2',
          status: 'read',
          observedAt: 1000,
          windows: [{ usedPercent: 12, stale: false }],
        },
      ],
    })
    // A plain view records what it read and marks what it could not.
    expect(await deps.ledger.cached()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          accountRef: 'claude2',
          observedAt: 99,
          unreadableReason: 'reader-failed',
        }),
        expect.objectContaining({ accountRef: 'agy2', observedAt: 1000 }),
        expect.objectContaining({ accountRef: 'codex2', observedAt: 1000 }),
      ])
    )
  })

  it('reads out-of-date accounts before the merged view and shows a failure beside the account', async () => {
    await writeInstalls(deps.host, {
      profiles: {
        fresh: {
          harness: 'agy',
          account: 'agy1',
          model: 'gemini',
          env: { HOME: join(home, 'one') },
        },
        broken: {
          harness: 'claude',
          account: 'claude2',
          model: 'sonnet',
          env: { CLAUDE_CONFIG_DIR: '/claude2' },
        },
      },
    })
    const reading = normalizeLedgerRow({
      harnessKey: 'agy',
      accountRef: 'agy1',
      bucket: 'gemini',
      windowKind: 'weekly',
      windowMinutes: 10080,
      scopeModel: null,
      state: 'available',
      provenance: 'reported',
      usedPercent: 10,
      resetsAt: 90_000,
      observedAt: 900,
    })
    const spent = {
      ...reading,
      harnessKey: 'claude',
      accountRef: 'claude2',
      bucket: 'claude',
      state: 'exhausted' as const,
      usedPercent: 100,
      observedAt: 10,
    }
    await deps.ledger.record([reading, spent])
    const reader = vi.fn(async () => ({
      status: 'failed' as const,
      message: 'boom',
    }))
    const account = (
      label: string,
      harnessKey: string,
      row: typeof reading
    ) => ({
      accountRef: label,
      label,
      providerKey: harnessKey,
      status: 'active',
      stale: false,
      installs: [{ harnessKey }],
      machines: [],
      windows: [row],
      readiness: null,
    })
    const readFleet = vi.fn(
      async () =>
        ({
          object: 'fleet',
          machines: [],
          suspendedRoutes: [],
          protectedRules: [],
          accounts: [
            account('agy1', 'agy', reading),
            account('claude2', 'claude', {
              ...spent,
              unreadableReason: 'reader-failed',
              unreadableAt: 1000,
            } as typeof reading),
          ],
        }) as unknown as FleetStatus
    )

    expect(
      await commandUsage(deps.host, out, [], {
        usage: { ...deps, reader },
        readFleet,
        now: 1000,
      })
    ).toBe(0)

    expect(reader.mock.calls).toEqual([
      [expect.objectContaining({ accountRef: 'claude2' }), expect.anything()],
    ])
    expect(readFleet).toHaveBeenCalledTimes(2)
    const text = out.log.mock.lastCall![0] as string
    expect(text).toContain(
      'claude2 (claude): exhausted, collector failing, reader-failed on this machine: boom'
    )
    expect(text).toContain(
      'error reader-failed (1970-01-01T00:16:40.000Z); old reading 100% used, 17m old, spent until its reset'
    )
  })

  it('shows how one reader runs, with environment names and no values', async () => {
    await writeInstalls(deps.host, {
      profiles: {
        claude2: {
          harness: 'claude',
          account: 'claude2',
          model: 'sonnet',
          env: { CLAUDE_CONFIG_DIR: '/secret/claude2' },
        },
      },
    })
    const run = vi.fn<typeof deps.run>(async () => ({
      exitCode: 1,
      stdout: '',
      stderr: 'API Error: token=abcdef123456 failed',
      timedOut: false,
    }))

    expect(
      await commandUsage(
        deps.host,
        out,
        ['check', '--harness', 'claude', '--account', 'claude2', '--verbose'],
        {
          usage: { ...deps, run },
          now: 1000,
        }
      )
    ).toBe(1)

    const text = out.log.mock.calls.map(([line]) => line).join('\n')
    expect(text).toContain(
      'argv: ["claude","-p","/usage","--output-format","json"]'
    )
    expect(text).toContain(`cwd: ${process.cwd()}`)
    expect(text).toContain('env set by the install: CLAUDE_CONFIG_DIR, HOME')
    expect(text).toMatch(/exit: 1 · \d+ ms · timed out: no · spawn error: none/)
    expect(text).toContain('result: failed (exit code 1)')
    expect(text).not.toContain('/secret/claude2')
    expect(text).not.toContain('abcdef123456')
    expect(await deps.ledger.cached()).toEqual([])
  })

  it('classifies a captured Codex exit tail on stdin', async () => {
    const now = Date.parse('2026-11-14T23:00:00Z') / 1000
    expect(
      await commandUsage(
        deps.host,
        out,
        [
          'classify',
          '--harness',
          'codex',
          '--account',
          'codex',
          '--model',
          'gpt-6.1-sol',
          '--observed-at',
          String(now),
        ],
        {
          usage: deps,
          stdin: async () =>
            "You've hit your usage limit. Try again at Nov 15th 2:08 AM.",
        }
      )
    ).toBe(0)
    expect(JSON.parse(out.log.mock.calls[0]![0])).toMatchObject({
      class: 'quota',
      bucket: 'codex',
      windowKind: 'five_hour',
    })
    expect(await deps.ledger.read()).toEqual([
      expect.objectContaining({
        harnessKey: 'codex',
        accountRef: 'codex',
        state: 'exhausted',
        provenance: 'error',
        resetsAt: expect.any(Number),
      }),
    ])
  })

  it('classifies onto the resolved salted accountRef when the account is configured', async () => {
    const { mkdir, writeFile } = await import('node:fs/promises')
    const { computeAccountRef } = await import('@876/projects/agent-daemon')
    await mkdir(join(home, '.876'), { recursive: true })
    await writeFile(
      join(home, '.876', 'machine-credential.json'),
      JSON.stringify({
        machineId: 'hz1',
        credential: 'cred-1',
        accountRefSalt: 'salt-classify',
      })
    )
    await writeFile(
      join(home, '.876', 'accounts.json'),
      JSON.stringify({
        accounts: {
          codex: {
            accountKey: 'codex',
            label: 'Codex Work',
            providerKey: 'openai',
            kind: 'subscription',
            providerAccountId: 'org-codex-cls',
          },
        },
        instances: {},
      })
    )
    const now = Date.parse('2026-11-14T23:00:00Z') / 1000
    expect(
      await commandUsage(
        deps.host,
        out,
        [
          'classify',
          '--harness',
          'codex',
          '--account',
          'codex',
          '--model',
          'gpt-6.1-sol',
          '--observed-at',
          String(now),
        ],
        {
          usage: deps,
          stdin: async () =>
            "You've hit your usage limit. Try again at Nov 15th 2:08 AM.",
        }
      )
    ).toBe(0)
    const expectedRef = computeAccountRef({
      salt: 'salt-classify',
      providerKey: 'openai',
      identity: 'org-codex-cls',
    })
    expect(await deps.ledger.read()).toEqual([
      expect.objectContaining({
        harnessKey: 'codex',
        accountRef: expectedRef,
        state: 'exhausted',
        provenance: 'error',
      }),
    ])
  })

  it('shows the cache without invoking a model', async () => {
    expect(await commandUsage(deps.host, out, ['show'], { usage: deps })).toBe(
      0
    )
    expect(out.log).toHaveBeenCalledWith('[]')
    expect(deps.run).not.toHaveBeenCalled()
  })

  it('shows a warning on usage check for an unknown model and never suspends the account on usage classify for a model rejection', async () => {
    const checkCode = await commandUsage(
      deps.host,
      out,
      [
        'check',
        '--harness',
        'codex',
        '--account',
        'codex',
        '--model',
        'gpt-6.9-unreleased',
      ],
      {
        usage: deps,
        now: 1000,
        probes: { listModels: async () => ['gpt-6.1-sol'] },
      }
    )
    expect(checkCode).toBe(0)
    expect(out.log).toHaveBeenLastCalledWith(
      expect.stringContaining(
        'Warning: model "gpt-6.9-unreleased" is not in the known models for codex'
      )
    )

    out.log.mockClear()
    const classifyCode = await commandUsage(
      deps.host,
      out,
      [
        'classify',
        '--harness',
        'codex',
        '--account',
        'codex',
        '--model',
        'gpt-6.9-unreleased',
        '--observed-at',
        '1000',
      ],
      {
        usage: deps,
        stdin: async () =>
          'ERROR: {"type":"error","status":400,"error":{"message":"The model is not supported when using Codex with a ChatGPT account.","code":"model_not_found"}}',
      }
    )
    expect(classifyCode).toBe(0)
    expect(JSON.parse(out.log.mock.calls[0]![0])).toEqual({
      class: 'model',
      evidence:
        'The model is not supported when using Codex with a ChatGPT account.',
    })
    expect(await deps.ledger.read()).toEqual([])
    expect(await deps.ledger.routes()).toEqual([])
  })

  it.runIf(process.env.EIGHT76_USAGE_LIVE_CHECKS === '1')(
    'manual turn-free account checks reuse the ledger on the second call',
    async () => {
      const liveHome = process.env.EIGHT76_USAGE_LIVE_HOME?.trim() || homedir()
      const host = {
        ...deps.host,
        homeDir: liveHome,
        pathDirs: (process.env.PATH ?? '').split(':'),
      }
      const run = vi.fn(spawnRunner(host))
      const usage = {
        ...deps,
        host,
        run,
        reader: undefined,
        probe: vi.fn(async () => {
          throw new Error('A paid probe is forbidden in this check')
        }),
      }
      for (const [harness, account, accountHome, model] of [
        ['agy', 'agy', liveHome, 'claude-sonnet-5-5-high'],
        ['agy', 'agy2', join(liveHome, 'agy2-home'), 'claude-sonnet-5-5-high'],
        ['agy', 'agy3', join(liveHome, 'agy3-home'), 'claude-sonnet-5-5-high'],
        ['codex', 'codex', liveHome, 'gpt-6.1-sol'],
      ] as const) {
        const argv = [
          'check',
          '--harness',
          harness,
          '--account',
          account,
          '--model',
          model,
        ]
        const options = {
          usage,
          now: Math.floor(Date.now() / 1000),
          profile: { harness, account, model, env: { HOME: accountHome } },
        }
        const first = await commandUsage(host, out, argv, options)
        expect([0, 75]).toContain(first)
        const count = run.mock.calls.length
        expect(count).toBeGreaterThan(0)
        expect(await commandUsage(host, out, argv, options)).toBe(first)
        expect(run).toHaveBeenCalledTimes(count)
        const rows = (await usage.ledger.read()).filter(
          (row) => row.accountRef === account && row.harnessKey === harness
        )
        expect(rows.length).toBeGreaterThan(0)
        process.stdout.write(
          `${account}: exit=${first}, windows=${rows.map((row) => `${row.bucket}/${row.windowKind}=${row.state}`).join(',')}; second call reused ledger\n`
        )
      }
      expect(usage.probe).not.toHaveBeenCalled()
    },
    60000
  )
})
