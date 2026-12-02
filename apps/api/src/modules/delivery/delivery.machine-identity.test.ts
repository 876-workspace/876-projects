import { describe, expect, it } from 'vitest'
import {
  canonicalizeMachines,
  isRevokedMachine,
  latestTimestamp,
  observedProcessIds,
  type MachineIdentityRow,
} from './delivery.machine-identity.js'

function row(
  id: string,
  overrides: Partial<MachineIdentityRow> = {}
): MachineIdentityRow {
  return {
    id,
    label: 'hz-main',
    osFingerprint: 'fp-hz-main',
    lastHeartbeatAt: 1000n,
    sampledAt: 1000n,
    updatedAt: 1000n,
    createdAt: 900n,
    enrollments: [{ revokedAt: null }],
    ...overrides,
  }
}

describe('delivery.machine-identity', () => {
  it('collapses duplicate rows sharing an OS fingerprint onto the online canonical row', () => {
    const older = row('mch_old', {
      lastHeartbeatAt: 100n,
      sampledAt: 100n,
      updatedAt: 100n,
    })
    const active = row('mch_new', {
      lastHeartbeatAt: 2000n,
      sampledAt: 2000n,
      updatedAt: 2000n,
    })

    const result = canonicalizeMachines([older, active], {
      isOnline: (machine) => (machine.lastHeartbeatAt ?? 0n) >= 1900n,
    })

    expect(result.machines.map((m) => m.id)).toEqual(['mch_new'])
    expect(result.aliasToCanonical.get('mch_old')).toBe('mch_new')
  })

  it('collapses a legacy backfilled null-fingerprint row onto the enrolled machine with the same label', () => {
    const legacy = row('hz-main', {
      label: 'hz-main',
      osFingerprint: null,
      lastHeartbeatAt: null,
      sampledAt: null,
      enrollments: [],
    })
    const enrolled = row('mch_hz', {
      label: 'hz-main',
      osFingerprint: 'fp-hz-main',
      lastHeartbeatAt: 2000n,
    })

    const result = canonicalizeMachines([legacy, enrolled], {
      isOnline: (machine) => (machine.lastHeartbeatAt ?? 0n) >= 1900n,
    })

    expect(result.machines.map((m) => m.id)).toEqual(['mch_hz'])
    expect(result.aliasToCanonical.get('hz-main')).toBe('mch_hz')
  })

  it('maps revoked rows to their active successor and hides orphaned revoked rows without open work', () => {
    const revokedSuccessor = row('mch_revoked_1', {
      enrollments: [{ revokedAt: 1500n }],
    })
    const active = row('mch_active', {
      lastHeartbeatAt: 2000n,
      enrollments: [{ revokedAt: null }],
    })
    const revokedOrphan = row('mch_revoked_orphan', {
      label: 'retired-box',
      osFingerprint: 'fp-retired',
      enrollments: [{ revokedAt: 1200n }],
    })
    const revokedWithWork = row('mch_revoked_work', {
      label: 'old-box',
      osFingerprint: 'fp-old',
      enrollments: [{ revokedAt: 1200n }],
    })

    expect(isRevokedMachine(revokedSuccessor)).toBe(true)
    expect(isRevokedMachine(active)).toBe(false)

    const result = canonicalizeMachines(
      [revokedSuccessor, active, revokedOrphan, revokedWithWork],
      {
        isOnline: (machine) => (machine.lastHeartbeatAt ?? 0n) >= 1900n,
        keepIds: new Set(['mch_revoked_work']),
      }
    )

    expect(result.machines.map((m) => m.id)).toEqual([
      'mch_active',
      'mch_revoked_work',
    ])
    expect(result.aliasToCanonical.get('mch_revoked_1')).toBe('mch_active')
    expect(result.aliasToCanonical.has('mch_revoked_orphan')).toBe(false)
  })

  it('keeps distinct online labels on one fingerprint while collapsing offline predecessors', () => {
    const offlineOld = row('mch_old_name', {
      label: 'host-old',
      lastHeartbeatAt: 100n,
    })
    const onlineA = row('mch_a', {
      label: 'host-a',
      lastHeartbeatAt: 2000n,
    })
    const onlineB = row('mch_b', {
      label: 'host-b',
      lastHeartbeatAt: 2000n,
    })

    const result = canonicalizeMachines([offlineOld, onlineA, onlineB], {
      isOnline: (machine) => (machine.lastHeartbeatAt ?? 0n) >= 1900n,
    })

    expect(result.machines.map((m) => m.id)).toEqual(['mch_a', 'mch_b'])
    expect(result.aliasToCanonical.get('mch_old_name')).toBe('mch_a')
  })

  it('picks the fresher timestamp and extracts observed process executionIds and pids', () => {
    expect(latestTimestamp(null, 50n)).toBe(50n)
    expect(latestTimestamp(100n, 50n)).toBe(100n)
    expect(latestTimestamp(100n, 200n)).toBe(200n)
    expect(latestTimestamp(null, undefined)).toBeNull()

    const parsed = observedProcessIds([
      { executionId: 'agex_1', pid: 101 },
      { executionId: null, pid: 202 },
      { executionId: 'agex_2', pid: 'bad' },
      null,
      'invalid',
    ])
    expect([...parsed.executionIds]).toEqual(['agex_1', 'agex_2'])
    expect([...parsed.pids]).toEqual([101, 202])
  })
})
