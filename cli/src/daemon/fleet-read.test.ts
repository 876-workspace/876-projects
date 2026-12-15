import type { FleetStatus } from '@876/projects'
import { describe, expect, it } from 'vitest'

import { resolveDelegateTargetMachine } from './delegate-admission.js'
import { readFleetStatus, type FleetReaderApi } from './fleet-read.js'

const fleet = {
  machines: [{ id: 'm1', label: 'foxy-boxy', online: true, draining: false }],
  accounts: [],
} as unknown as FleetStatus

const apiWith = (retrieve?: unknown): FleetReaderApi =>
  ({
    organizationId: 'org',
    projects: { delivery: { fleet: retrieve ? { retrieve } : undefined } },
  }) as unknown as FleetReaderApi

describe('readFleetStatus', () => {
  it('returns a slow read that finishes inside the timeout', async () => {
    const api = apiWith(async () => {
      await new Promise((resolve) => setTimeout(resolve, 3500))
      return { data: fleet }
    })
    const result = await readFleetStatus(api, { timeoutMs: 6000 })
    expect(result).toEqual({ ok: true, fleet })
  }, 10_000)

  it('names a timeout', async () => {
    const api = apiWith(
      (_org: string, opts: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) =>
          opts.signal.addEventListener('abort', () => reject(opts.signal.reason))
        )
    )
    const result = await readFleetStatus(api, { timeoutMs: 20 })
    expect(result).toEqual({
      ok: false,
      reason: 'the fleet read timed out after 20 ms',
    })
  })

  it('names an error response and a missing method', async () => {
    const failed = await readFleetStatus(
      apiWith(async () => ({ error: { code: 'http/503', message: 'down' } }))
    )
    expect(failed).toEqual({
      ok: false,
      reason: 'the fleet read returned http/503: down',
    })
    const missing = await readFleetStatus(apiWith())
    expect(missing.ok).toBe(false)
    expect(!missing.ok && missing.reason).toContain('no fleet.retrieve')
  })

  it('carries the reason into the delegate error', async () => {
    const result = await resolveDelegateTargetMachine({
      requestedMachine: 'foxy-boxy',
      cwd: '/x',
      localCwdExists: true,
      localMachineId: null,
      localMachineLabel: 'hz-main',
      fleet: null,
      fleetUnavailableReason: 'the fleet read timed out after 10000 ms',
      board: null,
    })
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error).toContain('timed out after 10000 ms')
  })
})
