import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { commandUsage } from './usage-command.js'
import { UsageLedger, normalizeLedgerRow } from './usage-ledger.js'
import { ProbeBudget, localProbeLock, spawnRunner } from './usage-probe.js'
import type { UsageStepDeps } from './usage-preflight.js'

describe('usage commands', () => {
  let home: string
  let deps: UsageStepDeps
  const out = { log: vi.fn() }
  beforeEach(async () => {
    vi.clearAllMocks()
    home = await mkdtemp(join(tmpdir(), '876-usage-command-'))
    deps = { host: { homeDir: home, pathDirs: [], platform: 'linux', pathSeparator: ':' }, now: 1000,
      ledger: new UsageLedger({ homeDir: home }), budget: new ProbeBudget(join(home, 'budget.json')),
      lock: localProbeLock(home), run: vi.fn(), reader: async () => null,
      probe: async () => ({ kind: 'budget-spent' }) }
  })
  afterEach(async () => { await rm(home, { recursive: true, force: true }) })

  it('checks a recorded exhaustion live and returns 0 when nothing refuses (PROJ-169)', async () => {
    await deps.ledger.record([{ harnessKey: 'agy', accountRef: 'agy', bucket: 'claude', windowKind: 'weekly', windowMinutes: 10080, scopeModel: null, state: 'exhausted', provenance: 'reported', usedPercent: 100, observedAt: 1000, resetsAt: 9000 }])
    const probe = vi.fn(async () => ({ kind: 'available' as const, rows: [] }))
    expect(await commandUsage(deps.host, out, ['check', '--harness', 'agy', '--account', 'agy', '--model', 'claude-sonnet-5-5-high'], { usage: { ...deps, probe }, now: 1000 })).toBe(0)
    expect(probe).toHaveBeenCalledTimes(1)
  })

  it('returns 75 with the refusal text when the live check refuses', async () => {
    const fresh = normalizeLedgerRow({ harnessKey: 'agy', accountRef: 'agy', bucket: 'claude', windowKind: 'weekly', windowMinutes: 10080, scopeModel: null, state: 'exhausted', provenance: 'probed', usedPercent: 100, observedAt: 1000, resetsAt: 9000 })
    const probe = vi.fn(async () => ({ kind: 'exhausted' as const, rows: [fresh], evidence: 'RESOURCE_EXHAUSTED (429)' }))
    expect(await commandUsage(deps.host, out, ['check', '--harness', 'agy', '--account', 'agy', '--model', 'claude-sonnet-5-5-high'], { usage: { ...deps, probe }, now: 1000 })).toBe(75)
    expect(out.log).toHaveBeenCalledWith(expect.stringContaining('876-no-quota: claude-sonnet-5-5-high'))
  })

  it('classifies a captured Codex exit tail on stdin', async () => {
    const now = Date.parse('2026-11-14T23:00:00Z') / 1000
    expect(await commandUsage(deps.host, out, ['classify', '--harness', 'codex', '--account', 'codex', '--model', 'gpt-6.1-sol', '--observed-at', String(now)], {
      usage: deps, stdin: async () => "You've hit your usage limit. Try again at Nov 15th 2:08 AM.",
    })).toBe(0)
    expect(JSON.parse(out.log.mock.calls[0]![0])).toMatchObject({ class: 'quota', bucket: 'codex', windowKind: 'five_hour' })
    expect(await deps.ledger.read()).toEqual([expect.objectContaining({ harnessKey: 'codex', accountRef: 'codex', state: 'exhausted', provenance: 'error', resetsAt: expect.any(Number) })])
  })

  it('classifies onto the resolved salted accountRef when the account is configured', async () => {
    const { mkdir, writeFile } = await import('node:fs/promises')
    const { computeAccountRef } = await import('@876/projects/agent-daemon')
    await mkdir(join(home, '.876'), { recursive: true })
    await writeFile(
      join(home, '.876', 'machine-credential.json'),
      JSON.stringify({ machineId: 'hz1', credential: 'cred-1', accountRefSalt: 'salt-classify' })
    )
    await writeFile(
      join(home, '.876', 'accounts.json'),
      JSON.stringify({
        accounts: {
          codex: { accountKey: 'codex', label: 'Codex Work', providerKey: 'openai', kind: 'subscription', providerAccountId: 'org-codex-cls' },
        },
        instances: {},
      })
    )
    const now = Date.parse('2026-11-14T23:00:00Z') / 1000
    expect(
      await commandUsage(deps.host, out, ['classify', '--harness', 'codex', '--account', 'codex', '--model', 'gpt-6.1-sol', '--observed-at', String(now)], {
        usage: deps, stdin: async () => "You've hit your usage limit. Try again at Nov 15th 2:08 AM.",
      })
    ).toBe(0)
    const expectedRef = computeAccountRef({ salt: 'salt-classify', providerKey: 'openai', identity: 'org-codex-cls' })
    expect(await deps.ledger.read()).toEqual([
      expect.objectContaining({ harnessKey: 'codex', accountRef: expectedRef, state: 'exhausted', provenance: 'error' }),
    ])
  })

  it('shows the cache without invoking a model', async () => {
    expect(await commandUsage(deps.host, out, ['show'], { usage: deps })).toBe(0)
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

  it.runIf(process.env.EIGHT76_USAGE_LIVE_CHECKS === '1')('manual turn-free account checks reuse the ledger on the second call', async () => {
    const host = { ...deps.host, homeDir: '/root', pathDirs: (process.env.PATH ?? '').split(':') }
    const run = vi.fn(spawnRunner(host))
    const usage = { ...deps, host, run, reader: undefined, probe: vi.fn(async () => { throw new Error('A paid probe is forbidden in this check') }) }
    for (const [harness, account, accountHome, model] of [
      ['agy', 'agy', '/root', 'claude-sonnet-5-5-high'],
      ['agy', 'agy2', '/root/agy2-home', 'claude-sonnet-5-5-high'],
      ['agy', 'agy3', '/root/agy3-home', 'claude-sonnet-5-5-high'],
      ['codex', 'codex', '/root', 'gpt-6.1-sol'],
    ] as const) {
      const argv = ['check', '--harness', harness, '--account', account, '--model', model]
      const options = { usage, now: Math.floor(Date.now() / 1000), profile: { harness, account, model, env: { HOME: accountHome } } }
      const first = await commandUsage(host, out, argv, options)
      expect([0, 75]).toContain(first)
      const count = run.mock.calls.length
      expect(count).toBeGreaterThan(0)
      expect(await commandUsage(host, out, argv, options)).toBe(first)
      expect(run).toHaveBeenCalledTimes(count)
      const rows = (await usage.ledger.read()).filter((row) => row.accountRef === account && row.harnessKey === harness)
      expect(rows.length).toBeGreaterThan(0)
      process.stdout.write(`${account}: exit=${first}, windows=${rows.map((row) => `${row.bucket}/${row.windowKind}=${row.state}`).join(',')}; second call reused ledger\n`)
    }
    expect(usage.probe).not.toHaveBeenCalled()
  }, 60000)
})
