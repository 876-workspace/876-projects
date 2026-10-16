import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { readProcessBirth } from './attach'
import { LiveBroker, ServerUnreachable, type BrokerServerPort } from './broker'
import type { StoredBinding } from './bindings'

const NOW = 1_792_123_456

function binding(overrides: Partial<StoredBinding> = {}): StoredBinding {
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
  server:
    | (Pick<BrokerServerPort, 'readAdmission'> &
        Partial<Pick<BrokerServerPort, 'verifyAttach' | 'syncNativeTasks'>>)
    | null,
  now: number = NOW,
  options: { processObserverCommand?: string[] } = {}
): Promise<{ broker: LiveBroker; dataDir: string }> {
  const dataDir = await mkdtemp(join(tmpdir(), 'live-broker-'))
  const port: BrokerServerPort | null = server
    ? {
        verifyAttach: async () => {
          throw new Error('verifyAttach not stubbed')
        },
        ...server,
      }
    : null
  return {
    broker: new LiveBroker({
      dataDir,
      server: port,
      now: () => now,
      ...options,
    }),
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
    verifyAttach: vi.fn(async () => {
      throw new Error('verifyAttach not stubbed')
    }),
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

  it('denies when the process observer has no host identity to supervise', async () => {
    const { broker } = await brokerWith(admittedServer(), NOW, {
      processObserverCommand: ['/bin/false'],
    })
    broker.setBinding(binding())
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
    const verdict = await broker.check(CHECK)
    expect(verdict).toMatchObject({
      admitted: false,
      state: 'repair_required',
      reasonCode: 'observer-not-attached',
    })
  })

  it.runIf(process.platform === 'linux')(
    'denies when the supervised process observer is missing',
    async () => {
      const birth = await readProcessBirth(process.pid)
      expect(birth).not.toBeNull()
      const { broker } = await brokerWith(admittedServer(), NOW, {
        processObserverCommand: ['/bin/false'],
      })
      broker.setBinding(
        binding({
          hostPid: process.pid,
          hostStartedAt: birth!.startedAt,
          hostComm: birth!.comm,
          hostIdentity: 'host/boot/pid/start',
        })
      )
      await broker.guardSeen({
        harness: 'codex',
        sessionId: 'native_1',
        harnessVersion: null,
        hookDigest: null,
      })
      const verdict = await broker.check(CHECK)
      expect(verdict).toMatchObject({
        admitted: false,
        state: 'repair_required',
        reasonCode: 'observer-degraded',
      })
    }
  )

  it('admits on a fresh server verdict and caches a proof', async () => {
    const server = admittedServer()
    const { broker } = await brokerWith(server)
    broker.setBinding(binding())
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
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
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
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
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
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
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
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
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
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
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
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
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
    const held = await broker.heal(CHECK)
    expect(held.admitted).toBe(false)
    admitted = true
    const released = await broker.heal(CHECK)
    expect(released.admitted).toBe(true)
  })
})

