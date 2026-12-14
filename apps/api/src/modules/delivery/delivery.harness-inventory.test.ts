import { describe, expect, it, vi } from 'vitest'
import type { MachineFacts } from '@876/projects/contracts'
import {
  diskColumns,
  inventoryRows,
  machineInventoryRevision,
  machineSystemColumns,
  reconcileHarnessInventory,
} from './delivery.harness-inventory.js'

const tool = {
  harnessKey: 'codex-cli',
  binary: 'codex',
  path: '/usr/bin/codex',
  version: '1.2.3',
}
const facts: MachineFacts = {
  os: 'linux',
  osVersion: 'Linux 6.1',
  arch: 'x64',
  kernel: '6.1',
  cpuModel: 'fixture',
  cpuCount: 8,
  totalMemoryBytes: 32 * 1024 ** 3,
  diskFreeBytes: 14 * 1024 ** 3,
  diskTotalBytes: 40 * 1024 ** 3,
  osFingerprint: 'a'.repeat(64),
  installedTools: [tool],
  installedToolsSampledAt: 90,
}

describe('durable machine inventory', () => {
  it('promotes hardware facts without losing 64-bit byte counts or accepting non-integral numbers', () => {
    expect(machineSystemColumns(facts)).toEqual({
      operatingSystem: 'linux',
      operatingSystemVersion: 'Linux 6.1',
      architecture: 'x64',
      kernelRelease: '6.1',
      cpuModel: 'fixture',
      cpuCount: 8,
      memoryBytes: 34359738368n,
    })
    expect(diskColumns(facts)).toEqual({
      diskTotalBytes: 42949672960n,
      diskAvailableBytes: 15032385536n,
    })
    expect(
      diskColumns({
        diskTotalBytes: Number.MAX_SAFE_INTEGER + 1,
        diskFreeBytes: 0.5,
      })
    ).toEqual({ diskTotalBytes: null, diskAvailableBytes: null })
  })

  it('does not treat absent, repeated, stale or future observations as a removal', () => {
    expect(
      machineInventoryRevision(
        { ...facts, installedTools: undefined },
        null,
        100n
      )
    ).toBeNull()
    expect(machineInventoryRevision(facts, 90n, 100n)).toBeNull()
    expect(
      machineInventoryRevision(
        { ...facts, installedToolsSampledAt: undefined },
        90n,
        100n
      )
    ).toBeNull()
    expect(
      machineInventoryRevision({ ...facts, installedTools: [] }, 91n, 100n)
    ).toBeNull()
    expect(
      machineInventoryRevision(
        { ...facts, installedToolsSampledAt: 401 },
        90n,
        100n
      )
    ).toBeNull()
    expect(
      machineInventoryRevision({ ...facts, installedTools: [] }, 89n, 100n)
    ).toBe(90n)
  })

  it('identifies binaries by scoped harness and path, not version', () => {
    const upgraded = { ...tool, version: null, mcpState: 'configured' as const }
    const rows = inventoryRows({
      ...facts,
      installedTools: [tool, upgraded, { ...tool, path: '/other/codex' }],
    })
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      id: inventoryRows(facts)[0]!.id,
      harness_key: 'codex-cli',
      version: null,
      mcp_state: 'configured',
      check_result: 'version-unavailable',
    })
    expect(rows[1]?.id).not.toBe(rows[0]?.id)
  })

  it('writes and retires only in the enrolled tenant/machine and clears ambiguous account links', async () => {
    const execute = vi.fn()
    await reconcileHarnessInventory(
      { $executeRaw: execute },
      'tenant-a',
      'machine-a',
      {
        ...facts,
        installedTools: [],
      },
      100n
    )
    expect(execute).toHaveBeenCalledTimes(3)
    expect(execute.mock.calls[0]?.slice(1)).toEqual([
      'tenant-a',
      'machine-a',
      100n,
      '[]',
    ])
    expect(execute.mock.calls[1]?.slice(1)).toEqual([
      100n,
      'tenant-a',
      'machine-a',
      '[]',
    ])
    expect(execute.mock.calls[2]?.[0].join('?')).toContain(
      'HAVING count(*) = 1'
    )
    expect(execute.mock.calls[2]?.[0].join('?')).toContain(
      'IS DISTINCT FROM matches.harness_id'
    )
  })
})
