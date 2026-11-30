import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { UsageRead } from './usage-collector.js'
import { bucketStatus, normalizeLedgerRow, UsageLedger } from './usage-ledger.js'
import type { LaunchProfileEntry } from './profiles.js'
import { collectUsageSnapshot, formatUsageSnapshot, usageRefreshDelay, type UsageReaderState } from './usage-snapshot.js'
import type { UsageReaderDeps } from './usage-preflight.js'

const row = normalizeLedgerRow({
  harnessKey: 'agy', accountRef: 'agy1', bucket: 'gemini', windowKind: 'weekly',
  scopeModel: null, windowMinutes: 10080, state: 'exhausted', provenance: 'reported',
  usedPercent: 100, resetsAt: 2000, observedAt: 1000,
})

describe('usage snapshots', () => {
  let home: string
  let deps: UsageReaderDeps
  let profiles: Record<string, LaunchProfileEntry>
  let state: UsageReaderState
  const reader = vi.fn<NonNullable<UsageReaderDeps['reader']>>()
  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), '876-usage-snapshot-'))
    deps = {
      host: { homeDir: home, platform: 'linux', pathDirs: [], pathSeparator: ':' },
      ledger: new UsageLedger({ homeDir: home }),
      run: vi.fn(),
      reader: reader.mockReset(),
    }
    profiles = { gemini: { harness: 'agy', account: 'agy1', model: 'gemini', env: { HOME: home } } }
    state = new Map()
  })
  afterEach(() => rm(home, { recursive: true, force: true }))

  it('clears only missing windows from a complete read and retains the clear on an older replay', async () => {
    const old = { ...row, state: 'available' as const }
    const missing = { ...old, bucket: 'claude', windowKind: 'five_hour' }
    await deps.ledger.record([old, missing])
    reader.mockResolvedValue({ status: 'read', rows: [{ ...old, observedAt: 1300 }] })
    const { readings, snapshot } = await collectUsageSnapshot(deps, { profiles, now: () => 1300 })
    expect(readings).toEqual([
      expect.objectContaining({ windowKind: 'weekly', observedAt: 1300 }),
      expect.objectContaining({ windowKind: 'five_hour', observedAt: 1300, cleared: true }),
    ])
    expect(snapshot.accounts[0]?.windows.map((window) => window.windowKind)).toEqual(['weekly'])
    await deps.ledger.record(readings)
    await deps.ledger.record([missing])
    const { harnessKey, accountRef, bucket } = missing
    expect(bucketStatus(await deps.ledger.cached(), { harnessKey, accountRef, bucket }, 1301)).toMatchObject({
      state: 'unknown', observedAt: 1300,
    })
    reader.mockResolvedValue({ status: 'failed' })
    const failed = await collectUsageSnapshot(deps, { profiles, now: () => 1301 })
    expect(failed.readings).toEqual([])
    expect(failed.snapshot.accounts[0]?.windows.map((window) => window.windowKind)).toEqual(['weekly'])
  })

  it('reads an account only when the server grants this machine its lease', async () => {
    reader.mockResolvedValue({ status: 'read', rows: [{ ...row, state: 'available', observedAt: 1500 }] })
    const lease = vi.fn<NonNullable<UsageReaderDeps['lease']>>()
    deps.lease = lease
    lease.mockResolvedValueOnce(new Set())
    const held = await collectUsageSnapshot(deps, { profiles, now: () => 1500, record: true })
    expect(lease).toHaveBeenCalledWith(['agy1'], undefined)
    expect(reader).not.toHaveBeenCalled()
    expect(held.snapshot.accounts[0]).toMatchObject({ collectorHealth: 'paused' })
    lease.mockResolvedValueOnce(new Set(['agy1']))
    await collectUsageSnapshot(deps, { profiles, now: () => 1500, record: true })
    expect(reader).toHaveBeenCalledOnce()
  })

  it('reads on its own when the lease cannot be asked, and never asks for a status view', async () => {
    reader.mockResolvedValue({ status: 'read', rows: [{ ...row, state: 'available', observedAt: 1500 }] })
    const lease = vi.fn<NonNullable<UsageReaderDeps['lease']>>().mockResolvedValue(null)
    deps.lease = lease
    await collectUsageSnapshot(deps, { profiles, now: () => 1500, record: true })
    expect(reader).toHaveBeenCalledOnce()
    lease.mockClear()
    await collectUsageSnapshot(deps, { profiles, now: () => 1600 })
    expect(lease).not.toHaveBeenCalled()
  })

  it('avoids reading a spent account until five minutes before reset', async () => {
    await deps.ledger.record([row, {
      ...row, windowKind: 'five_hour', state: 'available', usedPercent: 20,
    }])
    reader.mockResolvedValue({ status: 'read', rows: [{ ...row, observedAt: 1700 }] })
    const paused = await collectUsageSnapshot(deps, { profiles, readerState: state, now: () => 1699 })
    expect(reader).not.toHaveBeenCalled()
    expect(paused.snapshot.accounts[0]).toMatchObject({ collectorHealth: 'paused', quota: 'exhausted' })
    await collectUsageSnapshot(deps, { profiles, readerState: state, now: () => 1700 })
    expect(reader).toHaveBeenCalledOnce()
  })

  it('reads an account with another available bucket and labels an expired window', async () => {
    const expired = { ...row, resetsAt: 1200 }
    await deps.ledger.record([
      expired,
      { ...row, bucket: 'claude', state: 'available', usedPercent: 20 },
    ])
    reader.mockResolvedValue({ status: 'failed' })
    const { snapshot } = await collectUsageSnapshot(deps, { profiles, readerState: state, now: () => 1300 })
    expect(reader).toHaveBeenCalledOnce()
    expect(snapshot.accounts[0]).toMatchObject({
      quota: 'available', freshness: 'fresh', collectorHealth: 'failing', authentication: 'unknown',
      windows: [expect.objectContaining({ state: 'needs-verification', quota: 'unknown' }), expect.objectContaining({ quota: 'available' })],
    })
    expect(formatUsageSnapshot(snapshot)).toContain('gemini/weekly: needs verification')
    expect(formatUsageSnapshot(snapshot)).not.toContain('100% used')
  })

  it('refreshes available buckets without advancing a deferred bucket returned by the same status command', async () => {
    const available = { ...row, bucket: 'claude', state: 'available' as const, usedPercent: 20 }
    await deps.ledger.record([row, available])
    reader.mockResolvedValue({ status: 'read', rows: [
      { ...row, observedAt: 1600 },
      { ...available, observedAt: 1600, usedPercent: 25 },
    ] })
    const { readings, snapshot } = await collectUsageSnapshot(deps, { profiles, readerState: state, now: () => 1600 })
    expect(reader).toHaveBeenCalledOnce()
    expect(readings).toEqual([{ ...available, observedAt: 1600, usedPercent: 25 }])
    expect(snapshot.accounts[0]?.windows).toMatchObject([
      { bucket: 'gemini', observedAt: 1000 },
      { bucket: 'claude', observedAt: 1600 },
    ])
  })

  it('backs off failing readers independently and stops retrying a signed-out installation', async () => {
    profiles.other = { ...profiles.gemini!, account: 'agy2', env: { HOME: join(home, 'agy2-home') } }
    reader.mockImplementation(async (subject) => subject.accountRef === 'agy1'
      ? { status: 'auth-required' } : { status: 'failed' })
    const first = await collectUsageSnapshot(deps, { profiles, readerState: state, now: () => 1000 })
    expect(first.snapshot.accounts).toMatchObject([
      { authentication: 'auth-required', collectorHealth: 'healthy', quota: 'unknown', freshness: 'stale' },
      { authentication: 'unknown', collectorHealth: 'failing', quota: 'unknown', freshness: 'stale' },
    ])
    await collectUsageSnapshot(deps, { profiles, readerState: state, now: () => 1299 })
    expect(reader).toHaveBeenCalledTimes(2)
    await collectUsageSnapshot(deps, { profiles, readerState: state, now: () => 1300 })
    expect(reader).toHaveBeenCalledTimes(3)
    expect(reader.mock.lastCall?.[0].accountRef).toBe('agy2')
  })

  it('runs at most one reader across overlapping snapshots', async () => {
    let started: () => void = () => {}
    let complete: (result: UsageRead) => void = () => {}
    const ready = new Promise<void>((resolve) => { started = resolve })
    reader.mockImplementation(() => new Promise<UsageRead>((resolve) => {
      complete = resolve
      started()
    }))
    const first = collectUsageSnapshot(deps, { profiles, now: () => 1000 })
    await ready
    try {
      const second = await collectUsageSnapshot(deps, { profiles, now: () => 1000 })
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
})
