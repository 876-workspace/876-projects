import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UsageLedger, bucketStatus, normalizeLedgerRow, type LedgerRow } from './usage-ledger.js'
import { runUsageStep, type UsageStepDeps } from './usage-preflight.js'
import { collectUsageSnapshot } from './usage-snapshot.js'
import { formatEndNotice } from './notices.js'
import { classifyExit } from './classify.js'
import { runPreflight } from './preflight.js'
import type { LaunchProfileEntry } from './profiles.js'
import type { AgentRouteHealth } from '@876/projects/route-health'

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
      run: vi.fn(), reader: vi.fn(async () => ({ status: 'unsupported' as const })),
    }
  })
  afterEach(async () => { await rm(home, { recursive: true, force: true }) })


  it('orders eligible routes by available, unknown, then exhausted without running a harness', async () => {
    const exhausted = candidate('agy2')
    const unknown = candidate('agy3')
    const available = candidate('agy4')
    await deps.ledger.record([reading(), reading({ accountRef: 'agy4', state: 'available', usedPercent: 41, observedAt: 1900 })])
    expect(await runUsageStep({ candidates: [exhausted, unknown, available] }, deps)).toMatchObject({ chosen: available, warning: null })
    expect(await runUsageStep({ candidates: [exhausted, unknown] }, deps)).toMatchObject({ chosen: unknown, warning: null })
    expect(await runUsageStep({ candidates: [exhausted] }, deps)).toMatchObject({
      chosen: exhausted, warning: 'agy2 (claude) was recorded exhausted at 1970-01-01T00:16:40.000Z (stale), launching anyway',
    })
    expect(deps.run).not.toHaveBeenCalled()
    expect(deps.reader).not.toHaveBeenCalled()
  })

  it('keeps an exhausted first choice when all candidates have recorded exhaustion', async () => {
    await deps.ledger.record([reading(), reading({ accountRef: 'agy3' })])
    expect(await runUsageStep({ candidates: [candidate('agy2'), candidate('agy3')] }, deps)).toMatchObject({
      chosen: candidate('agy2'), warning: expect.stringContaining('launching anyway'),
    })
  })

  it('treats a passed reset as unknown', async () => {
    await deps.ledger.record([reading({ resetsAt: 1999 })])
    const rows = await deps.ledger.read()
    expect(bucketStatus(rows, { harnessKey: 'agy', accountRef: 'agy2', bucket: 'claude' }, 2000).state).toBe('unknown')
    expect(await runUsageStep({ candidates: [candidate('agy2')] }, deps)).toMatchObject({ chosen: candidate('agy2'), warning: null })
  })

  it('keeps independent windows and uses the last reset for overlapping exhaustion', () => {
    expect(bucketStatus([reading({ windowKind: 'five_hour', resetsAt: 1999 }), reading({ resetsAt: 9000 })], { harnessKey: 'agy', accountRef: 'agy2', bucket: 'claude' }, 2000)).toMatchObject({ state: 'exhausted', resetsAt: 9000 })
    // An available reading of another window taken before an exhausted window's reset does not prove the reset window reopened.
    expect(
      bucketStatus(
        [
          reading({ windowKind: 'five_hour', resetsAt: 1500, observedAt: 1000 }),
          reading({ windowKind: 'weekly', state: 'available', usedPercent: 20, resetsAt: 9000, observedAt: 1100 }),
        ],
        { harnessKey: 'agy', accountRef: 'agy2', bucket: 'claude' },
        1600
      ).state
    ).toBe('unknown')
  })

  it('never mixes agy Gemini and Claude/GPT buckets in either direction (PROJ-159)', async () => {
    await deps.ledger.record([
      reading({ accountRef: 'agy2', bucket: 'claude', state: 'exhausted', observedAt: 1900, resetsAt: 9000 }),
      reading({ accountRef: 'agy2', bucket: 'gemini', state: 'available', usedPercent: 15, observedAt: 1900, resetsAt: 9000 }),
      reading({ accountRef: 'agy3', bucket: 'gemini', state: 'exhausted', observedAt: 1900, resetsAt: 9000 }),
      reading({ accountRef: 'agy3', bucket: 'claude', state: 'available', usedPercent: 25, observedAt: 1900, resetsAt: 9000 }),
    ])
    const agy2Gemini = candidate('agy2', 'gemini-3.8-flash-high')
    const agy2Claude = candidate('agy2', 'claude-sonnet-5-5-high')
    const agy3Gemini = candidate('agy3', 'gemini-3.8-flash-high')
    const agy3Claude = candidate('agy3', 'claude-sonnet-5-5-high')

    expect(await runUsageStep({ candidates: [agy2Gemini] }, deps)).toMatchObject({ chosen: agy2Gemini, warning: null })
    expect(await runUsageStep({ candidates: [agy2Claude] }, deps)).toMatchObject({
      chosen: agy2Claude,
      warning: expect.stringContaining('agy2 (claude) was recorded exhausted'),
    })
    expect(await runUsageStep({ candidates: [agy3Claude] }, deps)).toMatchObject({ chosen: agy3Claude, warning: null })
    expect(await runUsageStep({ candidates: [agy3Gemini] }, deps)).toMatchObject({
      chosen: agy3Gemini,
      warning: expect.stringContaining('agy3 (gemini) was recorded exhausted'),
    })
    expect(await runUsageStep({ candidates: [agy3Gemini, agy2Gemini] }, deps)).toMatchObject({ chosen: agy2Gemini, warning: null })
    expect(await runUsageStep({ candidates: [agy2Claude, agy3Claude] }, deps)).toMatchObject({ chosen: agy3Claude, warning: null })
  })

  it('preserves long verbatim harness quota refusals past 500 characters in classification and end notices', () => {
    const longRefusal = `RESOURCE_EXHAUSTED (code 429): ${'quota detail '.repeat(45)}Resets in 2h`
    expect(longRefusal.length).toBeGreaterThan(550)
    const classification = classifyExit({
      exitCode: 1,
      signal: null,
      exitKnown: true,
      connected: true,
      managed: true,
      outputTail: longRefusal,
      reportResult: null,
      maxRuntimeMs: null,
      cause: 'exit',
      detail: null,
      now: 2000,
      launch: { harness: 'agy', account: 'agy2', model: 'gemini-3.8-flash-high' },
    })
    expect(classification.endClass).toBe('quota')
    expect(classification.endDetail).toBe(longRefusal)
    const notice = formatEndNotice({
      classification,
      account: 'agy2',
      bucket: 'gemini',
      run: 'run_1',
      machine: 'worker-1',
      cwd: '/work',
      changedFiles: 0,
      reportWritten: false,
      outputTail: longRefusal,
    })
    expect(notice).toContain(`evidence: ${longRefusal}`)
  })

  it('uses a successful turn to clear older exhaustion for only its bucket', async () => {
    const scope = { harnessKey: 'agy', accountRef: 'agy2', bucket: 'claude' }
    await deps.ledger.record([reading(), reading({ bucket: 'argon' })])
    await deps.ledger.recordSuccessfulTurn(scope, 1900)
    await deps.ledger.record([reading({ observedAt: 1200 })])
    const rows = await deps.ledger.read()
    expect(bucketStatus(rows, scope, 2000).state).toBe('available')
    expect(bucketStatus(rows, { ...scope, bucket: 'gemini' }, 2000).state).toBe('exhausted')
    await deps.ledger.record([reading({ observedAt: 1950 })])
    expect(bucketStatus(await deps.ledger.read(), scope, 2000).state).toBe('exhausted')
  })

  it('lets a newer available reading of the same window supersede an older exhaustion (PROJ-169)', () => {
    const rows = [reading({ resetsAt: 900000, observedAt: 1000 }), reading({ state: 'available', scopeModel: 'sonnet', usedPercent: 5, observedAt: 1500 })]
    expect(bucketStatus(rows, { harnessKey: 'agy', accountRef: 'agy2', bucket: 'claude', model: 'claude-sonnet-5-5-high' }, 2000)).toMatchObject({ state: 'available', usedPercent: 5 })
    expect(bucketStatus([reading({ resetsAt: 900000, observedAt: 1600 }), rows[1]!], { harnessKey: 'agy', accountRef: 'agy2', bucket: 'claude', model: 'claude-sonnet-5-5-high' }, 2000).state).toBe('exhausted')
  })


  it('runs the requested T3 profile even when its quota is exhausted', async () => {
    await deps.ledger.record([reading()])
    const target = candidate('agy2')
    target.profile = { ...target.profile, runtime: 't3', environmentUrl: 'https://t3.example.test' }
    expect(await runPreflight({ profile: target.profile, env: deps.host, usage: { candidates: [target], deps } })).toMatchObject({
      ok: true, warning: expect.stringContaining('agy2 (claude) was recorded exhausted'),
    })
  })

  it('allows launch from a cached account-wide auth suspension', async () => {
    deps.suspendedRoutes = [{ harnessKey: 'agy', accountRef: 'agy2', bucket: null, model: null, reason: 'auth', status: 'suspended', resetAt: null, observedAt: 1900 }] as AgentRouteHealth[]
    expect(await runUsageStep({ candidates: [candidate('agy2')] }, deps)).toMatchObject({
      chosen: candidate('agy2'), warning: null,
    })
    expect(deps.run).not.toHaveBeenCalled()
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
    const { readings, snapshot } = await collectUsageSnapshot(
      { ...deps, reader: undefined, t3Source },
      { profiles: { [target.name]: target.profile }, now: () => 4000 }
    )
    expect(t3Source.readWindows).toHaveBeenCalledWith({
      t3InstanceId: 't3_inst_claude2',
      harnessKey: 'claude',
      signal: expect.any(AbortSignal),
    })
    expect(readings).toEqual([expect.objectContaining({ state: 'exhausted', observedAt: 1900 })])
    expect(snapshot.accounts[0]).toMatchObject({
      observedAt: 1900, freshness: 'stale', collectorHealth: 'healthy', quota: 'exhausted',
    })
  })


  it('names the account and preserves the auth error in end notices', () => {
    const notice = formatEndNotice({
      classification: {
        outcome: 'failed',
        runtimeStatus: 'startup_failed',
        endReason: 'auth',
        endDetail: 'Not logged in',
        endClass: 'auth',
        quota: null,
      },
      account: 'codex-sol',
      bucket: 'codex',
      run: 'run_1',
      machine: 'worker-2',
      cwd: '/work/repo',
      changedFiles: 0,
      reportWritten: false,
      outputTail: 'Not logged in',
    })
    expect(notice).toContain('Sign in to codex-sol')
    expect(notice).toContain('evidence: Not logged in')
    expect(notice).not.toContain('pass authCheck')
  })

  it('launches a profile without an account field and never names the wrong account', async () => {
    const agy2Home = join(deps.host.homeDir, 'agy2-home')
    const agy2Sonnet: LaunchProfileEntry = {
      harness: 'agy',
      model: 'claude-sonnet-5-5-medium',
      env: { HOME: agy2Home },
    }
    const agy1Sonnet: LaunchProfileEntry = {
      harness: 'agy',
      account: 'agy',
      model: 'claude-sonnet-5-5-medium',
    }
    const result = await runUsageStep(
      {
        candidates: [{ name: 'agy2-sonnet', profile: agy2Sonnet }],
      },
      {
        ...deps,
        now: 1000,
        reader: vi.fn(async (subject) => {
          if (subject.accountRef === 'agy2') {
            return { status: 'read' as const, rows: [
              {
                harnessKey: 'agy',
                accountRef: 'agy2',
                bucket: 'claude',
                windowKind: 'weekly',
                windowMinutes: 10080,
                scopeModel: null,
                scope: 'account',
                rawId: null,
                unit: null,
                used: null,
                limit: null,
                state: 'exhausted' as const,
                provenance: 'reader' as const,
                confidence: 'high' as const,
                usedPercent: 100,
                resetsAt: 4600,
                observedAt: 1000,
              },
            ] }
          }
          return { status: 'failed' as const }
        }),
      }
    )
    expect(result.chosen.name).toBe('agy2-sonnet')
    if (result.warning) expect(result.warning).not.toMatch(/^agy \(/)
  })
})
