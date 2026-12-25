import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AgentRouteHealth } from '@876/projects/route-health'
import { gatewayUsageCard } from '@876/projects/contracts'
import type { UsageRead } from './usage-collector.js'
import {
  bucketStatus,
  normalizeLedgerRow,
  UsageLedger,
} from './usage-ledger.js'
import type { InstallRoute } from './launch-target.js'
import { writeAccountsConfig } from './accounts.js'
import {
  collectUsageSnapshot,
  formatUsageSnapshot,
  usageRefreshDelay,
  usageWakeDelay,
  wakeChangedSignIns,
  type UsageReaderState,
} from './usage-snapshot.js'
import { installRefusalRecord, installScope } from './account-refusal.js'
import type { UsageReaderDeps } from './usage-preflight.js'

const row = normalizeLedgerRow({
  harnessKey: 'agy',
  accountRef: 'agy1',
  bucket: 'gemini',
  windowKind: 'weekly',
  scopeModel: null,
  windowMinutes: 10080,
  state: 'exhausted',
  provenance: 'reported',
  usedPercent: 100,
  resetsAt: 2000,
  observedAt: 1000,
})

describe('usage snapshots', () => {
  let home: string
  let deps: UsageReaderDeps
  let routes: Record<string, InstallRoute>
  let state: UsageReaderState
  const reader = vi.fn<NonNullable<UsageReaderDeps['reader']>>()
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), '876-usage-snapshot-'))
    vi.stubEnv('PROJECTS_DAEMON_DIR', join(home, 'runtime'))
    deps = {
      host: {
        homeDir: home,
        platform: 'linux',
        pathDirs: [],
        pathSeparator: ':',
      },
      ledger: new UsageLedger({ homeDir: home }),
      run: vi.fn(),
      reader: reader.mockReset(),
    }
    routes = {
      gemini: {
        harness: 'agy',
        account: 'agy1',
        model: 'gemini',
        env: { HOME: home },
      },
    }
    state = new Map()
  })
  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  })

  it('clears only missing windows from a complete read and retains the clear on an older replay', async () => {
    const old = { ...row, state: 'available' as const }
    const missing = { ...old, bucket: 'claude', windowKind: 'five_hour' }
    await deps.ledger.record([old, missing])
    reader.mockResolvedValue({
      status: 'read',
      rows: [{ ...old, observedAt: 1300 }],
    })
    const { readings, snapshot } = await collectUsageSnapshot(deps, {
      routes,
      now: () => 1300,
    })
    expect(readings).toEqual([
      expect.objectContaining({ windowKind: 'weekly', observedAt: 1300 }),
      expect.objectContaining({
        windowKind: 'five_hour',
        observedAt: 1300,
        cleared: true,
      }),
    ])
    expect(
      snapshot.accounts[0]?.windows.map((window) => window.windowKind)
    ).toEqual(['weekly'])
    await deps.ledger.record(readings)
    await deps.ledger.record([missing])
    const { harnessKey, accountRef, bucket } = missing
    expect(
      bucketStatus(
        await deps.ledger.cached(),
        { harnessKey, accountRef, bucket },
        1301
      )
    ).toMatchObject({
      state: 'unknown',
      observedAt: 1300,
    })
    reader.mockResolvedValue({ status: 'failed' })
    const failed = await collectUsageSnapshot(deps, { routes, now: () => 1301 })
    expect(failed.readings).toEqual([])
    expect(
      failed.snapshot.accounts[0]?.windows.map((window) => window.windowKind)
    ).toEqual(['weekly'])
  })

  it('shows a provider report with no limits and clears the old figure', async () => {
    const old = normalizeLedgerRow({
      ...row,
      harnessKey: 'claude',
      accountRef: 'claude',
      bucket: 'claude',
      state: 'available',
      usedPercent: 81,
      resetsAt: 900,
      observedAt: 800,
    })
    await deps.ledger.record([old])
    routes = {
      claude: {
        harness: 'claude',
        account: 'claude',
        model: 'sonnet',
        env: { HOME: home },
      },
    }
    reader.mockResolvedValue({
      status: 'read',
      rows: [],
      message: 'The provider reported no limits',
    })
    const { snapshot, readings } = await collectUsageSnapshot(deps, {
      routes,
      now: () => 1000,
    })
    expect(snapshot.accounts[0]).toMatchObject({
      quota: 'unknown',
      collectorHealth: 'healthy',
      lastError: null,
      message: 'The provider reported no limits',
      windows: [],
    })
    expect(readings).toEqual([
      expect.objectContaining({
        harnessKey: 'claude',
        cleared: true,
        observedAt: 1000,
      }),
    ])
    const text = formatUsageSnapshot(snapshot)
    expect(text).toContain('The provider reported no limits')
    expect(text).not.toContain('81%')
  })

  it('adopts the Grok account learned by a read and clears the placeholder', async () => {
    const placeholder = normalizeLedgerRow({
      harnessKey: 'grok',
      accountRef: 'placeholder',
      bucket: 'grok',
      windowKind: 'weekly',
      scopeModel: null,
      windowMinutes: 10080,
      state: 'available',
      provenance: 'reported',
      usedPercent: 1,
      resetsAt: 2000,
      observedAt: 1000,
    })
    await deps.ledger.record([placeholder])
    reader.mockResolvedValue({
      status: 'read',
      accountRef: 'real-grok',
      detectedPlan: { label: 'SuperGrok', source: 'grok-billing' },
      rows: [
        {
          ...placeholder,
          accountRef: 'real-grok',
          usedPercent: 20,
          observedAt: 1500,
        },
      ],
    })
    const { readings, snapshot, detectedPlans, detectedPlansChanged } =
      await collectUsageSnapshot(deps, {
        routes: {
          grok: {
            harness: 'grok',
            account: 'placeholder',
            model: 'grok',
            env: { HOME: home, GROK_HOME: join(home, '.grok') },
          },
        },
        now: () => 1500,
        record: true,
      })
    expect(snapshot.accounts.map((account) => account.accountRef)).toEqual([
      'real-grok',
    ])
    expect(readings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          accountRef: 'placeholder',
          cleared: true,
          observedAt: 1500,
        }),
        expect.objectContaining({
          accountRef: 'real-grok',
          usedPercent: 20,
        }),
      ])
    )
    expect(
      readings.find((row) => row.accountRef === 'real-grok')?.cleared
    ).toBeFalsy()
    expect(detectedPlans).toEqual({
      'real-grok': { label: 'SuperGrok', source: 'grok-billing' },
    })
    expect(detectedPlansChanged).toBe(true)
  })

  it('clears a server-only refusal only after a newer authenticated local read', async () => {
    const serverRoutes = [
      installRefusalRecord({
        harness: 'agy',
        accountRef: 'agy1',
        install: installScope(undefined, 'agy', { HOME: home }, home),
        detail: 'Not logged in',
        observedAt: 1200,
        observedByExecutionId: null,
      }),
    ] satisfies AgentRouteHealth[]
    const options = { routes, serverRoutes, record: true, now: () => 1500 }
    reader.mockResolvedValueOnce({ status: 'auth-required' })
    const failed = await collectUsageSnapshot(deps, options)
    expect(failed.snapshot.accounts[0]?.refusal).toBe('Not logged in')
    expect(await deps.ledger.routes()).toEqual([])

    reader.mockResolvedValueOnce({ status: 'read', rows: [] })
    const healthy = await collectUsageSnapshot(deps, options)
    expect(healthy.snapshot.accounts[0]).toMatchObject({
      authentication: 'authenticated',
      refusal: null,
    })
    expect(await deps.ledger.routes()).toEqual([
      expect.objectContaining({
        accountRef: 'agy1',
        status: 'healthy',
        observedAt: 1500,
      }),
    ])
  })

  it('shows no refusal for a sign-in failure on another machine’s install of the account', async () => {
    const serverRoutes = [
      installRefusalRecord({
        harness: 'agy',
        accountRef: 'agy1',
        install: 'install:hz-main:~/.gemini',
        detail: 'Not logged in',
        observedAt: 1200,
        observedByExecutionId: null,
      }),
    ]
    reader.mockResolvedValueOnce({ status: 'auth-required' })
    const view = await collectUsageSnapshot(deps, {
      routes,
      serverRoutes,
      record: true,
      now: () => 1500,
    })
    expect(view.snapshot.accounts[0]?.refusal).toBeNull()
  })

  it('reads an account only when the server grants this machine its lease', async () => {
    // Another machine delivers: the ledger holds its recent reading.
    await deps.ledger.record([
      { ...row, state: 'available', resetsAt: 90_000, observedAt: 1400 },
    ])
    reader.mockResolvedValue({
      status: 'read',
      rows: [{ ...row, state: 'available', observedAt: 1500 }],
    })
    const lease = vi.fn<NonNullable<UsageReaderDeps['lease']>>()
    deps.lease = lease
    lease.mockResolvedValueOnce(new Set())
    const held = await collectUsageSnapshot(deps, {
      routes,
      now: () => 1500,
      record: true,
    })
    expect(lease).toHaveBeenCalledWith(['agy1'], undefined)
    expect(reader).not.toHaveBeenCalled()
    expect(held.snapshot.accounts[0]).toMatchObject({
      collectorHealth: 'paused',
    })
    lease.mockResolvedValueOnce(new Set(['agy1']))
    await collectUsageSnapshot(deps, { routes, now: () => 1500, record: true })
    expect(reader).toHaveBeenCalledOnce()
  })

  it('reads on its own when the lease cannot be asked, and never asks for a status view', async () => {
    reader.mockResolvedValue({
      status: 'read',
      rows: [{ ...row, state: 'available', observedAt: 1500 }],
    })
    const lease = vi
      .fn<NonNullable<UsageReaderDeps['lease']>>()
      .mockResolvedValue(null)
    deps.lease = lease
    await collectUsageSnapshot(deps, { routes, now: () => 1500, record: true })
    expect(reader).toHaveBeenCalledOnce()
    lease.mockClear()
    await collectUsageSnapshot(deps, { routes, now: () => 1600 })
    expect(lease).not.toHaveBeenCalled()
  })

  const held = () =>
    vi.fn<NonNullable<UsageReaderDeps['lease']>>().mockResolvedValue(new Set())
  const current = {
    ...row,
    state: 'available' as const,
    usedPercent: 20,
    resetsAt: 90_000,
  }

  it.each([
    [
      'marked unreadable',
      {
        observedAt: 1400,
        unreadableReason: 'reader-failed' as const,
        unreadableAt: 1450,
      },
    ],
    ['out of date', { observedAt: 800 }],
  ])(
    'reads despite another machine holding the lease when its reading is %s',
    async (_label, change) => {
      await deps.ledger.record([{ ...current, ...change }])
      deps.lease = held()
      reader.mockResolvedValue({
        status: 'read',
        rows: [{ ...current, observedAt: 1500 }],
      })
      const { snapshot } = await collectUsageSnapshot(deps, {
        routes,
        now: () => 1500,
        record: true,
      })
      expect(reader).toHaveBeenCalledOnce()
      expect(snapshot.accounts[0]).toMatchObject({
        collectorHealth: 'healthy',
        quota: 'available',
        lastError: null,
      })
    }
  )

  it('reads on demand without asking for a lease', async () => {
    await deps.ledger.record([{ ...current, observedAt: 1400 }])
    const lease = held()
    deps.lease = lease
    reader.mockResolvedValue({
      status: 'read',
      rows: [{ ...current, observedAt: 1500 }],
    })
    await collectUsageSnapshot(deps, {
      routes,
      now: () => 1500,
      record: true,
      onDemand: true,
    })
    expect(lease).not.toHaveBeenCalled()
    expect(reader).toHaveBeenCalledOnce()
  })

  it('stops holding the lease for an account its reader failed, and yields once another machine delivers', async () => {
    const lease = vi.fn<NonNullable<UsageReaderDeps['lease']>>(
      async (refs) => new Set(refs)
    )
    deps.lease = lease
    reader.mockResolvedValue({ status: 'failed' })
    const at = (now: number) =>
      collectUsageSnapshot(deps, {
        routes,
        readerState: state,
        now: () => now,
        record: true,
      })
    await at(1000)
    expect(lease).toHaveBeenLastCalledWith(['agy1'], undefined)
    // Nobody else delivers, so it keeps retrying on its backoff without the lease.
    await at(1300)
    expect(lease).toHaveBeenCalledOnce()
    expect(reader).toHaveBeenCalledTimes(2)
    await deps.ledger.record([{ ...current, observedAt: 1900 }])
    const yielded = await at(2000)
    expect(reader).toHaveBeenCalledTimes(2)
    expect(yielded.snapshot.accounts[0]).toMatchObject({
      collectorHealth: 'paused',
      lastError: null,
    })
  })

  it('records why a reader failed and shows it, with the retry, to a later one-shot view', async () => {
    reader.mockImplementation(async (_subject, readerDeps) => {
      await readerDeps.run(['agy'], { env: {}, timeoutMs: 1 })
      return { status: 'failed' }
    })
    vi.mocked(deps.run).mockResolvedValue({
      exitCode: null,
      stdout: '',
      stderr: '',
      timedOut: true,
    })
    await collectUsageSnapshot(deps, {
      routes,
      readerState: state,
      now: () => 1000,
    })
    const later = await collectUsageSnapshot(deps, {
      routes,
      now: () => 1100,
      signal: AbortSignal.abort(),
    })
    expect(later.snapshot.accounts[0]).toMatchObject({
      collectorHealth: 'failing',
      nextRetryAt: 1300,
      lastError: { reason: 'reader-failed', at: 1000, cause: 'timed out' },
    })
    expect(formatUsageSnapshot(later.snapshot)).toContain(
      'last error reader-failed (timed out) (1970-01-01T00:16:40.000Z)'
    )
    expect(formatUsageSnapshot(later.snapshot)).toContain(
      'next retry 1970-01-01T00:21:40.000Z'
    )
    // A one-shot read does not wait out the collector's backoff.
    await collectUsageSnapshot(deps, { routes, now: () => 1100 })
    expect(reader).toHaveBeenCalledTimes(2)
  })

  it('always says when a failing account is read again', async () => {
    await deps.ledger.record([
      { ...current, unreadableReason: 'reader-failed', unreadableAt: 1100 },
    ])
    const { snapshot } = await collectUsageSnapshot(deps, {
      routes,
      now: () => 1200,
      signal: AbortSignal.abort(),
    })
    expect(formatUsageSnapshot(snapshot)).toContain(
      'retries at the next collection'
    )
    expect(formatUsageSnapshot(snapshot)).toContain(
      'error reader-failed · old reading 20% used, 4m old'
    )
  })

  it('replaces the stored readings when the install signed in as someone else', async () => {
    const config = join(home, '.claude-account2')
    await mkdir(config)
    const signIn = (accountUuid: string) =>
      writeFile(
        join(config, '.claude.json'),
        JSON.stringify({ oauthAccount: { accountUuid } })
      )
    routes = {
      claude2: {
        harness: 'claude',
        account: 'claude2',
        model: 'sonnet',
        env: { HOME: home, CLAUDE_CONFIG_DIR: config },
      },
    }
    const spent = {
      ...row,
      harnessKey: 'claude',
      accountRef: 'claude2',
      bucket: 'claude',
      resetsAt: 90_000,
    }
    const view = (now: number) =>
      collectUsageSnapshot(deps, { routes, now: () => now, record: true })
    await signIn('old-person')
    reader.mockResolvedValue({ status: 'read', rows: [spent] })
    expect((await view(1000)).snapshot.accounts[0]).toMatchObject({
      quota: 'exhausted',
    })

    await signIn('new-person')
    reader.mockResolvedValue({ status: 'failed' })
    const { snapshot } = await view(1400)
    expect(snapshot.accounts[0]).toMatchObject({
      quota: 'unknown',
      windows: [],
      lastSuccessAt: null,
    })
    expect((await deps.ledger.cached())[0]).toMatchObject({
      cleared: true,
      observedAt: 1400,
    })
  })

  it('keeps a learned quota refusal through reset despite a low reader percentage', async () => {
    reader.mockResolvedValue({
      status: 'read',
      rows: [{ ...row, state: 'available', usedPercent: 1, observedAt: 1500 }],
    })
    const refusal: AgentRouteHealth = {
      id: 'refusal',
      scopeKey: 'refusal',
      harnessKey: 'agy',
      accountRef: 'agy1',
      model: null,
      bucket: 'gemini',
      status: 'suspended',
      reason: 'quota',
      resetAt: 2000,
      detail: 'Quota reached',
      observedAt: 1400,
      observedByExecutionId: 'agex_quota',
      createdAt: 1400,
      updatedAt: 1400,
    }
    await deps.ledger.recordRoute(refusal)
    const { snapshot, readings } = await collectUsageSnapshot(deps, {
      routes,
      now: () => 1500,
      record: true,
    })
    expect(snapshot.accounts[0]).toMatchObject({
      quota: 'exhausted',
      windows: [{ quota: 'exhausted', usedPercent: 100 }],
    })
    expect(readings).toEqual([])
  })

  it('reads a spent account on every cycle and marks it available as soon as the provider does', async () => {
    await deps.ledger.record([row])
    reader.mockResolvedValueOnce({
      status: 'read',
      rows: [{ ...row, observedAt: 1100 }],
    })
    const spent = await collectUsageSnapshot(deps, {
      routes,
      readerState: state,
      now: () => 1100,
      record: true,
    })
    expect(spent.snapshot.accounts[0]).toMatchObject({ quota: 'exhausted' })
    reader.mockResolvedValueOnce({
      status: 'read',
      rows: [{ ...row, state: 'available', usedPercent: 0, observedAt: 1400 }],
    })
    const reopened = await collectUsageSnapshot(deps, {
      routes,
      readerState: state,
      now: () => 1400,
      record: true,
    })
    expect(reader).toHaveBeenCalledTimes(2)
    expect(reopened.snapshot.accounts[0]).toMatchObject({ quota: 'available' })
    const { harnessKey, accountRef, bucket } = row
    expect(
      bucketStatus(
        await deps.ledger.cached(),
        { harnessKey, accountRef, bucket },
        1401
      )
    ).toMatchObject({ state: 'available' })
  })

  it('reads an account with another available bucket and labels an expired window', async () => {
    const expired = { ...row, resetsAt: 1200 }
    await deps.ledger.record([
      expired,
      { ...row, bucket: 'claude', state: 'available', usedPercent: 20 },
    ])
    reader.mockResolvedValue({ status: 'failed' })
    const { snapshot } = await collectUsageSnapshot(deps, {
      routes,
      readerState: state,
      now: () => 1300,
    })
    expect(reader).toHaveBeenCalledOnce()
    expect(snapshot.accounts[0]).toMatchObject({
      quota: 'unknown',
      freshness: 'fresh',
      collectorHealth: 'failing',
      authentication: 'unknown',
      windows: [
        expect.objectContaining({
          state: 'needs-verification',
          quota: 'unknown',
        }),
        expect.objectContaining({ quota: 'unknown', status: 'unreadable' }),
      ],
    })
    expect(formatUsageSnapshot(snapshot)).toContain(
      'gemini/weekly: needs verification'
    )
    expect(formatUsageSnapshot(snapshot)).not.toContain('100% used')
  })

  const at = (now: number) =>
    collectUsageSnapshot(deps, {
      routes,
      readerState: state,
      now: () => now,
      record: true,
    })

  it('backs a failing reader off 5, 10 and then 15 minutes, keeping the last good reading and the error', async () => {
    await deps.ledger.record([
      { ...row, state: 'available', usedPercent: 20, resetsAt: 90_000 },
    ])
    reader.mockResolvedValue({ status: 'failed' })
    let now = 1100
    for (const [index, wait] of [300, 600, 900, 900, 900].entries()) {
      const { snapshot, nextReadAt } = await at(now)
      expect(reader).toHaveBeenCalledTimes(index + 1)
      expect(nextReadAt).toBe(now + wait)
      expect(snapshot.accounts[0]).toMatchObject({
        lastError: { reason: 'reader-failed', at: now },
        windows: [
          {
            usedPercent: 20,
            observedAt: 1000,
            status: 'unreadable',
            reason: 'reader-failed',
          },
        ],
      })
      await at(now + wait - 1)
      expect(reader).toHaveBeenCalledTimes(index + 1)
      now += wait
    }
    expect((await deps.ledger.cached())[0]).toMatchObject({
      observedAt: 1000,
      unreadableReason: 'reader-failed',
    })
    reader.mockResolvedValue({
      status: 'read',
      rows: [{ ...row, state: 'available', observedAt: now, resetsAt: 90_000 }],
    })
    const recovered = await at(now)
    expect(recovered.snapshot.accounts[0]).toMatchObject({
      lastError: null,
      windows: [{ status: 'fresh', reason: null }],
    })
  })

  it('never shows a failing reader as available, and says why, since when and until when', async () => {
    await deps.ledger.record([
      {
        ...row,
        state: 'available',
        usedPercent: 20,
        resetsAt: 90_000,
        observedAt: 1000,
      },
    ])
    reader.mockResolvedValue({
      status: 'failed',
      message: 'The reader did not finish within 15s',
    })
    const { snapshot } = await at(1100)
    expect(snapshot.accounts[0]).toMatchObject({
      quota: 'unknown',
      collectorHealth: 'failing',
      lastError: {
        reason: 'reader-failed',
        at: 1100,
        message: 'The reader did not finish within 15s',
      },
      lastSuccessAt: 1000,
      nextRetryAt: 1400,
      windows: [{ quota: 'unknown', status: 'unreadable' }],
    })
    const text = formatUsageSnapshot(snapshot)
    expect(text).toContain('quota unknown')
    expect(text).toContain(
      'last error reader-failed: The reader did not finish within 15s (1970-01-01T00:18:20.000Z)'
    )
    expect(text).toContain('last success 1970-01-01T00:16:40.000Z')
    expect(text).toContain('next retry 1970-01-01T00:23:20.000Z')
  })

  it('retains a rejected reader error and its timestamp through backoff', async () => {
    reader.mockRejectedValueOnce(new Error('spawn claude ENOENT'))
    const { snapshot } = await at(1100)
    expect(snapshot.accounts[0]?.lastError).toEqual({
      reason: 'reader-failed',
      at: 1100,
      message: 'spawn claude ENOENT',
    })
    const paused = await at(1200)
    expect(reader).toHaveBeenCalledOnce()
    expect(formatUsageSnapshot(paused.snapshot)).toContain(
      'last error reader-failed: spawn claude ENOENT (1970-01-01T00:18:20.000Z)'
    )
  })

  it('shows a signed-out account as unknown with an auth-required reason', async () => {
    await deps.ledger.record([
      {
        ...row,
        state: 'available',
        usedPercent: 20,
        resetsAt: 90_000,
        observedAt: 1000,
      },
    ])
    reader.mockResolvedValue({ status: 'auth-required' })
    const { snapshot } = await at(1100)
    expect(snapshot.accounts[0]).toMatchObject({
      quota: 'unknown',
      authentication: 'auth-required',
      lastError: { reason: 'auth-required', at: 1100 },
    })
    expect(formatUsageSnapshot(snapshot)).toContain('last error auth-required')
  })

  it('keeps a spent window exhausted while its reset is ahead, even when the reader fails', async () => {
    await deps.ledger.record([
      {
        ...row,
        state: 'exhausted',
        usedPercent: 100,
        resetsAt: 90_000,
        observedAt: 1000,
      },
    ])
    reader.mockResolvedValue({ status: 'failed', message: 'boom' })
    const { snapshot } = await at(1100)
    expect(snapshot.accounts[0]).toMatchObject({
      quota: 'exhausted',
      lastError: { reason: 'reader-failed' },
    })
  })

  it('shows why stored readings are unreadable when no reader has run in this process', async () => {
    await deps.ledger.record([
      {
        ...row,
        state: 'available',
        usedPercent: 20,
        resetsAt: 90_000,
        observedAt: 1000,
        unreadableReason: 'auth-required',
        unreadableAt: 1100,
      },
    ])
    const { snapshot } = await collectUsageSnapshot(deps, {
      routes,
      now: () => 1200,
      signal: AbortSignal.abort(),
    })
    expect(snapshot.accounts[0]).toMatchObject({
      quota: 'unknown',
      lastError: { reason: 'auth-required', at: 1100 },
      lastSuccessAt: 1000,
      nextRetryAt: null,
    })
  })

  it('retries a signed-out account every 15 minutes', async () => {
    reader.mockResolvedValue({ status: 'auth-required' })
    const first = await at(1000)
    expect(first.nextReadAt).toBe(1900)
    expect(first.snapshot.accounts[0]).toMatchObject({
      authentication: 'auth-required',
      collectorHealth: 'healthy',
    })
    await at(1899)
    expect(reader).toHaveBeenCalledOnce()
    await at(1900)
    expect(reader).toHaveBeenCalledTimes(2)
  })

  it('reads a signed-out account at once when its sign-in file changes', async () => {
    routes = {
      codex: {
        harness: 'codex',
        account: 'codex',
        model: 'gpt',
        env: { HOME: home },
      },
    }
    await mkdir(join(home, '.codex'))
    const signIn = join(home, '.codex', 'auth.json')
    await writeFile(signIn, '')
    await utimes(signIn, 500, 500)
    reader.mockResolvedValue({ status: 'auth-required' })
    await at(1000)
    expect(await wakeChangedSignIns(state)).toBe(false)
    await at(1010)
    expect(reader).toHaveBeenCalledOnce()
    await utimes(signIn, 600, 600)
    expect(await wakeChangedSignIns(state)).toBe(true)
    expect(await wakeChangedSignIns(state)).toBe(false)
    await at(1020)
    expect(reader).toHaveBeenCalledTimes(2)
    await utimes(signIn, 700, 700)
    await at(1030)
    expect(reader).toHaveBeenCalledTimes(3)
  })

  it('wakes just after a reset time and reads then, even while a failed read is backing off', async () => {
    await deps.ledger.record([{ ...row, resetsAt: 1700 }])
    reader.mockResolvedValue({ status: 'failed' })
    await at(1100)
    await at(1400)
    expect(reader).toHaveBeenCalledTimes(2)
    const waiting = await at(1650)
    expect(waiting.nextReadAt).toBe(1705)
    expect(usageWakeDelay(waiting.nextReadAt, 1650, () => 0.5)).toBe(55_000)
    await at(1705)
    expect(reader).toHaveBeenCalledTimes(3)
  })

  it('obeys the retry time of a rate-limited read, past a reset, and keeps the last reading', async () => {
    await deps.ledger.record([{ ...row, resetsAt: 1700 }])
    reader.mockResolvedValue({ status: 'rate-limited', retryAt: 5000 })
    const { snapshot } = await at(1100)
    expect(snapshot.accounts[0]).toMatchObject({
      lastError: { reason: 'rate-limited', at: 1100 },
      windows: [
        {
          observedAt: 1000,
          usedPercent: 100,
          status: 'unreadable',
          reason: 'rate-limited',
        },
      ],
    })
    expect(formatUsageSnapshot(snapshot)).toContain('unreadable: rate-limited')
    await at(4999)
    expect(reader).toHaveBeenCalledOnce()
    await at(5000)
    expect(reader).toHaveBeenCalledTimes(2)
  })

  it("reads an install that has no route in that install's environment", async () => {
    await mkdir(join(home, '.codex-account2'))
    await writeFile(join(home, '.codex-account2', 'auth.json'), '')
    await mkdir(join(home, '.claude-scratch'))
    reader.mockResolvedValue({ status: 'read', rows: [] })
    const { snapshot } = await collectUsageSnapshot(deps, { now: () => 1000 })
    expect(reader).toHaveBeenCalledOnce()
    expect(reader.mock.lastCall?.[0]).toMatchObject({
      harness: 'codex',
      env: { HOME: home, CODEX_HOME: join(home, '.codex-account2') },
    })
    expect(snapshot.accounts).toMatchObject([{ harness: 'codex' }])
  })

  it('reports each window fresh through three collection intervals and stale after', async () => {
    await deps.ledger.record([
      { ...row, state: 'available', resetsAt: 90_000, observedAt: 1000 },
      {
        ...row,
        windowKind: 'five_hour',
        state: 'available',
        resetsAt: 90_000,
        observedAt: 1500,
      },
    ])
    const { snapshot } = await collectUsageSnapshot(deps, {
      routes: {},
      now: () => 1600,
    })
    expect(snapshot.accounts).toEqual([])
    const viewAt = (now: number) =>
      collectUsageSnapshot(deps, {
        routes,
        now: () => now,
        readerState: new Map(),
        runtimeDir: join(home, 'runtime'),
        signal: AbortSignal.abort(),
      })
    const atBoundary = await viewAt(1900)
    expect(
      atBoundary.snapshot.accounts[0]?.windows.map((window) => [
        window.windowKind,
        window.status,
      ])
    ).toEqual([
      ['weekly', 'fresh'],
      ['five_hour', 'fresh'],
    ])
    const afterBoundary = await viewAt(1901)
    expect(
      afterBoundary.snapshot.accounts[0]?.windows.map((window) => [
        window.windowKind,
        window.status,
      ])
    ).toEqual([
      ['weekly', 'stale'],
      ['five_hour', 'fresh'],
    ])
  })

  it('runs at most one reader across overlapping snapshots', async () => {
    let started: () => void = () => {}
    let complete: (result: UsageRead) => void = () => {}
    const ready = new Promise<void>((resolve) => {
      started = resolve
    })
    reader.mockImplementation(
      () =>
        new Promise<UsageRead>((resolve) => {
          complete = resolve
          started()
        })
    )
    const first = collectUsageSnapshot(deps, { routes, now: () => 1000 })
    await ready
    try {
      const second = await collectUsageSnapshot(deps, {
        routes,
        now: () => 1000,
      })
      expect(second.snapshot.accounts[0]?.collectorHealth).toBe('paused')
      expect(reader).toHaveBeenCalledOnce()
    } finally {
      complete({ status: 'read', rows: [] })
      await first
    }
  })

  it('jitters each scheduled read around the five-minute cadence', () => {
    expect(usageRefreshDelay(() => 0)).toBe(270_000)
    expect(usageRefreshDelay(() => 0.5)).toBe(300_000)
    expect(usageRefreshDelay(() => 1)).toBe(330_000)
  })

  it('collects and persists detectedPlans when recording a snapshot and reports changes once', async () => {
    reader.mockResolvedValue({
      status: 'read',
      rows: [{ ...row, state: 'available', observedAt: 1500 }],
      detectedPlan: { label: 'pro', source: 'agy-quota' },
    })
    const first = await collectUsageSnapshot(deps, {
      routes,
      now: () => 1500,
      record: true,
    })
    expect(first.detectedPlans).toEqual({
      agy1: { label: 'pro', source: 'agy-quota' },
    })
    expect(first.detectedPlansChanged).toBe(true)

    const second = await collectUsageSnapshot(deps, {
      routes,
      now: () => 2000,
      record: true,
    })
    expect(second.detectedPlansChanged).toBe(false)
  })

  describe('Vercel AI Gateway accounts', () => {
    const credits = (used: string, extra: Record<string, unknown> = {}) =>
      JSON.stringify({
        balance: '0',
        total_used: used,
        token_pass: {
          granted: '5',
          remaining: String(5 - Number(used)),
          resets_at: '1970-02-01T00:00:00.000Z',
          window: {
            limit: '1',
            used,
            started_at: '1970-01-01T00:00:00.000Z',
            resets_at: '1970-01-01T05:00:00.000Z',
          },
        },
        ...extra,
      })
    const gatewayRoutes: Record<string, InstallRoute> = {
      gw1: { harness: 'codex', account: 'gw1', model: 'deepseek', env: {} },
      gw2: { harness: 'codex', account: 'gw2', model: 'deepseek', env: {} },
    }
    beforeEach(async () => {
      vi.stubEnv('SYNTH_GATEWAY_KEY_ONE', 'synthetic-one')
      vi.stubEnv('SYNTH_GATEWAY_KEY_TWO', 'synthetic-two')
      await writeAccountsConfig(home, {
        accounts: {
          gw1: {
            accountKey: 'gw1',
            label: 'Gateway one',
            providerKey: 'vercel',
            kind: 'api',
          },
          gw2: {
            accountKey: 'gw2',
            label: 'Gateway two',
            providerKey: 'vercel',
            kind: 'api',
          },
        },
        instances: {
          gw1: {
            id: 'gw1',
            harness: 'codex',
            accountKey: 'gw1',
            apiKeyEnv: 'SYNTH_GATEWAY_KEY_ONE',
            usageSource: 'vercel-ai-gateway',
            confidence: 'high',
          },
          gw2: {
            id: 'gw2',
            harness: 'codex',
            accountKey: 'gw2',
            apiKeyEnv: 'SYNTH_GATEWAY_KEY_TWO',
            usageSource: 'vercel-ai-gateway',
            confidence: 'high',
          },
        },
      })
    })
    const gatewayDeps = (fetchMock: typeof fetch): UsageReaderDeps => ({
      ...deps,
      reader: undefined,
      fetch: fetchMock,
    })
    const bearerOf = (init?: RequestInit) =>
      new Headers(init?.headers).get('authorization')

    it('keeps two gateway instances with their own keys as two accounts', async () => {
      const fetchMock = vi.fn(
        async (_url: string | URL | Request, init?: RequestInit) =>
          new Response(
            bearerOf(init) === 'Bearer synthetic-one'
              ? credits('0.5')
              : credits('2', { balance: '3' }),
            { status: 200 }
          )
      )
      const { snapshot, readings } = await collectUsageSnapshot(
        gatewayDeps(fetchMock as typeof fetch),
        {
          routes: gatewayRoutes,
          now: () => 1000,
          record: true,
        }
      )
      expect(
        fetchMock.mock.calls.map(([, init]) => bearerOf(init)).sort()
      ).toEqual(['Bearer synthetic-one', 'Bearer synthetic-two'])
      expect(snapshot.accounts).toHaveLength(2)
      const [one, two] = snapshot.accounts
      expect(one!.accountRef).not.toBe(two!.accountRef)
      const totalOf = (account: typeof one) =>
        account!.windows.find(
          (window) => window.rawId === 'vercel-gateway:total'
        )
      const balanceOf = (account: typeof one) =>
        account!.windows.find(
          (window) => window.rawId === 'vercel-gateway:balance'
        )
      expect([totalOf(one)?.used, totalOf(two)?.used].sort()).toEqual([0.5, 2])
      expect([balanceOf(one)?.limit, balanceOf(two)?.limit].sort()).toEqual([
        0, 3,
      ])
      expect(new Set(readings.map((reading) => reading.accountRef))).toEqual(
        new Set([one!.accountRef, two!.accountRef])
      )
      for (const account of snapshot.accounts)
        expect(account.windows.map((window) => window.rawId).sort()).toEqual([
          'vercel-gateway:balance',
          'vercel-gateway:pass',
          'vercel-gateway:total',
          'vercel-gateway:window',
        ])
      // Each account's rows are its own in the ledger.
      const stored = await deps.ledger.cached()
      expect(
        stored.filter((stored) => stored.accountRef === one!.accountRef)
      ).toHaveLength(4)
      expect(
        stored.filter((stored) => stored.accountRef === two!.accountRef)
      ).toHaveLength(4)
    })

    it('marks an expired USD window as needing verification and reads again; it never assumes a refill', async () => {
      const ok = vi.fn(
        async () => new Response(credits('0.5'), { status: 200 })
      )
      const only = { gw1: gatewayRoutes.gw1! }
      await collectUsageSnapshot(gatewayDeps(ok as typeof fetch), {
        routes: only,
        readerState: state,
        now: () => 1000,
        record: true,
      })
      expect(ok).toHaveBeenCalledOnce()
      // Past the window's reset at 18 000 s, the provider is unreachable.
      const down = vi.fn(
        async () => new Response('bad gateway', { status: 502 })
      )
      const { snapshot } = await collectUsageSnapshot(
        gatewayDeps(down as typeof fetch),
        {
          routes: only,
          readerState: state,
          now: () => 18_100,
          record: true,
        }
      )
      expect(down).toHaveBeenCalled()
      const window = snapshot.accounts[0]!.windows.find(
        (entry) => entry.rawId === 'vercel-gateway:window'
      )!
      expect(window).toMatchObject({
        state: 'needs-verification',
        quota: 'unknown',
        used: 0.5,
        usedPercent: 50,
      })
      const pass = snapshot.accounts[0]!.windows.find(
        (entry) => entry.rawId === 'vercel-gateway:pass'
      )!
      expect(pass.state).toBe('available')
      expect(formatUsageSnapshot(snapshot)).toContain(
        'vercel-gateway/five_hour: needs verification'
      )
    })

    const cardOf = (
      account: { windows: unknown; account: string },
      now: number
    ) =>
      gatewayUsageCard(
        {
          windows: account.windows,
          label: account.account,
          displayName: null,
        } as Parameters<typeof gatewayUsageCard>[0],
        now
      )
    const only = { gw1: gatewayRoutes.gw1! }

    it('clears the window and pass rows when a good read stops reporting a pass', async () => {
      await collectUsageSnapshot(
        gatewayDeps(
          vi.fn(
            async () => new Response(credits('0.5'), { status: 200 })
          ) as typeof fetch
        ),
        {
          routes: only,
          readerState: state,
          now: () => 1000,
          record: true,
        }
      )
      const noPass = vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              balance: '2',
              total_used: '0.5',
              token_pass: null,
            }),
            { status: 200 }
          )
      )
      const { snapshot, readings } = await collectUsageSnapshot(
        gatewayDeps(noPass as typeof fetch),
        {
          routes: only,
          readerState: state,
          now: () => 1400,
          record: true,
        }
      )
      expect(
        readings
          .filter((reading) => reading.cleared)
          .map((reading) => reading.rawId)
          .sort()
      ).toEqual(['vercel-gateway:pass', 'vercel-gateway:window'])
      expect(
        snapshot.accounts[0]!.windows.map((window) => window.rawId).sort()
      ).toEqual(['vercel-gateway:balance', 'vercel-gateway:total'])
      expect(cardOf(snapshot.accounts[0]!, 1400)).toMatchObject({
        label: 'AI Gateway credits',
      })
      // The clear survives in the ledger, so a replay of the old rows does not bring the pass back.
      const stored = await deps.ledger.cached()
      expect(
        stored
          .filter((row) => row.rawId === 'vercel-gateway:pass')
          .every((row) => row.cleared)
      ).toBe(true)
    })

    it('clears every row when a good read reports nothing at all', async () => {
      await collectUsageSnapshot(
        gatewayDeps(
          vi.fn(
            async () => new Response(credits('0.5'), { status: 200 })
          ) as typeof fetch
        ),
        {
          routes: only,
          readerState: state,
          now: () => 1000,
          record: true,
        }
      )
      const empty = vi.fn(async () => new Response('{}', { status: 200 }))
      const { snapshot, readings } = await collectUsageSnapshot(
        gatewayDeps(empty as typeof fetch),
        {
          routes: only,
          readerState: state,
          now: () => 1400,
          record: true,
        }
      )
      expect(readings).toHaveLength(4)
      expect(readings.every((reading) => reading.cleared)).toBe(true)
      expect(snapshot.accounts[0]?.windows ?? []).toEqual([])
    })

    it('keeps only the new window row when its span changes from 5 to 24 hours', async () => {
      await collectUsageSnapshot(
        gatewayDeps(
          vi.fn(
            async () => new Response(credits('0.5'), { status: 200 })
          ) as typeof fetch
        ),
        {
          routes: only,
          readerState: state,
          now: () => 1000,
          record: true,
        }
      )
      const daily = JSON.stringify({
        total_used: '0.5',
        token_pass: {
          granted: '5',
          remaining: '4.5',
          resets_at: '1970-02-01T00:00:00.000Z',
          window: {
            limit: '1',
            used: '0.5',
            started_at: '1970-01-01T00:00:00.000Z',
            resets_at: '1970-01-02T00:00:00.000Z',
          },
        },
      })
      const { snapshot } = await collectUsageSnapshot(
        gatewayDeps(
          vi.fn(
            async () => new Response(daily, { status: 200 })
          ) as typeof fetch
        ),
        {
          routes: only,
          readerState: state,
          now: () => 1400,
          record: true,
        }
      )
      const windows = snapshot.accounts[0]!.windows.filter(
        (window) => window.rawId === 'vercel-gateway:window'
      )
      expect(windows.map((window) => window.windowMinutes)).toEqual([1440])
      const card = cardOf(snapshot.accounts[0]!, 1400)!
      expect(card.rows.filter((row) => row.kind === 'window')).toHaveLength(1)
      expect(card.rows.find((row) => row.kind === 'window')!.title).toBe(
        '24-hour usage'
      )
    })

    it('clears nothing when a later read answers HTTP 500', async () => {
      await collectUsageSnapshot(
        gatewayDeps(
          vi.fn(
            async () => new Response(credits('0.5'), { status: 200 })
          ) as typeof fetch
        ),
        {
          routes: only,
          readerState: state,
          now: () => 1000,
          record: true,
        }
      )
      const down = vi.fn(
        async () => new Response('server error', { status: 500 })
      )
      const { snapshot, readings } = await collectUsageSnapshot(
        gatewayDeps(down as typeof fetch),
        {
          routes: only,
          readerState: state,
          now: () => 1400,
          record: true,
        }
      )
      expect(readings.some((reading) => reading.cleared)).toBe(false)
      expect(snapshot.accounts[0]!.windows).toHaveLength(4)
      for (const window of snapshot.accounts[0]!.windows)
        expect(window).toMatchObject({ status: 'unreadable', observedAt: 1000 })
    })

    it('keeps the last successful gateway rows with their age when a read fails', async () => {
      const only = { gw1: gatewayRoutes.gw1! }
      await collectUsageSnapshot(
        gatewayDeps(
          vi.fn(
            async () => new Response(credits('0.5'), { status: 200 })
          ) as typeof fetch
        ),
        {
          routes: only,
          readerState: state,
          now: () => 1000,
          record: true,
        }
      )
      const failing = vi.fn(
        async () => new Response('bad gateway', { status: 502 })
      )
      const { snapshot } = await collectUsageSnapshot(
        gatewayDeps(failing as typeof fetch),
        {
          routes: only,
          readerState: state,
          now: () => 1400,
          record: true,
        }
      )
      expect(failing).toHaveBeenCalledOnce()
      const account = snapshot.accounts[0]!
      expect(account).toMatchObject({
        lastError: { reason: 'reader-failed', at: 1400 },
        lastSuccessAt: 1000,
        collectorHealth: 'failing',
      })
      expect(account.windows).toHaveLength(4)
      for (const window of account.windows)
        expect(window).toMatchObject({
          observedAt: 1000,
          ageSeconds: 400,
          status: 'unreadable',
          reason: 'reader-failed',
        })
      expect(
        account.windows.find(
          (window) => window.rawId === 'vercel-gateway:total'
        )
      ).toMatchObject({ used: 0.5 })
      expect(await deps.ledger.cached()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            rawId: 'vercel-gateway:total',
            used: 0.5,
            observedAt: 1000,
            unreadableReason: 'reader-failed',
          }),
        ])
      )
    })
  })
})
