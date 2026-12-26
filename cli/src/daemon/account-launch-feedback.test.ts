import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import type { FleetAccount, FleetStatus } from '@876/projects'
import {
  busyAccountWarning,
  signedOutInstall,
} from './account-launch-feedback.js'
import { commandUsage } from './usage-command.js'

const machineId = 'machine'
function account(label: string, partial: Partial<FleetAccount> = {}) {
  return {
    accountRef: label + '-ref',
    label,
    providerKey: 'google',
    kind: 'subscription',
    status: 'active',
    installs: [{ machineId, harnessKey: 'agy', configLocation: '/profile' }],
    machines: [machineId],
    tightestWindow: null,
    suspendedModels: [],
    stale: false,
    nextAvailableAt: null,
    windows: [],
    readiness: { state: 'ready' },
    ...partial,
  } as FleetAccount
}
function fleet(accounts: FleetAccount[]): FleetStatus {
  return {
    accounts,
    machines: [
      {
        id: machineId,
        label: 'foxy',
        online: true,
        draining: false,
        agents: [{ harness: 'agy', accountRef: 'agy1-ref', state: 'running' }],
      },
    ],
    suspendedRoutes: [],
  } as unknown as FleetStatus
}

it('attributes a signed-out reading only to the machine that collected it', () => {
  const shared = account('claude3', {
    machines: [machineId, 'other'],
    collector: { machineId, expiresAt: 123 },
    readiness: {
      state: 'signed-out',
      detail: null,
      opensAt: null,
      observedAt: null,
    },
  })
  expect(signedOutInstall(fleet([shared]), 'claude3', machineId)).toBe(shared)
  expect(signedOutInstall(fleet([shared]), 'claude3', 'other')).toBeUndefined()
})

it('reports a known busy account and only suggests a ready unused alternative on the same machine', () => {
  const active = account('agy1')
  const ready = account('agy2')
  const other = account('offsite', {
    installs: [
      { machineId: 'elsewhere', harnessKey: 'agy', configLocation: '' },
    ],
  })
  const stale = account('stale', { stale: true })
  const data = fleet([active, ready, other, stale])
  const warning = busyAccountWarning(data, { account: 'agy1', machineId })
  expect(warning).toContain('agy1 is busy')
  expect(warning).toContain('Ready on foxy: agy2.')
  expect(warning).not.toContain('offsite')
  expect(warning).not.toContain('stale')
  expect(busyAccountWarning(data, { account: 'agy2', machineId })).toBeNull()
})

it('does not speculate about duplicate or unverified account labels', () => {
  const duplicate = account('agy1', { accountRef: 'different' })
  expect(
    busyAccountWarning(fleet([account('agy1'), duplicate]), {
      account: 'agy1',
      machineId,
    })
  ).toBeNull()
  expect(
    busyAccountWarning(fleet([account('agy1')]), {
      account: 'agy1-ref',
      machineId,
    })
  ).toContain('No confirmed ready alternative')
})

it('defaults bare usage to quota across every account and reported bucket', async () => {
  const log = vi.fn()
  const data = fleet([
    account('agy1', {
      windows: [
        {
          bucket: 'neon',
          windowKind: 'rolling',
          scopeModel: null,
          state: 'available',
          usedPercent: 20,
          observedAt: 1000,
          resetsAt: 1600,
        } as FleetAccount['windows'][number],
      ],
    }),
    account('agy2'),
  ])
  // A plain view reads this machine first, so it gets a home of its own.
  const home = await mkdtemp(join(tmpdir(), '876-bare-usage-'))
  expect(
    await commandUsage(
      { homeDir: home, platform: 'linux', pathDirs: [], pathSeparator: ':' },
      { log },
      [],
      {
        readFleet: async () => data,
        now: 1050,
      }
    )
  ).toBe(0)
  await rm(home, { recursive: true, force: true })
  expect(log).toHaveBeenCalledWith(
    expect.stringMatching(
      /agy1 \(agy\): available[\s\S]*neon\/rolling: available, 20% used[\s\S]*agy2 \(agy\): unknown/
    )
  )
})
