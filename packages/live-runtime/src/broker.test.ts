import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  LiveBroker,
  ServerUnreachable,
  type BrokerBinding,
  type BrokerServerPort,
} from './broker'

const NOW = 1_792_123_456

function binding(overrides: Partial<BrokerBinding> = {}): BrokerBinding {
  return {
    organizationId: 'org_1',
    projectId: 'prj_1',
    runId: 'imprun_1',
    executionId: 'agex_1',
    harnessSessionId: 'hses_1',
    harnessKey: 'codex',
    nativeSessionId: 'native_1',
    observerId: 'rtobs_1',
    observerIncarnation: 'inc_1',
    capabilityRevision: 7,
    ...overrides,
  }
}

const CHECK = {
  harness: 'codex',
  sessionId: 'native_1',
  agentId: null,
  tool: 'apply_patch',
  toolUseId: 'call_1',
  toolClass: 'mutating',
}

async function brokerWith(
  server: BrokerServerPort | null,
  now: number = NOW
): Promise<{ broker: LiveBroker; dataDir: string }> {
  const dataDir = await mkdtemp(join(tmpdir(), 'live-broker-'))
  return {
    broker: new LiveBroker({ dataDir, server, now: () => now }),
    dataDir,
  }
}

function admittedServer() {
  return {
    readAdmission: vi.fn(async () => ({
      state: 'admitted' as const,
      reasonCode: 'harness-version-uncertified' as const,
      level: 'L1' as const,
    })),
  }
}

describe('LiveBroker.check', () => {
  it('denies an unknown session as observer-not-attached', async () => {
    const { broker } = await brokerWith(admittedServer())
    const verdict = await broker.check(CHECK)
    expect(verdict).toMatchObject({
      admitted: false,
      state: 'repair_required',
      reasonCode: 'observer-not-attached',
    })
  })

  it('admits on a fresh server verdict and caches a proof', async () => {
    const server = admittedServer()
    const { broker } = await brokerWith(server)
    broker.setBinding(binding())
    const first = await broker.check(CHECK)
    expect(first.admitted).toBe(true)
    expect(first.proof).not.toBeNull()
    expect(server.readAdmission).toHaveBeenCalledTimes(1)
    // Second check serves the cached proof without a server round-trip.
    const second = await broker.check(CHECK)
    expect(second.admitted).toBe(true)
    expect(server.readAdmission).toHaveBeenCalledTimes(1)
  })

  it('passes server denials through without minting a proof', async () => {
    const server = {
      readAdmission: vi.fn(async () => ({
        state: 'repair_required' as const,
        reasonCode: 'observer-degraded' as const,
        level: 'L1' as const,
      })),
    }
    const { broker } = await brokerWith(server)
    broker.setBinding(binding())
    const verdict = await broker.check(CHECK)
    expect(verdict).toMatchObject({
      admitted: false,
      reasonCode: 'observer-degraded',
      proof: null,
      offline: false,
    })
  })

  it('denies bypass-revoked executions until acknowledged', async () => {
    const { broker } = await brokerWith(admittedServer())
    broker.setBinding(binding())
    await broker.revokeForBypass('agex_1')
    const denied = await broker.check(CHECK)
    expect(denied).toMatchObject({
      admitted: false,
      reasonCode: 'guard-bypass-detected',
    })
    await broker.acknowledgeBypass('agex_1')
    const released = await broker.check(CHECK)
    expect(released.admitted).toBe(true)
  })

  it('serves the last proof inside the offline grace window', async () => {
    let now = NOW
    const server = admittedServer()
    const dataDir = await mkdtemp(join(tmpdir(), 'live-broker-'))
    const broker = new LiveBroker({ dataDir, server, now: () => now })
    broker.setBinding(binding())
    const online = await broker.check(CHECK)
    expect(online).toMatchObject({ admitted: true, offline: false })
    // Server drops after the proof expired but inside the 120 s grace.
    server.readAdmission.mockRejectedValue(new ServerUnreachable())
    now = NOW + 60
    const graced = await broker.check(CHECK)
    expect(graced).toMatchObject({ admitted: true, offline: true })
    // Past the grace window the same outage denies with an exact reason.
    now = NOW + 130
    const denied = await broker.check(CHECK)
    expect(denied).toMatchObject({
      admitted: false,
      reasonCode: 'server-unreachable',
      offline: true,
    })
  })

  it('reports server-unreachable past the grace window', async () => {
    const server = {
      readAdmission: vi.fn(async () => {
        throw new ServerUnreachable()
      }),
    }
    const { broker } = await brokerWith(server, NOW + 1000)
    broker.setBinding(binding())
    const verdict = await broker.check(CHECK)
    expect(verdict).toMatchObject({
      admitted: false,
      reasonCode: 'server-unreachable',
      offline: true,
    })
  })

  it('fails closed on unexpected server errors', async () => {
    const server = {
      readAdmission: vi.fn(async () => {
        throw new Error('http 500')
      }),
    }
    const { broker } = await brokerWith(server)
    broker.setBinding(binding())
    await expect(broker.check(CHECK)).rejects.toThrow('http 500')
  })
})

describe('LiveBroker.heal', () => {
  it('re-derives fresh so a just-landed repair releases the call', async () => {
    let admitted = false
    const server = {
      readAdmission: vi.fn(async () => ({
        state: (admitted ? 'admitted' : 'repair_required') as
          'admitted' | 'repair_required',
        reasonCode: (admitted
          ? 'harness-version-uncertified'
          : 'observer-degraded') as
          'harness-version-uncertified' | 'observer-degraded',
        level: 'L1' as const,
      })),
    }
    const { broker } = await brokerWith(server)
    broker.setBinding(binding())
    const held = await broker.heal(CHECK)
    expect(held.admitted).toBe(false)
    admitted = true
    const released = await broker.heal(CHECK)
    expect(released.admitted).toBe(true)
  })
})

describe('LiveBroker canary and ledger', () => {
  it('marks sessions proven on guard hello', async () => {
    const { broker } = await brokerWith(null)
    expect(broker.isProven('codex', 'native_1')).toBe(false)
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: '0.124.0',
      hookDigest: 'abc',
    })
    expect(broker.isProven('codex', 'native_1')).toBe(true)
    expect(broker.isProven('codex', 'native_other')).toBe(false)
  })

  it('appends every check to the decision ledger', async () => {
    const { broker, dataDir } = await brokerWith(admittedServer())
    broker.setBinding(binding())
    await broker.check(CHECK)
    const content = await readFile(
      join(dataDir, 'guard-decisions.jsonl'),
      'utf8'
    )
    const [record] = content
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    expect(record).toMatchObject({
      sessionId: 'native_1',
      tool: 'apply_patch',
      toolUseId: 'call_1',
      toolClass: 'mutating',
      decision: 'allow',
      state: 'admitted',
    })
  })

  it('persists bindings and revocations across restarts', async () => {
    const { broker, dataDir } = await brokerWith(admittedServer())
    broker.setBinding(binding())
    await broker.revokeForBypass('agex_1')
    const restarted = new LiveBroker({ dataDir, server: null })
    await restarted.load()
    const verdict = await restarted.check(CHECK)
    expect(verdict.reasonCode).toBe('guard-bypass-detected')
  })
})
