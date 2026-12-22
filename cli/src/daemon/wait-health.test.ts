import type { AgentSession, ExecutionReport } from '@876/projects'
import type { DaemonProcessSummary } from '@876/projects/agent-daemon'
import type { AgentRouteHealth } from '@876/projects/route-health'
import { describe, expect, it } from 'vitest'

import type { LedgerRow } from './usage-ledger.js'
import {
  evaluateAccountQuota,
  finalReportEvent,
  latestWorkerActivityMs,
  parseWaitDurationMs,
  routeScopeMatchesWorker,
} from './wait-health.js'

const ledgerRow = (overrides: Partial<LedgerRow>): LedgerRow => ({
  harnessKey: 'agy',
  accountRef: 'acct_agy3',
  bucket: 'gemini',
  windowKind: 'daily',
  windowMinutes: 1440,
  scope: 'account',
  rawId: null,
  scopeModel: null,
  unit: 'percent',
  used: 100,
  limit: 100,
  state: 'exhausted',
  provenance: 'reader',
  confidence: 'high',
  usedPercent: 100,
  resetsAt: 2000,
  observedAt: 1500,
  ...overrides,
})

const quotaRoute = (overrides: Partial<AgentRouteHealth>): AgentRouteHealth => ({
  id: 'local:agy|acct_agy3|*|gemini',
  scopeKey: 'agy|acct_agy3|*|gemini',
  harnessKey: 'agy',
  accountRef: 'acct_agy3',
  model: null,
  bucket: 'gemini',
  status: 'suspended',
  reason: 'quota',
  resetAt: 2000,
  detail: 'Individual quota reached',
  observedByExecutionId: 'agex_other',
  observedAt: 1500,
  createdAt: 1500,
  updatedAt: 1500,
  ...overrides,
})

describe('parseWaitDurationMs', () => {
  it('parses milliseconds and suffixed durations including zero', () => {
    expect(parseWaitDurationMs('0')).toBe(0)
    expect(parseWaitDurationMs('5000')).toBe(5000)
    expect(parseWaitDurationMs('250ms')).toBe(250)
    expect(parseWaitDurationMs('30s')).toBe(30_000)
    expect(parseWaitDurationMs('5m')).toBe(300_000)
    expect(parseWaitDurationMs('1.5h')).toBe(5_400_000)
  })

  it('rejects empty, negative, or non-duration values', () => {
    for (const raw of ['', '   ', '-5', '-10s', 'abc', '10d', 'NaN']) {
      expect(parseWaitDurationMs(raw), raw).toBeNull()
    }
  })
})

describe('evaluateAccountQuota', () => {
  it('reports exhaustion when ledger or quota route was observed at or after sinceSec', () => {
    const fromLedger = evaluateAccountQuota(
      [ledgerRow({ observedAt: 1500, resetsAt: 2000 })],
      [],
      { harness: 'agy', accountRef: 'acct_agy3', model: 'gemini-4-neon', sinceSec: 1400 },
      1600
    )
    expect(fromLedger).toMatchObject({
      exhausted: true,
      observedAt: 1500,
      resetsAt: 2000,
    })

    const fromRoute = evaluateAccountQuota(
      [],
      [quotaRoute({ observedAt: 1500, resetAt: 2000 })],
      { harness: 'agy', accountRef: 'acct_agy3', model: 'gemini-4-neon', sinceSec: 1500 },
      1600
    )
    expect(fromRoute).toMatchObject({
      exhausted: true,
      observedAt: 1500,
      resetsAt: 2000,
      detail: 'Individual quota reached',
    })
  })

  it('ignores stale exhaustions observed before sinceSec or after resetAt has passed', () => {
    const stale = evaluateAccountQuota(
      [ledgerRow({ observedAt: 1200, resetsAt: 2000 })],
      [quotaRoute({ observedAt: 1200, resetAt: 2000 })],
      { harness: 'agy', accountRef: 'acct_agy3', model: 'gemini-4-neon', sinceSec: 1400 },
      1600
    )
    expect(stale.exhausted).toBe(false)

    const resetPassed = evaluateAccountQuota(
      [ledgerRow({ observedAt: 1500, resetsAt: 1550 })],
      [quotaRoute({ observedAt: 1500, resetAt: 1550 })],
      { harness: 'agy', accountRef: 'acct_agy3', model: 'gemini-4-neon', sinceSec: 1400 },
      1600
    )
    expect(resetPassed.exhausted).toBe(false)
  })

  it('does not trigger when a newer available reading supersedes an older route suspension', () => {
    const recovered = evaluateAccountQuota(
      [
        ledgerRow({
          state: 'available',
          usedPercent: 10,
          observedAt: 1550,
          resetsAt: 2000,
        }),
      ],
      [quotaRoute({ observedAt: 1500, resetAt: 2000 })],
      { harness: 'agy', accountRef: 'acct_agy3', model: 'gemini-4-neon', sinceSec: 1400 },
      1600
    )
    expect(recovered.exhausted).toBe(false)
  })

  it('normalizes catalog harness keys (antigravity, claude-code, codex-cli) against launch-key rows and routes', () => {
    const fromCatalogAgy = evaluateAccountQuota(
      [ledgerRow({ harnessKey: 'agy', observedAt: 1500, resetsAt: 2000 })],
      [],
      {
        harness: 'antigravity',
        accountRef: 'acct_agy3',
        model: 'gemini-4-neon',
        sinceSec: 1400,
      },
      1600
    )
    expect(fromCatalogAgy).toMatchObject({
      exhausted: true,
      bucket: 'gemini',
      observedAt: 1500,
    })

    const fromCatalogClaude = evaluateAccountQuota(
      [],
      [
        quotaRoute({
          id: 'local:claude|acct_c1|*|claude',
          scopeKey: 'claude|acct_c1|*|claude',
          harnessKey: 'claude',
          accountRef: 'acct_c1',
          bucket: 'claude',
          observedAt: 1500,
          resetAt: 2000,
        }),
      ],
      {
        harness: 'claude-code',
        accountRef: 'acct_c1',
        model: 'claude-sonnet-5-5',
        sinceSec: 1400,
      },
      1600
    )
    expect(fromCatalogClaude).toMatchObject({
      exhausted: true,
      bucket: 'claude',
    })
  })
})

