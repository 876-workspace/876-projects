import { machinesSummary, quotaCheckIn } from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  buildFleetContext,
  formatFleetContext,
} from '../../../../../../cli/src/fleet-context.js'

// The fake applies the `retiredAt: null` filters a database would, so a query
// that forgets one returns the retired machine and fails these tests.
const { database, tables } = vi.hoisted(() => {
  const tables = {
    machines: [] as Record<string, unknown>[],
    accounts: [] as Record<string, unknown>[],
    snapshots: [] as Record<string, unknown>[],
  }
  const live =
    (where: { retiredAt?: null }) => (row: { retiredAt?: unknown }) =>
      where.retiredAt !== null || row.retiredAt == null
  const transaction = {
    $executeRaw: vi.fn(),
    machine: {
      findMany: vi.fn(async ({ where }) =>
        tables.machines.filter((row) =>
          where.OR.some(
            (match: { id?: string; label?: string }) =>
              row.id === match.id || row.label === match.label
          )
        )
      ),
      updateMany: vi.fn(async ({ where, data }) => {
        const row = tables.machines.find((entry) => entry.id === where.id)!
        Object.assign(row, data)
        return { count: 1 }
      }),
    },
    machineEnrollment: { updateMany: vi.fn() },
    accountCollectionLease: { deleteMany: vi.fn() },
  }
  return {
    tables,
    database: {
      machine: {
        findMany: vi.fn(async ({ where }) =>
          tables.machines.filter(live(where))
        ),
      },
      account: {
        findMany: vi.fn(async ({ include }) =>
          tables.accounts.map((account) => ({
            ...account,
            instances: (account.instances as { machineId: string }[]).filter(
              (instance) =>
                live(include.instances.where.machine)(
                  tables.machines.find(
                    (machine) => machine.id === instance.machineId
                  ) ?? {}
                )
            ),
          }))
        ),
      },
      executionRuntimeBinding: { findMany: vi.fn(async () => []) },
      agentLimitSnapshot: { findMany: vi.fn(async () => tables.snapshots) },
      $transaction: vi.fn(async (run) => run(transaction)),
    },
  }
})

vi.mock('../../../db/index.js', () => ({ prisma: database }))
vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: vi.fn(async () => ({
    data: { id: 'tenant' },
    error: null,
  })),
}))
vi.mock('../delivery.route-health-service.js', () => ({
  listRouteHealth: vi.fn(async () => ({ data: [], error: null })),
}))
vi.mock('../delivery.locks-repository.js', () => ({
  list: vi.fn(async () => []),
}))
vi.mock('../delivery.usage-history.js', () => ({
  readAccountTrends: vi.fn(
    async () =>
      new Map([
        [
          'a'.repeat(64),
          {
            history: [],
            collector: { machineId: 'mch_old', expiresAt: 5000 },
          },
        ],
      ])
  ),
}))
vi.mock('../delivery.account-plan.js', () => ({
  loadAccountPlansByIds: vi.fn(async () => new Map()),
}))

import { serializeDaemonCommand } from '../delivery.commands-service.js'
import { listAccounts } from '../delivery.accounts-service.js'
import {
  fleetStatus,
  resolveAvailableTargetMachine,
} from '../delivery.machine-service.js'
import { retireMachine } from '../delivery.machine-repository.js'

const machine = (id: string, label: string) => ({
  id,
  tenantId: 'tenant',
  label,
  role: 'agents',
  facts: null,
  osFingerprint: id,
  snapshot: null,
  sampledAt: 1000n,
  lastHeartbeatAt: 1000n,
  inventories: null,
  observedProcesses: null,
  draining: false,
  createdAt: 1n,
  updatedAt: 1n,
  retiredAt: null,
})

beforeEach(async () => {
  tables.machines = [
    machine('mch_old', 'old-box'),
    machine('mch_new', 'new-box'),
  ]
  tables.accounts = [
    {
      id: 'acct',
      accountRef: 'a'.repeat(64),
      providerKey: 'anthropic',
      label: 'claude',
      kind: 'subscription',
      status: 'active',
      planLabel: 'Pro',
      createdAt: 1n,
      updatedAt: 1n,
      instances: ['mch_old', 'mch_new'].map((machineId) => ({
        id: machineId,
        accountId: 'acct',
        machineId,
        harnessKey: 'claude',
        configLocation: '~/.claude',
        lastSeenAt: 1000n,
        createdAt: 1n,
        updatedAt: 1n,
      })),
    },
  ]
  tables.snapshots = [
    {
      harnessKey: 'claude',
      accountRef: 'a'.repeat(64),
      bucket: 'claude',
      windowKind: 'five_hour',
      windowMinutes: 300,
      scopeModel: null,
      usedPercent: 10,
      state: 'available',
      provenance: 'reported',
      resetsAt: null,
      observedAt: 1000n,
      observedOnMachineId: 'mch_old',
    },
  ]
  expect(await retireMachine('tenant', 'old-box', 1050n)).toBe('retired')
})

describe('a retired machine', () => {
  it('is absent from status, account lists and session start text', async () => {
    const fleet = await fleetStatus('org', undefined, 1100)
    expect(fleet.data?.machines.map((row) => row.label)).toEqual(['new-box'])
    expect(JSON.stringify(fleet.data)).not.toMatch(/mch_old|old-box/)
    expect(
      [
        machinesSummary(fleet.data!),
        quotaCheckIn(fleet.data!.accounts, 1100).text,
      ].join('\n')
    ).not.toMatch(/mch_old|old-box/)
    const accounts = await listAccounts('org')
    expect(JSON.stringify(accounts.data)).not.toContain('mch_old')
  })

  it('is absent from the fleet context', async () => {
    const fleet = await fleetStatus('org', undefined, 1100)
    const context = buildFleetContext(fleet.data, 1100)
    expect(context.accounts.map((row) => row.machines)).toEqual([['mch_new']])
    expect(
      [JSON.stringify(context), formatFleetContext(context)].join('\n')
    ).not.toMatch(/mch_old|old-box/)
  })

  it('takes no new work', async () => {
    const target = await resolveAvailableTargetMachine(
      'tenant',
      'old-box',
      1100
    )
    expect(target.error?.code).toBe('projects/machine-not-found')
  })

  it('is still named by the history it left', () => {
    expect(tables.machines).toContainEqual(
      expect.objectContaining({
        id: 'mch_old',
        label: 'old-box',
        retiredAt: 1050n,
      })
    )
    expect(
      serializeDaemonCommand({
        id: 'cmd',
        kind: 'cancel',
        executionId: 'exe',
        runId: 'run',
        machineId: 'mch_old',
        machineLabel: 'old-box',
        status: 'succeeded',
        requestedByExecutionId: null,
        createdAt: 1n,
        acknowledgedAt: null,
        startedAt: null,
        finishedAt: null,
        expiresAt: 2n,
        payload: { executionId: 'exe' },
        result: null,
      } as never).machineLabel
    ).toBe('old-box')
  })
})
