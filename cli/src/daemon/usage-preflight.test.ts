import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UsageLedger, bucketStatus, normalizeLedgerRow, type LedgerRow } from './usage-ledger.js'
import { runUsageStep, type UsageStepDeps } from './usage-preflight.js'
import { ProbeBudget, localProbeLock } from './usage-probe.js'
import { runPreflight } from './preflight.js'
import type { LaunchProfileEntry } from './profiles.js'

function reading(overrides: Partial<LedgerRow> = {}): LedgerRow {
  return normalizeLedgerRow({ harnessKey: 'agy', accountRef: 'agy2', bucket: 'claude', windowKind: 'weekly', windowMinutes: 10080, scopeModel: null, state: 'exhausted', provenance: 'reported', usedPercent: 100, resetsAt: 10000, observedAt: 1000, ...overrides })
}
const candidate = (account: string, model = 'claude-sonnet-5-5-high') => ({ name: account, profile: { harness: 'agy', account, model } as LaunchProfileEntry })

describe('usage preflight and ledger', () => {
  let home: string
  let deps: UsageStepDeps
  beforeEach(async () => {
    vi.clearAllMocks()
    home = await mkdtemp(join(tmpdir(), '876-usage-test-'))
    deps = {
      host: { homeDir: home, platform: 'linux', pathDirs: [], pathSeparator: ':' },
      now: 2000, ledger: new UsageLedger({ homeDir: home }),
      budget: new ProbeBudget(join(home, 'budget.json')), lock: localProbeLock(home),
      run: vi.fn(), reader: vi.fn(async () => null), probe: vi.fn(async () => ({ kind: 'budget-spent' as const })),
    }
  })
  afterEach(async () => { await rm(home, { recursive: true, force: true }) })

  it('skips exhausted accounts without reading or probing and names the selected account', async () => {
    await deps.ledger.record([reading(), reading({ accountRef: 'agy3' }), reading({ harnessKey: 'claude', accountRef: 'claude2', state: 'available', usedPercent: 41, observedAt: 1900 })])
    const chosen = { name: 'native', profile: { harness: 'claude', account: 'claude2', model: 'claude-sonnet-5-5' } as LaunchProfileEntry }
    expect(await runUsageStep({ candidates: [candidate('agy2'), candidate('agy3'), chosen] }, deps)).toMatchObject({ ok: true, chosen, chose: 'chose claude2 (agy* claude exhausted)' })
    expect(deps.reader).not.toHaveBeenCalled()
    expect(deps.probe).not.toHaveBeenCalled()
  })

  it('derives presumed availability after a passed reset with no reader or probe', async () => {
    await deps.ledger.record([reading({ resetsAt: 1999 })])
    const rows = await deps.ledger.read()
    expect(bucketStatus(rows, { harnessKey: 'agy', accountRef: 'agy2', bucket: 'claude' }, 2000)).toMatchObject({ state: 'presumed-available', provenance: 'inferred', settled: true })
    expect(await runUsageStep({ candidates: [candidate('agy2')] }, deps)).toMatchObject({ ok: true, unverified: false })
    expect(deps.probe).not.toHaveBeenCalled()
  })

  it('does not presume availability when an unknown reset just becomes stale', () => {
    expect(bucketStatus([reading({ resetsAt: null, observedAt: 100 })], { harnessKey: 'agy', accountRef: 'agy2', bucket: 'claude' }, 2000)).toMatchObject({ state: 'unknown', settled: false })
  })

  it('blocks until the last exhausted window resets', () => {
    expect(bucketStatus([reading({ windowKind: 'five_hour', resetsAt: 1999 }), reading({ resetsAt: 9000 })], { harnessKey: 'agy', accountRef: 'agy2', bucket: 'claude' }, 2000)).toMatchObject({ state: 'exhausted', resetsAt: 9000 })
  })

  it('asks the reader before the probe, writes its reading, and refuses an explicit target', async () => {
    vi.mocked(deps.reader!).mockResolvedValue([reading()])
    const result = await runUsageStep({ candidates: [candidate('agy2')] }, deps)
    expect(result).toMatchObject({ ok: false })
    if (result.ok) throw new Error('expected refusal')
    expect(result.message).toContain('876-no-quota: claude-sonnet-5-5-high')
    expect(result.message).toContain('agy2 (claude, weekly)  exhausted, resets')
    expect(deps.probe).not.toHaveBeenCalled()
    expect(await deps.ledger.read()).toEqual([reading()])
  })

  it('launches unverified when the probe budget is spent', async () => {
    expect(await runUsageStep({ candidates: [candidate('agy2')] }, deps)).toMatchObject({ ok: true, unverified: true })
    expect(deps.reader).toHaveBeenCalledTimes(1)
    expect(deps.probe).toHaveBeenCalledTimes(1)
    expect(deps.run).not.toHaveBeenCalled()
  })

  it('runs for T3 before its early return and refuses a known exhausted bucket', async () => {
    await deps.ledger.record([reading()])
    const target = candidate('agy2')
    target.profile = { ...target.profile, runtime: 't3', environmentUrl: 'https://t3.example.test' }
    expect(await runPreflight({ profile: target.profile, env: deps.host, usage: { candidates: [target], deps } })).toMatchObject({ ok: false, code: 'no-quota' })
    expect(deps.reader).not.toHaveBeenCalled()
  })

  it('requires successful authCheck recovery before releasing an account-wide suspension', async () => {
    deps.suspendedRoutes = [{ harnessKey: 'agy', accountRef: 'agy2', bucket: null, model: null, reason: 'auth', status: 'suspended', resetAt: null }] as UsageStepDeps['suspendedRoutes']
    expect(await runUsageStep({ candidates: [candidate('agy2')] }, deps)).toMatchObject({ ok: false })
    deps.recoverAuth = vi.fn(async () => true)
    expect(await runUsageStep({ candidates: [candidate('agy2')] }, deps)).toMatchObject({ ok: true })
    expect(deps.recoverAuth).toHaveBeenCalledTimes(1)
  })

  it('persists reader auth failures across restarts and never probes the signed-out account', async () => {
    vi.mocked(deps.reader!).mockResolvedValue({ auth: 'UNAUTHENTICATED: please login' })
    expect(await runUsageStep({ candidates: [candidate('agy2')] }, deps)).toMatchObject({ ok: false, reason: 'auth' })
    deps.ledger = new UsageLedger({ homeDir: home })
    vi.mocked(deps.reader!).mockClear()
    expect(await runUsageStep({ candidates: [candidate('agy2', 'gemini-4-argon-high')] }, deps)).toMatchObject({ ok: false, reason: 'auth' })
    expect(deps.reader).not.toHaveBeenCalled()
    expect(deps.probe).not.toHaveBeenCalled()
    expect(await deps.ledger.routes()).toEqual([expect.objectContaining({ accountRef: 'agy2', model: null, bucket: null, resetAt: null, reason: 'auth' })])
  })

  it('shares readings across machines, caches API reads for 30s and retries an offline outbox', async () => {
    const remote: LedgerRow[] = []
    let milliseconds = 0
    let online = false
    const writeRemote = vi.fn(async (rows: LedgerRow[]) => { if (!online) return false; remote.push(...rows); return true })
    const first = new UsageLedger({ homeDir: home, writeRemote })
    await first.record([reading()])
    expect(remote).toEqual([])
    online = true
    await first.read()
    const readRemote = vi.fn(async () => remote)
    const second = new UsageLedger({ homeDir: join(home, 'second'), readRemote, now: () => milliseconds })
    expect(await second.read()).toEqual([reading()])
    await second.read()
    expect(readRemote).toHaveBeenCalledTimes(1)
    milliseconds = 30000
    await second.read()
    expect(readRemote).toHaveBeenCalledTimes(2)
    expect(writeRemote).toHaveBeenCalledTimes(2)
  })

  it('reads T3 usage windows through the narrow t3Source seam when configured', async () => {
    await mkdir(join(home, '.876'), { recursive: true })
    await writeFile(
      join(home, '.876', 'accounts.json'),
      JSON.stringify({
        accounts: {
          claude2: {
            accountKey: 'claude2',
            label: 'Claude 2',
            providerKey: 'anthropic',
            kind: 'subscription',
            providerAccountId: 'acct-uuid-2',
          },
        },
        instances: {
          't3-claude2': {
            id: 't3-claude2',
            harness: 'claude',
            accountKey: 'claude2',
            t3InstanceId: 't3_inst_claude2',
            confidence: 'high',
          },
        },
      })
    )
    const t3Source = {
      readWindows: vi.fn(async () => [
        {
          t3InstanceId: 't3_inst_claude2',
          harnessKey: 'claude',
          bucket: 'claude',
          windowKind: 'five_hour',
          windowMinutes: 300,
          scope: 'account',
          rawId: 't3_win_1',
          unit: 'percent',
          used: 100,
          limit: 100,
          state: 'exhausted' as const,
          resetsAt: 9000,
          observedAt: 1900,
        },
      ]),
    }
    const target = {
      name: 't3-claude',
      profile: {
        harness: 'claude',
        account: 'claude2',
        model: 'claude-sonnet-5-5',
        runtime: 't3',
        environmentUrl: 'https://t3.example.test',
      } as LaunchProfileEntry,
    }
    const res = await runUsageStep(
      { candidates: [target] },
      { ...deps, reader: undefined, t3Source }
    )
    expect(t3Source.readWindows).toHaveBeenCalledWith({
      t3InstanceId: 't3_inst_claude2',
      harnessKey: 'claude',
    })
    expect(res).toMatchObject({ ok: false, reason: 'quota' })
  })
})
