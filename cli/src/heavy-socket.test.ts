import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentSession } from '@876/projects'
import { createDaemonClient, daemonPaths } from '@876/projects/agent-daemon'
import { processStartTime } from '@876/projects/agent-lineage'
import { commandHeavy } from './heavy.js'
import { runDaemon, type RunningDaemon } from './daemon/index.js'
import type { DaemonApi, HeavyVerificationApi } from './daemon/api.js'
import { ProcScanner } from './daemon/proc-scan.js'
import { ProcessObserver } from './daemon/observer.js'

const execFileAsync = promisify(execFile)

let daemon: RunningDaemon | null = null
let home: string | undefined
afterEach(async () => {
  await daemon?.stop()
  daemon = null
  if (home) await rm(home, { recursive: true, force: true })
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('heavy command over the daemon socket', () => {
  it('answers a fleet read with no fleet when the machine has no credentials', async () => {
    home = await mkdtemp(join(tmpdir(), 'eight76-heavy-fleet-'))
    const env = { PROJECTS_DAEMON_DIR: join(home, 'daemon') }
    daemon = await runDaemon({ homeDir: home, env, version: 'test', api: () => null })
    const client = createDaemonClient(daemonPaths(home, env).socket)
    expect(await client.call('heavy.fleet', {})).toEqual({
      fleet: null,
      machineId: expect.any(String),
    })
  })

  it.each([
    {
      constraint: 'the configured idle floor',
      availableMb: 899,
      pressure: 0,
      workerReason: '899 MB available, 900 MB required',
      heavyReason:
        "no heavy job running, but 899 MB available is under this machine's 900 MB floor",
    },
    {
      constraint: 'memory pressure',
      availableMb: 900,
      pressure: 20,
      workerReason: 'memory pressure 20% (launches pause at 20% or higher)',
      heavyReason: 'memory pressure 20% (launches pause at 20% or higher)',
    },
  ])('holds worker launches and accepts heavy work under $constraint', async ({
    availableMb,
    pressure,
    workerReason,
    heavyReason,
  }) => {
    home = await mkdtemp(join(tmpdir(), 'eight76-heavy-socket-'))
    await mkdir(join(home, '.876'))
    await writeFile(join(home, '.876', 'machine.json'), '{"heavyIdleFloorMb":900}')
    const env = { PROJECTS_DAEMON_DIR: join(home, 'daemon') }
    // Launch admission subtracts AI processes found on the real host.
    vi.spyOn(ProcessObserver.prototype, 'externalMemoryMb').mockResolvedValue(0)
    daemon = await runDaemon({
      homeDir: home,
      env,
      version: 'test',
      api: () => null,
      readMeminfo: async () => `MemAvailable: ${availableMb * 1024} kB`,
      readPressure: async () => `some avg10=${pressure}`,
      heavyCapacity: async () => ({
        availableMb,
        pressure,
        totalMb: 4096,
        cores: 2,
      }),
    })
    const client = createDaemonClient(daemonPaths(home, env).socket)
    expect(
      await client.call('launch', {
        executionId: 'exec_low_memory',
        command: [process.execPath, '-e', 'process.exit(0)'],
        cwd: home,
        env: {},
        minMemoryMb: 128,
      })
    ).toMatchObject({
      accepted: true,
      state: 'queued',
      warnings: [],
      queuedReason: workerReason,
      admission: {
        decision: 'queued',
        reason: workerReason,
      },
    })

    const ownerStartTime = await processStartTime(process.pid)
    if (!ownerStartTime) throw new Error('test process start time unavailable')
    const job = await client.call('heavy.enqueue', {
      jobClass: 'check',
      key: 'projects:check',
      memoryMb: 512,
      ownerPid: process.pid,
      ownerStartTime,
      maxWaitMs: 60_000,
    })
    expect(job).toMatchObject({ state: 'queued', position: 1, reason: heavyReason })

    availableMb = 900
    pressure = 0
    expect(await client.call('heavy.status', { id: job.id })).toMatchObject({
      id: job.id,
      state: 'admitted',
    })
    await client.call('heavy.finish', { id: job.id })
  })

  it('queues a 4 GB heavy job on a 400 MB available host instead of admitting it to OOM (PROJ-251)', async () => {
    home = await mkdtemp(join(tmpdir(), 'eight76-heavy-socket-'))
    const env = { PROJECTS_DAEMON_DIR: join(home, 'daemon') }
    let availableMb = 400
    daemon = await runDaemon({
      homeDir: home,
      env,
      version: 'test',
      api: () => null,
      heavyCapacity: async () => ({
        availableMb,
        pressure: 0,
        totalMb: 8192,
        cores: 4,
      }),
    })
    const client = createDaemonClient(daemonPaths(home, env).socket)
    const ownerStartTime = await processStartTime(process.pid)
    if (!ownerStartTime) throw new Error('test process start time unavailable')

    const job = await client.call('heavy.enqueue', {
      jobClass: 'build',
      key: 'projects:big-build',
      memoryMb: 4096,
      ownerPid: process.pid,
      ownerStartTime,
      maxWaitMs: 60_000,
    })
    expect(job).toMatchObject({
      state: 'queued',
      position: 1,
      reason: expect.stringContaining('400 MB available'),
    })
    expect(job.reason).toContain('4096 MB required')

    // Even when above the 700 MB floor, 1200 MB still queues a 4 GB job.
    availableMb = 1200
    expect(await client.call('heavy.status', { id: job.id })).toMatchObject({
      id: job.id,
      state: 'queued',
      reason: expect.stringContaining('4096 MB required'),
    })

    // Once 4096+ MB is available, the job is admitted.
    availableMb = 4200
    expect(await client.call('heavy.status', { id: job.id })).toMatchObject({
      id: job.id,
      state: 'admitted',
    })
    await client.call('heavy.finish', { id: job.id })
  })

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

  it('coalesces concurrent --verify requests with identical fingerprint over the daemon socket and runs changed fingerprints separately', async () => {
    home = await mkdtemp(join(tmpdir(), 'eight76-heavy-socket-'))
    const repo = join(home, 'repo')
    await mkdir(repo, { recursive: true })
    const gitEnv = {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    }
    await execFileAsync('git', ['init'], { cwd: repo, env: gitEnv })
    await writeFile(join(repo, 'app.ts'), 'export const value = 1\n', 'utf8')
    await execFileAsync('git', ['add', '.'], { cwd: repo, env: gitEnv })
    await execFileAsync('git', ['commit', '-m', 'init'], { cwd: repo, env: gitEnv })

    const daemonEnv = { PROJECTS_DAEMON_DIR: join(home, 'daemon') }
    vi.stubEnv('PROJECTS_DAEMON_DIR', daemonEnv.PROJECTS_DAEMON_DIR)
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'exec_socket_verify')
    daemon = await runDaemon({
      homeDir: home,
      env: daemonEnv,
      version: 'test',
      api: () => null,
      heavyCapacity: async () => ({ availableMb: 4000, totalMb: 4096, pressure: 0, cores: 2 }),
    })

    const client = createDaemonClient(daemonPaths(home, daemonEnv).socket)
    const cliEnv = { homeDir: home, pathDirs: [], platform: 'linux' as const, pathSeparator: ':' }
    let createdCount = 0
    const verificationApi: HeavyVerificationApi = {
      resolveRunId: vi.fn(async () => 'run_socket_1'),
      createVerification: vi.fn(async () => ({ id: `verif_${++createdCount}` })),
      updateVerification: vi.fn(async () => true),
    }

    let leaderEntered!: () => void
    const enteredPromise = new Promise<void>((resolve) => { leaderEntered = resolve })
    let releaseLeader!: () => void
    const heldLeader = new Promise<void>((resolve) => { releaseLeader = resolve })

    const runFirst = vi.fn(async (_cmd, opts: Parameters<typeof import('./heavy.js').runHeavyCommand>[1]) => {
      leaderEntered()
      await heldLeader
      opts.onOutputCapture?.({ outputDigest: 'a'.repeat(64), testCount: 6, failureCount: 1 })
      return 1
    })
    const runSecond = vi.fn(async () => 0)
    const runThird = vi.fn(async (_cmd, opts: Parameters<typeof import('./heavy.js').runHeavyCommand>[1]) => {
      opts.onOutputCapture?.({ outputDigest: 'b'.repeat(64), testCount: 6, failureCount: 0 })
      return 0
    })

    const firstLines: string[] = []
    const secondLines: string[] = []
    const cmd = ['--verify', 'cli-unit', '--', 'pnpm', 'exec', 'vitest', 'run']

    const firstPromise = commandHeavy(cliEnv, { log: (line) => firstLines.push(line) }, cmd, {
      client,
      run: runFirst,
      verificationApi,
      machineId: async () => 'mach_sock',
      cwd: repo,
    })

    await enteredPromise
    const secondPromise = commandHeavy(cliEnv, { log: (line) => secondLines.push(line) }, cmd, {
      client,
      run: runSecond,
      verificationApi,
      machineId: async () => 'mach_sock',
      cwd: repo,
    })

    try {
      await vi.waitFor(
        () => expect(secondLines[0] ?? '').toContain('Sharing in-flight verification cli-unit (verif_1)'),
        { timeout: 4000 }
      )
    } finally {
      releaseLeader()
    }

    expect(await firstPromise).toBe(1)
    expect(await secondPromise).toBe(1)
    expect(runFirst).toHaveBeenCalledOnce()
    expect(runSecond).not.toHaveBeenCalled()
    expect(verificationApi.createVerification).toHaveBeenCalledTimes(1)
    expect(verificationApi.updateVerification).toHaveBeenCalledWith(
      'verif_1',
      expect.objectContaining({ status: 'failed', exitCode: 1, testCount: 6, failureCount: 1 })
    )
    expect(secondLines).toEqual([
      'Sharing in-flight verification cli-unit (verif_1)',
      'Shared verification cli-unit (verif_1): failed (exit 1)',
    ])

    // Changing one tracked file changes fingerprint, so a new request runs separately.
    await writeFile(join(repo, 'app.ts'), 'export const value = 2\n', 'utf8')
    const thirdCode = await commandHeavy(cliEnv, { log: vi.fn() }, cmd, {
      client,
      run: runThird,
      verificationApi,
      machineId: async () => 'mach_sock',
      cwd: repo,
    })
    expect(thirdCode).toBe(0)
    expect(runThird).toHaveBeenCalledOnce()
    expect(verificationApi.createVerification).toHaveBeenCalledTimes(2)
  }, 15_000)
})