describe('LiveBroker observer repair', () => {
  async function ledgerNotes(dataDir: string): Promise<string[]> {
    const content = await readFile(
      join(dataDir, 'guard-decisions.jsonl'),
      'utf8'
    )
    return content
      .trim()
      .split('\n')
      .map((line) => (JSON.parse(line) as { note?: string }).note ?? '')
  }

  it('spawns the observer recipe during heal and reuses the live child', async () => {
    const server = {
      readAdmission: vi.fn(async () => ({
        state: 'repair_required' as const,
        reasonCode: 'observer-degraded' as const,
        level: 'L1' as const,
      })),
    }
    const { broker, dataDir } = await brokerWith(server)
    try {
      broker.setBinding(
        binding({
          observerCommand: [
            process.execPath,
            '-e',
            'setTimeout(() => {}, 30000)',
          ],
        })
      )
      await broker.guardSeen({
        harness: 'codex',
        sessionId: 'native_1',
        harnessVersion: null,
        hookDigest: null,
      })
      const first = await broker.heal(CHECK)
      expect(first.admitted).toBe(false)
      const second = await broker.heal(CHECK)
      expect(second.admitted).toBe(false)
      const notes = await ledgerNotes(dataDir)
      expect(notes).toContain('observer:started')
      expect(notes).toContain('observer:alive')
    } finally {
      broker.stopObservers()
    }
  })

  it('bounds crash-looping observers to 3 spawns per window', async () => {
    const server = {
      readAdmission: vi.fn(async () => ({
        state: 'repair_required' as const,
        reasonCode: 'observer-not-attached' as const,
        level: 'L1' as const,
      })),
    }
    const { broker, dataDir } = await brokerWith(server)
    try {
      broker.setBinding(
        binding({
          observerCommand: [process.execPath, '-e', 'process.exit(3)'],
        })
      )
      await broker.guardSeen({
        harness: 'codex',
        sessionId: 'native_1',
        harnessVersion: null,
        hookDigest: null,
      })
      for (let i = 0; i < 5; i += 1) {
        await broker.heal(CHECK)
        await new Promise((resolve) => setTimeout(resolve, 150))
      }
      const notes = (await ledgerNotes(dataDir)).filter((note) =>
        note.startsWith('observer:')
      )
      expect(notes.filter((note) => note === 'observer:started')).toHaveLength(
        3
      )
      expect(notes).toContain('observer:exhausted')
    } finally {
      broker.stopObservers()
    }
  })

  it('picks up externally written bindings during heal', async () => {
    const server = admittedServer()
    const { broker, dataDir } = await brokerWith(server)
    const { saveBinding } = await import('./bindings')
    await saveBinding(dataDir, binding())
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
    const verdict = await broker.heal(CHECK)
    expect(verdict.admitted).toBe(true)
    expect(server.readAdmission).toHaveBeenCalled()
  })

  it('skips supervision without a recipe', async () => {
    const server = {
      readAdmission: vi.fn(async () => ({
        state: 'repair_required' as const,
        reasonCode: 'observer-degraded' as const,
        level: 'L1' as const,
      })),
    }
    const { broker, dataDir } = await brokerWith(server)
    broker.setBinding(binding())
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
    await broker.heal(CHECK)
    const notes = await ledgerNotes(dataDir)
    expect(notes).toContain('observer:skipped')
  })
})

