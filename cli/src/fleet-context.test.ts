import { describe, expect, it } from 'vitest'
import type { FleetStatus } from '@876/projects'
import { buildFleetContext, formatFleetContext } from './fleet-context.js'

const now = 100_000
const fleet: FleetStatus = {
  object: 'fleet',
  machines: [],
  protectedRules: [],
  suspendedRoutes: [],
  accounts: [
    {
      accountRef: 'agy3',
      label: 'agy3',
      providerKey: 'google',
      kind: 'subscription',
      status: 'active',
      machines: [],
      stale: true,
      tightestWindow: null,
      suspendedModels: [],
      nextAvailableAt: null,
      windows: [
        {
          harnessKey: 'agy',
          accountRef: 'agy3',
          bucket: 'gemini',
          windowKind: 'weekly',
          windowMinutes: 10080,
          scope: 'account',
          rawId: null,
          scopeModel: null,
          unit: 'percent',
          used: 1,
          limit: 100,
          usedPercent: 1,
          state: 'available',
          provenance: 'reported',
          confidence: 'high',
          observedAt: now - 10000,
          observedOnMachineId: null,
          resetsAt: now + 100,
          resetsIn: 100,
          unreadableReason: 'reader-failed',
          unreadableAt: now - 50,
        },
      ],
    },
  ],
}

describe('fleet context', () => {
  it('shows the error of a failed read before the old number, labelled with its age', () => {
    const text = formatFleetContext(buildFleetContext(fleet, now))
    expect(text).toContain('error reader-failed (1970-01-02T03:45:50.000Z); old reading 1% used, 2h47m old')
  })

  it('shows a failed stale reader as unknown with its age and error', () => {
    expect(buildFleetContext(fleet, now).accounts[0]).toMatchObject({
      state: 'unknown',
      collectorHealth: 'failing',
      ageSeconds: 10000,
      error: 'reader-failed',
      windows: [{ state: 'unknown', usedPercent: null }],
    })
    expect(formatFleetContext(buildFleetContext(fleet, now))).toContain('reader-failed (1970-01-02T03:45:50.000Z)')
  })
  it('labels readings older than five minutes stale for orchestration advice', () => {
    const account = fleet.accounts[0]!
    const reading = {
      ...account.windows[0]!,
      observedAt: now - 301,
      unreadableReason: undefined,
      unreadableAt: undefined,
    }
    const data = {
      ...fleet,
      accounts: [{ ...account, stale: false, windows: [reading] }],
    }
    expect(buildFleetContext(data, now).accounts[0]).toMatchObject({
      state: 'unknown',
      error: 'stale reading',
      windows: [{ usedPercent: null, ageSeconds: 301 }],
    })
  })
  it('keeps failure-learned exhaustion through the reset', () => {
    const withFailure: FleetStatus = {
      ...fleet,
      suspendedRoutes: [
        {
          id: 'refusal',
          scopeKey: 'refusal',
          harnessKey: 'agy',
          accountRef: 'agy3',
          model: null,
          bucket: 'gemini',
          status: 'suspended',
          reason: 'quota',
          resetAt: now + 100,
          detail: 'Quota reached',
          observedAt: now - 10,
          observedByExecutionId: null,
          createdAt: now - 10,
          updatedAt: now - 10,
        },
      ],
    }
    expect(buildFleetContext(withFailure, now).accounts[0]).toMatchObject({
      state: 'exhausted',
      windows: [{ state: 'exhausted', usedPercent: 100 }],
    })
    expect(buildFleetContext(withFailure, now + 100).accounts[0]).toMatchObject(
      { state: 'unknown' }
    )
  })
  it('shows online machine capacity and runtime health, and suppresses offline capacity', () => {
    const machine = {
      id: 'm1',
      label: 'powerhouse',
      online: true,
      draining: false,
      snapshot: {
        availableMemoryBytes: 8 * 1024 ** 3,
        workerHeadroom: { workers: 2 },
      },
      facts: {
        runtimes: [
          { kind: 'rex', version: '1.0.1', apiRevision: 31, healthy: true },
        ],
      },
      agents: [],
      sampledAt: now - 60,
    } as unknown as FleetStatus['machines'][number]
    const context = buildFleetContext(
      {
        ...fleet,
        machines: [machine, { ...machine, id: 'm2', online: false }],
      },
      now
    )
    expect(context.machines).toMatchObject([
      {
        availableMemoryBytes: 8 * 1024 ** 3,
        runningWorkers: 2,
        runtimeHealth: [{ kind: 'rex', healthy: true }],
      },
      { availableMemoryBytes: null, runningWorkers: null, runtimeHealth: [] },
    ])
  })
  it('makes an unavailable fleet explicit', () => {
    expect(buildFleetContext(null, now)).toMatchObject({
      error: 'Fleet could not be read',
      accounts: [],
      machines: [],
    })
  })
})
