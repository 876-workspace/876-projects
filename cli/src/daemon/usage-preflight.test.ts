import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UsageLedger, bucketStatus, normalizeLedgerRow, type LedgerRow } from './usage-ledger.js'
import {
  createUsageDependencies,
  getHarnessAuthCheckCommand,
  runUsageStep,
  type UsageStepDeps,
} from './usage-preflight.js'
import { ProbeBudget, localProbeLock, type RunCommand } from './usage-probe.js'
import { formatEndNotice } from './notices.js'
import { runPreflight } from './preflight.js'
import type { LaunchProfileEntry } from './profiles.js'
import type { AgentRouteHealth } from '@876/projects/route-health'
import type { ProjectsClient } from '@876/projects'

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

  it('runs for T3 before its early return and launches unverified on a recorded exhaustion (PROJ-169)', async () => {
    await deps.ledger.record([reading()])
    const target = candidate('agy2')
    target.profile = { ...target.profile, runtime: 't3', environmentUrl: 'https://t3.example.test' }
    expect(await runPreflight({ profile: target.profile, env: deps.host, usage: { candidates: [target], deps } })).toMatchObject({ ok: true })
  })

  it('never refuses on a recorded exhaustion alone: it checks live and launches on trust (PROJ-169)', async () => {
    await deps.ledger.record([reading({ resetsAt: 900000 })])
    expect(await runUsageStep({ candidates: [candidate('agy2')] }, deps)).toMatchObject({ ok: true, unverified: true })
    expect(deps.reader).toHaveBeenCalledTimes(1)
    expect(deps.probe).toHaveBeenCalledTimes(1)
  })

  it('refuses when the live probe reports a fresh exhaustion (PROJ-169)', async () => {
    await deps.ledger.record([reading({ resetsAt: 900000 })])
    const fresh = reading({ provenance: 'probed', observedAt: 2000, resetsAt: 900000 })
    vi.mocked(deps.probe!).mockResolvedValue({ kind: 'exhausted', rows: [fresh], evidence: 'RESOURCE_EXHAUSTED (429)' })
    expect(await runUsageStep({ candidates: [candidate('agy2')] }, deps)).toMatchObject({ ok: false, reason: 'quota' })
  })

  it('launches when the live probe answers despite a recorded exhaustion (PROJ-169)', async () => {
    await deps.ledger.record([reading({ resetsAt: 900000 })])
    vi.mocked(deps.probe!).mockResolvedValue({ kind: 'available', rows: [] })
    expect(await runUsageStep({ candidates: [candidate('agy2')] }, deps)).toMatchObject({ ok: true, unverified: false })
  })

  it('lets a newer available reading of the same window supersede an older exhaustion (PROJ-169)', () => {
    const rows = [reading({ resetsAt: 900000, observedAt: 1000 }), reading({ state: 'available', scopeModel: 'sonnet', usedPercent: 5, observedAt: 1500 })]
    expect(bucketStatus(rows, { harnessKey: 'agy', accountRef: 'agy2', bucket: 'claude', model: 'claude-sonnet-5-5-high' }, 2000)).toMatchObject({ state: 'available', usedPercent: 5 })
    expect(bucketStatus([reading({ resetsAt: 900000, observedAt: 1600 }), rows[1]!], { harnessKey: 'agy', accountRef: 'agy2', bucket: 'claude', model: 'claude-sonnet-5-5-high' }, 2000).state).toBe('exhausted')
  })

  it('orders candidates known-available, then unknown, then recorded-exhausted (PROJ-169)', async () => {
    await deps.ledger.record([reading({ accountRef: 'agy2', resetsAt: 900000 })])
    const exhaustedFirst = candidate('agy2')
    const unknownSecond = candidate('agy3')
    // Unknown comes before recorded-exhausted without probing the recorded-exhausted one.
    expect(
      await runUsageStep({ candidates: [exhaustedFirst, unknownSecond] }, deps)
    ).toMatchObject({
      ok: true,
      chosen: expect.objectContaining({ name: 'agy3' }),
      chose: 'chose agy3 (agy2 claude exhausted)',
      unverified: true,
    })
    expect(deps.reader).toHaveBeenCalledTimes(1)
    expect(deps.probe).toHaveBeenCalledTimes(1)

    // If the unknown candidate gets a live exhaustion refusal, the recorded-exhausted one is still checked live.
    vi.mocked(deps.reader!).mockImplementation(async (subject) =>
      subject.accountRef === 'agy3'
        ? [reading({ accountRef: 'agy3', observedAt: 2000, resetsAt: 900000 })]
        : null
    )
    vi.mocked(deps.probe!).mockResolvedValue({ kind: 'available', rows: [] })
    expect(
      await runUsageStep({ candidates: [exhaustedFirst, unknownSecond] }, deps)
    ).toMatchObject({
      ok: true,
      chosen: expect.objectContaining({ name: 'agy2' }),
      chose: 'chose agy2 (agy3 claude exhausted)',
      unverified: false,
    })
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

  it('recovers an auth-suspended codex route with no authCheck using the built-in login check and clears the suspension', async () => {
    const upsertRoute = vi.fn(async () => ({ data: {}, error: null }))
    const projects = {
      delivery: {
        fleet: { retrieve: vi.fn(async () => ({ data: { accounts: [] }, error: null })) },
        usage: { recordLimits: vi.fn(async () => ({ data: {}, error: null })) },
        routeHealth: { upsert: upsertRoute },
      },
    } as unknown as ProjectsClient
    const run = vi.fn<RunCommand>(async () => ({
      exitCode: 0,
      stdout: 'Logged in using ChatGPT\n',
      stderr: '',
      timedOut: false,
    }))
    const usageDeps = createUsageDependencies({
      host: deps.host,
      machineId: 'foxy-boxy',
      projects,
      organizationId: 'org_1',
      run,
    })
    await usageDeps.ledger.record([
      reading({
        harnessKey: 'codex',
        accountRef: 'codex-sol',
        bucket: 'codex',
        state: 'available',
        usedPercent: 12,
        observedAt: 1900,
        resetsAt: 9000,
      }),
    ])
    const suspendedRoute: AgentRouteHealth = {
      id: 'local:codex|codex-sol|*',
      scopeKey: 'codex|codex-sol|*',
      harnessKey: 'codex',
      accountRef: 'codex-sol',
      model: null,
      bucket: null,
      status: 'suspended',
      reason: 'auth',
      resetAt: null,
      detail: 'Not logged in',
      observedAt: 1500,
      observedByExecutionId: null,
      createdAt: 1500,
      updatedAt: 1500,
    }
    const target = {
      name: 'codex-sol',
      profile: {
        harness: 'codex',
        account: 'codex-sol',
        model: 'gpt-6.2-sol',
        env: { CODEX_HOME: '/accounts/codex-sol' },
      } as LaunchProfileEntry,
    }
    const result = await runUsageStep(
      { candidates: [target] },
      {
        ...usageDeps,
        now: 2000,
        suspendedRoutes: [suspendedRoute],
        reader: vi.fn(async () => null),
        probe: vi.fn(async () => ({ kind: 'no-probe' as const })),
      }
    )
    expect(result).toMatchObject({ ok: true, chosen: expect.objectContaining({ name: 'codex-sol' }), unverified: false })
    expect(run).toHaveBeenCalledTimes(1)
    expect(run).toHaveBeenCalledWith(['codex', 'login', 'status'], {
      env: { CODEX_HOME: '/accounts/codex-sol' },
      timeoutMs: 10_000,
    })
    expect(await usageDeps.ledger.routes()).toEqual([
      expect.objectContaining({
        scopeKey: 'codex|codex-sol|*',
        status: 'healthy',
        reason: null,
        resetAt: null,
      }),
    ])
    expect(upsertRoute).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        harnessKey: 'codex',
        accountRef: 'codex-sol',
        status: 'healthy',
        reason: null,
        resetAt: null,
      }),
      expect.anything()
    )

    // Subsequent launch sees the cleared suspension in the ledger and does not re-run login status.
    run.mockClear()
    const second = await runUsageStep(
      { candidates: [target] },
      {
        ...usageDeps,
        now: 2010,
        suspendedRoutes: [suspendedRoute],
        reader: vi.fn(async () => null),
        probe: vi.fn(async () => ({ kind: 'no-probe' as const })),
      }
    )
    expect(second).toMatchObject({ ok: true, unverified: false })
    expect(run).not.toHaveBeenCalled()
  })

  it('keeps an auth suspension when the built-in login check fails and returns actionable refusal text', async () => {
    const run = vi.fn<RunCommand>(async () => ({
      exitCode: 1,
      stdout: 'Not logged in\n',
      stderr: '',
      timedOut: false,
    }))
    const usageDeps = createUsageDependencies({
      host: deps.host,
      machineId: 'foxy-boxy',
      run,
    })
    const suspendedRoute: AgentRouteHealth = {
      id: 'local:codex|codex-sol|*',
      scopeKey: 'codex|codex-sol|*',
      harnessKey: 'codex',
      accountRef: 'codex-sol',
      model: null,
      bucket: null,
      status: 'suspended',
      reason: 'auth',
      resetAt: null,
      detail: 'Not logged in',
      observedAt: 1500,
      observedByExecutionId: null,
      createdAt: 1500,
      updatedAt: 1500,
    }
    await usageDeps.ledger.recordRoute(suspendedRoute)
    const target = {
      name: 'codex-sol',
      profile: {
        harness: 'codex',
        account: 'codex-sol',
        model: 'gpt-6.2-sol',
      } as LaunchProfileEntry,
    }
    const result = await runUsageStep(
      { candidates: [target] },
      {
        ...usageDeps,
        now: 2000,
        suspendedRoutes: [suspendedRoute],
        reader: vi.fn(async () => null),
        probe: vi.fn(async () => ({ kind: 'no-probe' as const })),
      }
    )
    expect(result).toMatchObject({ ok: false, reason: 'auth' })
    if (result.ok) throw new Error('expected auth refusal')
    expect(result.message).toContain('codex-sol')
    expect(result.message).toContain('next launch re-checks login')
    expect(result.message).toContain('clears the suspension')
    expect(await usageDeps.ledger.routes()).toEqual([
      expect.objectContaining({
        scopeKey: 'codex|codex-sol|*',
        status: 'suspended',
        reason: 'auth',
      }),
    ])
  })

  it('re-checks an auth suspension at most once per launch across candidates sharing the route', async () => {
    const run = vi.fn<RunCommand>(async () => ({
      exitCode: 1,
      stdout: 'Not logged in\n',
      stderr: '',
      timedOut: false,
    }))
    const usageDeps = createUsageDependencies({
      host: deps.host,
      machineId: 'foxy-boxy',
      run,
    })
    const suspendedRoute: AgentRouteHealth = {
      id: 'local:codex|codex-sol|*',
      scopeKey: 'codex|codex-sol|*',
      harnessKey: 'codex',
      accountRef: 'codex-sol',
      model: null,
      bucket: null,
      status: 'suspended',
      reason: 'auth',
      resetAt: null,
      detail: 'Not logged in',
      observedAt: 1500,
      observedByExecutionId: null,
      createdAt: 1500,
      updatedAt: 1500,
    }
    const result = await runUsageStep(
      {
        candidates: [
          { name: 'codex-fast', profile: { harness: 'codex', account: 'codex-sol', model: 'gpt-6.1-sol' } as LaunchProfileEntry },
          { name: 'codex-deep', profile: { harness: 'codex', account: 'codex-sol', model: 'gpt-6.2-sol' } as LaunchProfileEntry },
        ],
      },
      {
        ...usageDeps,
        now: 2000,
        suspendedRoutes: [suspendedRoute],
        reader: vi.fn(async () => null),
        probe: vi.fn(async () => ({ kind: 'no-probe' as const })),
      }
    )
    expect(result).toMatchObject({ ok: false, reason: 'auth' })
    expect(run).toHaveBeenCalledTimes(1)
  })

  it('uses built-in status commands per harness, validates claude/opencode output, and honors explicit authCheck', async () => {
    expect(getHarnessAuthCheckCommand('codex')).toEqual(['codex', 'login', 'status'])
    expect(getHarnessAuthCheckCommand('claude')).toEqual(['claude', 'auth', 'status'])
    expect(getHarnessAuthCheckCommand('agy')).toEqual(['agy', 'models'])
    expect(getHarnessAuthCheckCommand('opencode')).toEqual(['opencode', 'auth', 'list'])
    expect(getHarnessAuthCheckCommand('command-code')).toEqual(['command-code', 'status'])
    expect(getHarnessAuthCheckCommand('unknown-harness')).toBeNull()

    const run = vi.fn<RunCommand>()
    const usageDeps = createUsageDependencies({
      host: deps.host,
      machineId: 'foxy-boxy',
      run,
    })
    const makeRoute = (harnessKey: string, accountRef: string): AgentRouteHealth => ({
      id: `local:${harnessKey}|${accountRef}|*`,
      scopeKey: `${harnessKey}|${accountRef}|*`,
      harnessKey,
      accountRef,
      model: null,
      bucket: null,
      status: 'suspended',
      reason: 'auth',
      resetAt: null,
      detail: 'signed out',
      observedAt: 1500,
      observedByExecutionId: null,
      createdAt: 1500,
      updatedAt: 1500,
    })

    // claude auth status returning loggedIn: false stays suspended even with exit 0
    run.mockResolvedValueOnce({ exitCode: 0, stdout: '{"loggedIn":false}\n', stderr: '', timedOut: false })
    expect(
      await usageDeps.recoverAuth!(
        { name: 'claude2', profile: { harness: 'claude', account: 'claude2', model: 'claude-sonnet-5-5' } },
        makeRoute('claude', 'claude2')
      )
    ).toBe(false)
    expect(run).toHaveBeenLastCalledWith(['claude', 'auth', 'status'], { env: {}, timeoutMs: 10_000 })

    // opencode auth list returning 0 credentials stays suspended even with exit 0
    run.mockResolvedValueOnce({ exitCode: 0, stdout: '└ 0 credentials\n', stderr: '', timedOut: false })
    expect(
      await usageDeps.recoverAuth!(
        { name: 'oc', profile: { harness: 'opencode', account: 'opencode', model: 'openai/gpt-5' } },
        makeRoute('opencode', 'opencode')
      )
    ).toBe(false)
    expect(run).toHaveBeenLastCalledWith(['opencode', 'auth', 'list'], { env: {}, timeoutMs: 10_000 })

    // opencode auth list returning 1 credentials recovers
    run.mockResolvedValueOnce({ exitCode: 0, stdout: '└ 1 credentials\n', stderr: '', timedOut: false })
    expect(
      await usageDeps.recoverAuth!(
        { name: 'oc', profile: { harness: 'opencode', account: 'opencode', model: 'openai/gpt-5' } },
        makeRoute('opencode', 'opencode')
      )
    ).toBe(true)

    // agy models recovers on exit 0
    run.mockResolvedValueOnce({ exitCode: 0, stdout: 'gemini-4-neon-high\n', stderr: '', timedOut: false })
    expect(
      await usageDeps.recoverAuth!(
        { name: 'agy2', profile: { harness: 'agy', account: 'agy2', model: 'gemini-4-neon-high', env: { HOME: '/root/agy2-home' } } },
        makeRoute('agy', 'agy2')
      )
    ).toBe(true)
    expect(run).toHaveBeenLastCalledWith(['agy', 'models'], { env: { HOME: '/root/agy2-home' }, timeoutMs: 10_000 })

    // explicit authCheck overrides built-in command
    run.mockResolvedValueOnce({ exitCode: 0, stdout: '', stderr: '', timedOut: false })
    expect(
      await usageDeps.recoverAuth!(
        {
          name: 'custom',
          profile: { harness: 'codex', account: 'codex-sol', model: 'gpt-6.2-sol', authCheck: ['custom-check', '--ok'] },
        },
        makeRoute('codex', 'codex-sol')
      )
    ).toBe(true)
    expect(run).toHaveBeenLastCalledWith(['custom-check', '--ok'], { env: {}, timeoutMs: 10_000 })
  })

  it('names the account and explains login re-check in auth end notices', () => {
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
      machine: 'foxy-boxy',
      cwd: '/work/repo',
      changedFiles: 0,
      reportWritten: false,
      outputTail: 'Not logged in',
    })
    expect(notice).toContain('Sign in to codex-sol')
    expect(notice).toContain('next launch re-checks login and clears the suspension')
    expect(notice).not.toContain('pass authCheck')
  })

  it('attributes quota refusal and available routes to the HOME-derived account when profile.account is omitted', async () => {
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
        profiles: { 'agy1-sonnet': agy1Sonnet, 'agy2-sonnet': agy2Sonnet },
      },
      {
        ...deps,
        now: 1000,
        reader: vi.fn(async (subject) => {
          if (subject.accountRef === 'agy2') {
            return [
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
            ]
          }
          return null
        }),
        probe: vi.fn(async () => ({ kind: 'no-probe' as const })),
      }
    )
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.message).toContain('agy2 (claude, weekly)')
      expect(result.message).not.toMatch(/^\s+agy\s+\(claude, weekly\)/m)
    }
  })
})