describe('LiveBroker attach', () => {
  const FACTS = {
    organizationId: 'org_1',
    projectId: 'prj_1',
    runId: 'imprun_1',
    executionId: 'agex_1',
    harnessSessionId: 'hses_1',
    harnessKey: 'codex',
    observerId: 'rtobs_1',
    observerIncarnation: 'cred_9',
    capabilityRevision: 1,
    credential: 'pjrt_secret',
  }

  function attachServer(facts = FACTS) {
    const base = admittedServer()
    return {
      ...base,
      verifyAttach: vi.fn(async () => ({ ...facts })),
    }
  }

  function candidate(overrides = {}) {
    return {
      harness: 'codex',
      sessionId: 'native_1',
      transcriptPath: '/tmp/rollout.jsonl',
      reporterPid: process.pid,
      executionId: 'agex_1',
      delegationToken: 'tok_worker',
      ...overrides,
    }
  }

  it('stores the server-derived binding, credential, and registry', async () => {
    const server = attachServer()
    const { broker, dataDir } = await brokerWith(server)
    const result = await broker.attach(candidate())
    expect(result).toEqual({ attached: true, recipe: false })
    expect(server.verifyAttach).toHaveBeenCalledWith({
      executionId: 'agex_1',
      delegationToken: 'tok_worker',
      nativeSessionId: 'native_1',
      harnessKey: 'codex',
      harnessVersion: null,
      hostIdentity: null,
    })
    const stored = JSON.parse(
      await readFile(join(dataDir, 'bindings.json'), 'utf8')
    )
    expect(stored.bindings).toHaveLength(1)
    expect(stored.bindings[0]).toMatchObject({
      organizationId: 'org_1',
      executionId: 'agex_1',
      harnessSessionId: 'hses_1',
      nativeSessionId: 'native_1',
      observerId: 'rtobs_1',
      observerIncarnation: 'cred_9',
      capabilityRevision: 1,
    })
    const credentials = JSON.parse(
      await readFile(join(dataDir, 'observer-credentials.json'), 'utf8')
    )
    expect(credentials['rtobs_1']).toBe('pjrt_secret')
    const registry = JSON.parse(
      await readFile(
        join(dataDir, 'native-sessions', 'codex', 'native_1.json'),
        'utf8'
      )
    )
    expect(registry).toMatchObject({
      harness: 'codex',
      externalSessionId: 'native_1',
      location: '/tmp/rollout.jsonl',
    })
  })

  it('resolves the launcher pending claim under cleared env', async () => {
    const { spawn } = await import('node:child_process')
    const { symlink } = await import('node:fs/promises')
    const { writePendingAttach, readPendingAttach } = await import('./pending')
    const dir = await mkdtemp(join(tmpdir(), 'live-attach-'))
    const harnessLink = join(dir, 'codex')
    await symlink(process.execPath, harnessLink)
    const child = spawn(harnessLink, ['-e', 'setTimeout(() => {}, 15000)'], {
      stdio: 'ignore',
    })
    try {
      const server = attachServer()
      const { broker, dataDir } = await brokerWith(server)
      await writePendingAttach(dataDir, child.pid ?? 0, {
        executionId: 'agex_1',
        delegationToken: 'tok_worker',
        writtenAt: Math.floor(Date.now() / 1000),
      })
      const result = await broker.attach(
        candidate({
          reporterPid: child.pid ?? 0,
          executionId: null,
          delegationToken: null,
        })
      )
      expect(result).toEqual({ attached: true, recipe: false })
      expect(server.verifyAttach).toHaveBeenCalledWith(
        expect.objectContaining({ executionId: 'agex_1' })
      )
      // Consumed on first use.
      expect(await readPendingAttach(dataDir, child.pid ?? 0)).toBeNull()
    } finally {
      child.kill('SIGKILL')
    }
  })

  it('rejects incomplete, refused, and unverifiable attaches', async () => {
    const { broker } = await brokerWith(attachServer())
    await expect(
      broker.attach(candidate({ executionId: null, delegationToken: null }))
    ).resolves.toMatchObject({ attached: false, reason: 'incomplete' })
    await expect(
      broker.attach(candidate({ harness: '', sessionId: '' }))
    ).resolves.toMatchObject({ attached: false, reason: 'no-identity' })

    const { AttachRejected } = await import('./broker')
    const refusedServer = {
      ...admittedServer(),
      verifyAttach: vi.fn(async () => {
        throw new AttachRejected('projects/delegation-token-invalid')
      }),
    }
    const refused = await brokerWith(refusedServer)
    await expect(refused.broker.attach(candidate())).resolves.toMatchObject({
      attached: false,
      reason: 'projects/delegation-token-invalid',
    })

    const failingServer = {
      ...admittedServer(),
      verifyAttach: vi.fn(async () => {
        throw new Error('down')
      }),
    }
    const failing = await brokerWith(failingServer)
    await expect(failing.broker.attach(candidate())).resolves.toMatchObject({
      attached: false,
      reason: 'verify-failed',
    })

    const noServer = await brokerWith(null)
    await expect(noServer.broker.attach(candidate())).resolves.toMatchObject({
      attached: false,
      reason: 'unverified',
    })
  })

  it('stores the companion recipe from the harness ancestry', async () => {
    const { spawn } = await import('node:child_process')
    const { symlink, writeFile, chmod } = await import('node:fs/promises')
    const dir = await mkdtemp(join(tmpdir(), 'live-attach-'))
    const harnessLink = join(dir, 'codex')
    await symlink(process.execPath, harnessLink)
    const presenceBin = join(dir, '876-projects-presence')
    await writeFile(presenceBin, '#!/bin/sh\n')
    await chmod(presenceBin, 0o755)
    const child = spawn(harnessLink, ['-e', 'setTimeout(() => {}, 15000)'], {
      stdio: 'ignore',
    })
    const previousPath = process.env['PATH']
    process.env['PATH'] = `${dir}${previousPath ? `:${previousPath}` : ''}`
    try {
      const { broker, dataDir } = await brokerWith(attachServer())
      const result = await broker.attach(
        candidate({ reporterPid: child.pid ?? 0 })
      )
      expect(result).toEqual({ attached: true, recipe: false })
      const stored = JSON.parse(
        await readFile(join(dataDir, 'bindings.json'), 'utf8')
      )
      expect(stored.bindings[0]).toMatchObject({
        hostPid: child.pid,
        hostComm: 'codex',
        observerCommand: [
          presenceBin,
          '--native-session',
          'codex',
          '/tmp/rollout.jsonl',
          String(child.pid),
        ],
      })
      await broker.guardSeen({
        harness: 'codex',
        sessionId: 'native_1',
        harnessVersion: null,
        hookDigest: null,
      })
      const verdict = await broker.check(CHECK)
      expect(verdict.admitted).toBe(true)
    } finally {
      process.env['PATH'] = previousPath
      child.kill('SIGKILL')
    }
  })
})