describe('routeScopeMatchesWorker', () => {
  it('matches a worker that carries the first 12 characters of the reference', () => {
    const full = `ffcf86c807cd${'a'.repeat(52)}`
    expect(
      routeScopeMatchesWorker(`agy|${full}|*|gemini`, {
        harness: 'agy',
        accountRef: full.slice(0, 12),
        model: 'gemini-4-neon',
      })
    ).toBe(true)
  })

  it('matches exact account and bucket and rejects mismatched accounts or buckets', () => {
    expect(
      routeScopeMatchesWorker('agy|acct_agy3|*|gemini', {
        harness: 'agy',
        accountRef: 'acct_agy3',
        model: 'gemini-4-neon',
      })
    ).toBe(true)
    expect(
      routeScopeMatchesWorker('agy|acct_agy3|*|gemini', {
        harness: 'antigravity',
        accountRef: 'acct_agy3',
        model: 'gemini-4-neon',
      })
    ).toBe(true)
    expect(
      routeScopeMatchesWorker('agy|acct_agy2|*|gemini', {
        harness: 'agy',
        accountRef: 'acct_agy3',
        model: 'gemini-4-neon',
      })
    ).toBe(false)
    expect(
      routeScopeMatchesWorker('agy|acct_agy3|*|claude', {
        harness: 'agy',
        accountRef: 'acct_agy3',
        model: 'gemini-4-neon',
      })
    ).toBe(false)
  })
})

describe('latestWorkerActivityMs', () => {
  it('uses the newest real worker activity and ignores processHeartbeatAt', () => {
    const local = {
      startedAt: 1_000,
      lastActivityAt: 2_000,
    } as DaemonProcessSummary
    const session = {
      startedAt: new Date(1_000).toISOString(),
      lastActivityAt: new Date(3_000).toISOString(),
      processHeartbeatAt: new Date(999_000).toISOString(),
      runtimeSummary: {
        lastActivityAt: new Date(4_000).toISOString(),
      },
    } as unknown as AgentSession

    expect(latestWorkerActivityMs(local, session, undefined, 500)).toBe(4_000)
  })

  it('falls back to fallbackMs when neither local nor API exposes any timestamp', () => {
    expect(latestWorkerActivityMs(null, null, undefined, 12_345)).toBe(12_345)
  })
})

describe('finalReportEvent', () => {
  it('returns a report-final event for a non-recovery final report even while connected', () => {
    const session = {
      id: 'agex_1',
      parentId: 'agex_p',
      state: 'active',
      endedAt: null,
      processStatus: 'connected',
      endReason: null,
      report: {
        id: 'rep_final',
        status: 'final',
        result: 'completed',
        title: 'Implementation report',
        summary: 'All tests pass',
        submittedAt: '2026-12-01T14:00:00Z',
      },
    } as unknown as AgentSession

    expect(finalReportEvent(session)).toEqual({
      seq: 0,
      executionId: 'agex_1',
      parentExecutionId: 'agex_p',
      runtimeStatus: 'reported',
      endReason: 'completed',
      waitReason: 'report-final',
      endDetail: 'All tests pass',
      reportId: 'rep_final',
    })
  })

  it('ignores partial reports and synthetic recovery reports', () => {
    const partial = {
      id: 'agex_1',
      parentId: 'agex_p',
      state: 'active',
      endedAt: null,
      processStatus: 'connected',
      report: {
        id: 'rep_partial',
        status: 'partial',
        result: 'partial',
        title: 'Checkpoint',
        submittedAt: '2026-12-01T14:00:00Z',
      },
    } as unknown as AgentSession
    expect(finalReportEvent(partial)).toBeNull()

    const synthetic = {
      id: 'agex_1',
      parentId: 'agex_p',
      state: 'active',
      endedAt: null,
      processStatus: 'connected',
      report: {
        id: 'rep_synth',
        status: 'final',
        result: 'partial',
        title: 'Recovery report (synthetic): quota reached',
        submittedAt: '2026-12-01T14:00:00Z',
      },
    } as unknown as AgentSession
    expect(finalReportEvent(synthetic)).toBeNull()
  })

  it('uses fallback reports list when session.report is undefined', () => {
    const reports = [
      {
        id: 'rep_from_list',
        executionId: 'agex_list',
        kind: 'implementation',
        status: 'final',
        result: 'completed',
        summary: 'Filed via reports endpoint',
      },
    ] as unknown as ExecutionReport[]

    expect(finalReportEvent(null, reports, 'agex_list', 'agex_p')).toMatchObject(
      {
        executionId: 'agex_list',
        parentExecutionId: 'agex_p',
        runtimeStatus: 'reported',
        endReason: 'completed',
        waitReason: 'report-final',
        reportId: 'rep_from_list',
      }
    )
  })
})
