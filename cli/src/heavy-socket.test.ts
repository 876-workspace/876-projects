import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentSession } from '@876/projects'
import { createDaemonClient, daemonPaths } from '@876/projects/agent-daemon'
import { processStartTime } from '@876/projects/agent-lineage'
import { commandHeavy } from './heavy.js'
import { runDaemon, type RunningDaemon } from './daemon/index.js'
import type { DaemonApi } from './daemon/api.js'
import { ProcScanner } from './daemon/proc-scan.js'

let daemon: RunningDaemon | null = null
let home: string | undefined
afterEach(async () => {
  await daemon?.stop()
  daemon = null
  if (home) await rm(home, { recursive: true, force: true })
  vi.unstubAllEnvs()
})

describe('heavy command over the daemon socket', () => {
  it.each([
    { serverRole: 'orchestrator', clientRole: 'implementer', overtakes: true },
    { serverRole: 'implementer', clientRole: 'orchestrator', overtakes: false },
    { serverRole: null, clientRole: 'orchestrator', overtakes: false },
    { serverRole: undefined, clientRole: 'orchestrator', overtakes: false },
  ])('uses execution role $serverRole despite client role $clientRole', async ({ serverRole, clientRole, overtakes }) => {
    home = await mkdtemp(join(tmpdir(), 'eight76-heavy-socket-'))
    const env = { PROJECTS_DAEMON_DIR: join(home, 'daemon') }
    const identity: AgentSession['identity'] = {
      harness: { value: 'codex', source: 'observed' },
      harnessVersion: { value: null, source: null },
      model: { value: null, source: null },
      reasoningEffort: { value: null, source: null },
      role: 'implementer',
    }
    const session = vi.fn<DaemonApi['session']>()
      .mockResolvedValueOnce({ identity } as AgentSession)
      .mockResolvedValueOnce(serverRole === undefined ? null : {
        identity: { ...identity, role: serverRole },
      } as AgentSession)
    const api: DaemonApi = {
      session,
      reports: async () => null,
      briefScope: async () => null,
      deliver: async () => ({ ok: true }),
    }
    let availableMb = 0
    daemon = await runDaemon({
      homeDir: home, env, version: 'test', api: () => api,
      heavyCapacity: async () => ({ availableMb, totalMb: 4096, pressure: 0, cores: 2 }),
    })
    const client = createDaemonClient(daemonPaths(home, env).socket)
    const ownerStartTime = await processStartTime(process.pid)
    if (!ownerStartTime) throw new Error('test process start time unavailable')
    const request = {
      jobClass: 'check' as const, ownerPid: process.pid, ownerStartTime, maxWaitMs: 60_000,
    }
    const worker = await client.call('heavy.enqueue', {
      ...request, key: 'worker:check', executionId: 'worker-execution', role: 'orchestrator',
    })
    const candidate = await client.call('heavy.enqueue', {
      ...request, key: 'candidate:check', executionId: 'candidate-execution', role: clientRole,
    })
    expect(worker.state).toBe('queued')
    expect(candidate.state).toBe('queued')

    availableMb = 4000
    const admitted = overtakes ? candidate : worker
    const queued = overtakes ? worker : candidate
    expect(await client.call('heavy.status', { id: admitted.id })).toMatchObject({
      id: admitted.id, state: 'admitted',
    })
    expect(await client.call('heavy.status', { id: queued.id })).toMatchObject({
      id: queued.id, state: 'queued', position: 1,
      reason: `1 heavy jobs running (limit 1), behind ${overtakes ? 'candidate' : 'worker'}:check`,
      holder: expect.objectContaining({ key: `${overtakes ? 'candidate' : 'worker'}:check` }),
    })
    expect(session.mock.calls).toEqual([['worker-execution'], ['candidate-execution']])
  })

  it('exposes observed busy-heavy holders over heavy.check and blocks until exited', async () => {
    home = await mkdtemp(join(tmpdir(), 'eight76-heavy-socket-'))
    const env = { PROJECTS_DAEMON_DIR: join(home, 'daemon') }
    let busyTrees = [
      {
        pid: 9001,
        startTime: '555',
        key: 'observed:cargo:test',
        command: 'cargo test --workspace',
        argv: ['cargo', 'test', '--workspace'],
        rssMb: 2048,
        cpuCores: 1.5,
        startedAt: Date.now() - 5000,
        who: 'codex-2',
      },
    ]
    const scanner = new ProcScanner()
    vi.spyOn(scanner, 'scan').mockImplementation(async () => ({
      sampledAt: Date.now(),
      memAvailableMb: 5000,
      totalMemoryMb: 8192,
      cores: 2,
      memoryPressure: 2,
      busyTrees,
      treeRssMb: () => 0,
    }))
    daemon = await runDaemon({
      homeDir: home,
      env,
      version: 'test',
      api: () => null,
      heavyScan: scanner,
    })
    const expectedKey = `cargo-test:${basename(process.cwd())}`
    const client = createDaemonClient(daemonPaths(home, env).socket)
    const busyCheck = await client.call('heavy.check', {})
    expect(busyCheck).toMatchObject({
      busy: true,
      concurrencyCap: 1,
      observed: [expect.objectContaining({ pid: 9001, key: expectedKey, jobClass: 'test' })],
      holders: [expect.objectContaining({ pid: 9001, provenance: 'observed' })],
    })

    const ownerStartTime = await processStartTime(process.pid)
    if (!ownerStartTime) throw new Error('test process start time unavailable')
    const queued = await client.call('heavy.enqueue', {
      jobClass: 'check',
      key: 'projects:check',
      maxWaitMs: 30_000,
      ownerPid: process.pid,
      ownerStartTime,
    })
    expect(queued).toMatchObject({
      state: 'queued',
      holder: expect.objectContaining({ pid: 9001, key: expectedKey }),
    })

    busyTrees = []
    expect(await client.call('heavy.status', { id: queued.id })).toMatchObject({
      state: 'admitted',
    })
    await client.call('heavy.finish', { id: queued.id })
    expect((await client.call('heavy.check', {})).busy).toBe(false)
  })

  it('queues a second command, admits after release and records both status lines', async () => {
    home = await mkdtemp(join(tmpdir(), 'eight76-heavy-socket-'))
    vi.stubEnv('PROJECTS_DAEMON_DIR', join(home, 'daemon'))
    const paths = daemonPaths(home, process.env)
    daemon = await runDaemon({ homeDir: home, env: { PROJECTS_DAEMON_DIR: join(home, 'daemon') }, version: 'test', api: () => null,
      heavyCapacity: async () => ({ availableMb: 4000, totalMb: 4096, pressure: 0, cores: 2 }),
    })
    const client = createDaemonClient(paths.socket)
    const env = { homeDir: home, pathDirs: [], platform: 'linux' as const, pathSeparator: ':' }
    const firstLines: string[] = []
    const secondLines: string[] = []
    let release!: () => void
    const held = new Promise<void>((resolve) => { release = resolve })
    const first = commandHeavy(env, { log: (line) => firstLines.push(line) },
      ['--class', 'check', '--key', 'console:typecheck', '--', 'node'], {
        client, run: async () => { await held; return 0 },
      })
    await vi.waitFor(() => expect(firstLines).toEqual(['Admitted console:typecheck']))
    const second = commandHeavy(env, { log: (line) => secondLines.push(line) },
      ['--class', 'check', '--key', 'projects:typecheck', '--', process.execPath, '-e', 'process.exit(0)'], { client })
    try {
      await vi.waitFor(() => expect(secondLines[0]).toContain('Queued projects:typecheck: 1 heavy jobs running (limit 1), behind console:typecheck'))
    } finally { release() }
    expect(await first).toBe(0)
    expect(await second).toBe(0)
    expect(secondLines).toEqual([
      'Queued projects:typecheck: 1 heavy jobs running (limit 1), behind console:typecheck',
      'Admitted projects:typecheck',
    ])
  })
})