describe('LiveBroker canary and ledger', () => {
  it('marks sessions proven on guard hello', async () => {
    const { broker } = await brokerWith(null)
    broker.setBinding(binding({ harnessVersion: '0.124.0' }))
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

  it('rejects a canary from a different harness version', async () => {
    const { broker } = await brokerWith(admittedServer())
    broker.setBinding(binding({ harnessVersion: '1.2.3' }))
    await expect(
      broker.guardSeen({
        harness: 'codex',
        sessionId: 'native_1',
        harnessVersion: '1.2.4',
        hookDigest: 'sha256:digest',
      })
    ).resolves.toEqual({ proven: false })
    expect(broker.isProven('codex', 'native_1')).toBe(false)
    await expect(broker.check(CHECK)).resolves.toMatchObject({
      admitted: false,
      reasonCode: 'guard-unproven',
    })
  })

  it('withholds mutating admission until the guard proves itself', async () => {
    const { broker } = await brokerWith(admittedServer())
    broker.setBinding(binding())
    const unproven = await broker.check(CHECK)
    expect(unproven).toMatchObject({
      admitted: false,
      state: 'repair_required',
      reasonCode: 'guard-unproven',
    })
    // Reads pass through to the server verdict without the gate.
    const read = await broker.check({ ...CHECK, toolClass: 'read-only' })
    expect(read.admitted).toBe(true)
    // One hello releases the held mutation.
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
    const released = await broker.check(CHECK)
    expect(released.admitted).toBe(true)
  })

  it('resets proof across broker restarts until the guard re-announces', async () => {
    const { broker, dataDir } = await brokerWith(admittedServer())
    broker.setBinding(binding())
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
    expect((await broker.check(CHECK)).admitted).toBe(true)
    const restarted = new LiveBroker({ dataDir, server: admittedServer() })
    await restarted.load()
    const cold = await restarted.check(CHECK)
    expect(cold.reasonCode).toBe('guard-unproven')
    await restarted.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
    expect((await restarted.check(CHECK)).admitted).toBe(true)
  })

  it('appends every check to the decision ledger', async () => {
    const { broker, dataDir } = await brokerWith(admittedServer())
    broker.setBinding(binding())
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
    await broker.check(CHECK)
    const content = await readFile(
      join(dataDir, 'guard-decisions.jsonl'),
      'utf8'
    )
    const records = content
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    const record = records.find((entry) => entry.tool === 'apply_patch')
    expect(record).toMatchObject({
      sessionId: 'native_1',
      tool: 'apply_patch',
      toolUseId: 'call_1',
      toolClass: 'mutating',
      decision: 'allow',
      state: 'admitted',
    })
  })

  it('revokes executions with unguarded mutations, keeps guarded ones', async () => {
    const { broker } = await brokerWith(admittedServer())
    broker.setBinding(binding())
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
    await broker.check(CHECK)
    // Guarded mutation (same toolUseId) plus a read: no revoke.
    const clean = await broker.submitEvidence([
      {
        sessionId: 'native_1',
        agentId: null,
        toolUseId: 'call_1',
        tool: 'apply_patch',
        toolClass: 'mutating',
        startedAt: NOW,
        argsHash: null,
      },
      {
        sessionId: 'native_1',
        agentId: null,
        toolUseId: 'call_2',
        tool: 'read',
        toolClass: 'read-only',
        startedAt: NOW,
        argsHash: null,
      },
    ])
    expect(clean).toEqual({ unguarded: [], revoked: [] })
    expect((await broker.check(CHECK)).admitted).toBe(true)
    // Unguarded mutation: revoke until a human acknowledges.
    const dirty = await broker.submitEvidence([
      {
        sessionId: 'native_1',
        agentId: null,
        toolUseId: 'call_sneaky',
        tool: 'apply_patch',
        toolClass: 'mutating',
        startedAt: NOW,
        argsHash: null,
      },
    ])
    expect(dirty.unguarded).toHaveLength(1)
    expect(dirty.revoked).toEqual(['agex_1'])
    const denied = await broker.check(CHECK)
    expect(denied).toMatchObject({
      admitted: false,
      reasonCode: 'guard-bypass-detected',
    })
    expect(await broker.acknowledgeBypass('agex_1')).toBe(true)
    expect((await broker.check(CHECK)).admitted).toBe(true)
  })

  it('reports one-line admission for git hooks without recording', async () => {
    const server = admittedServer()
    const { broker, dataDir } = await brokerWith(server)
    expect(await broker.admissionForExecution('agex_1')).toBe('unbound')
    broker.setBinding(binding())
    expect(await broker.admissionForExecution('agex_1')).toBe(
      'admitted:harness-version-uncertified'
    )
    await broker.revokeForBypass('agex_1')
    expect(await broker.admissionForExecution('agex_1')).toBe(
      'repair_required:guard-bypass-detected'
    )
    const { readFile } = await import('node:fs/promises')
    const { join } = await import('node:path')
    const ledger = await readFile(
      join(dataDir, 'guard-decisions.jsonl'),
      'utf8'
    ).catch(() => '')
    expect(ledger).toBe('')

    const segmented = {
      readAdmission: vi.fn(async () => ({
        state: 'admitted' as const,
        reasonCode: 'harness-version-uncertified' as const,
        level: 'L1' as const,
        admissionSegmentId: 'aseg_1',
      })),
    }
    const { broker: segmentedBroker } = await brokerWith(segmented)
    segmentedBroker.setBinding(binding())
    expect(await segmentedBroker.admissionForExecution('agex_1')).toBe('aseg_1')

    const denied = {
      readAdmission: vi.fn(async () => ({
        state: 'repair_required' as const,
        reasonCode: 'observer-degraded' as const,
        level: 'L1' as const,
      })),
    }
    const { broker: deniedBroker } = await brokerWith(denied)
    deniedBroker.setBinding(binding())
    expect(await deniedBroker.admissionForExecution('agex_1')).toBe(
      'repair_required:observer-degraded'
    )
    const { broker: offline } = await brokerWith(null)
    offline.setBinding(binding())
    expect(await offline.admissionForExecution('agex_1')).toBe(
      'unknown(server-unreachable)'
    )
  })

  it('exposes operational telemetry through status', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'live-broker-'))
    const ms = { value: 1000 }
    const broker = new LiveBroker({
      dataDir,
      server: admittedServer(),
      millis: () => ms.value,
    })
    broker.setBinding(binding())
    // Denied check (unproven), then a proven admission.
    await broker.check(CHECK)
    ms.value += 12
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
    ms.value += 8
    await broker.check(CHECK)
    ms.value += 40
    await broker.heal(CHECK)
    const status = broker.status()
    expect(status.telemetry.checks).toEqual({
      total: 3,
      admitted: 2,
      denied: 1,
    })
    expect(status.telemetry.deniedByReason).toEqual({
      'guard-unproven': 1,
    })
    expect(status.telemetry.checkLatencyMs.count).toBe(3)
    expect(status.telemetry.checkLatencyMs.max).toBeGreaterThanOrEqual(0)
    expect(status.telemetry.heals).toMatchObject({ total: 1, released: 1 })
    expect(status.telemetry.proofs.minted).toBeGreaterThanOrEqual(1)
    expect(status.telemetry.observer).toEqual({
      'process:skipped': 1,
      skipped: 1,
    })
    // Attach + evidence counters.
    const server = admittedServer() as unknown as {
      verifyAttach: ReturnType<typeof vi.fn>
    }
    server.verifyAttach = vi.fn(async () => ({
      organizationId: 'org_1',
      projectId: 'prj_1',
      runId: 'imprun_1',
      executionId: 'agex_1',
      harnessSessionId: 'hses_1',
      harnessKey: 'codex',
      observerId: 'rtobs_1',
      observerIncarnation: 'cred_9',
      capabilityRevision: 1,
      credential: 'pjrt_secret',
    }))
    const abroker = new LiveBroker({
      dataDir: await mkdtemp(join(tmpdir(), 'live-broker-')),
      server: server as unknown as BrokerServerPort,
    })
    await abroker.attach({
      harness: 'codex',
      sessionId: 'native_1',
      transcriptPath: null,
      reporterPid: null,
      executionId: 'agex_1',
      delegationToken: 'tok_worker',
    })
    const astatus = abroker.status()
    expect(astatus.telemetry.attach['attach:partial']).toBe(1)
    expect(astatus.telemetry.attachLatencyMs.count).toBe(1)
    await abroker.submitEvidence([
      {
        sessionId: 'native_1',
        agentId: null,
        toolUseId: 'call_x',
        tool: 'apply_patch',
        toolClass: 'mutating',
        startedAt: NOW,
        argsHash: null,
      },
    ])
    expect(abroker.status().telemetry.evidence).toEqual({
      submitted: 1,
      revoked: 1,
    })
  })

  it('persists bindings and revocations across restarts', async () => {
    const { broker, dataDir } = await brokerWith(admittedServer())
    broker.setBinding(binding())
    await broker.guardSeen({
      harness: 'codex',
      sessionId: 'native_1',
      harnessVersion: null,
      hookDigest: null,
    })
    await broker.revokeForBypass('agex_1')
    const restarted = new LiveBroker({ dataDir, server: null })
    await restarted.load()
    const verdict = await restarted.check(CHECK)
    expect(verdict.reasonCode).toBe('guard-bypass-detected')
  })
})
