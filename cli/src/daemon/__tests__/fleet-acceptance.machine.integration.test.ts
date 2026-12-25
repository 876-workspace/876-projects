/**
 * Acceptance cases for what happens on one machine: a lost machine, cleanup of
 * an accepted phase, and a machine without T3
 * (README: cli/src/daemon/__tests__/acceptance/README.md, rows M1–M3).
 *
 * Every process here is started by the test and every directory is temporary.
 * Nothing touches real worktrees, ports or the real machine guard.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AgentSessionStatus, ExecutionReport } from '@876/projects'
import { createDaemonClient, daemonPaths, type DaemonClient } from '@876/projects/agent-daemon'
import { processStartTime } from '@876/projects/agent-lineage'

import type { DaemonApi } from '../api.js'
import { IdleTracker, OwnedWorktrees, runCleanup } from '../cleanup.js'
import { runDaemon, type RunningDaemon } from '../index.js'
import { readProcfs } from '../observer.js'
import type { Delivery, QueuedOp } from '../outbox.js'
import { PortRegistry } from '../ports.js'
import { probeT3 } from '../runtimes/t3-probe.js'
import type { Entry } from '../state.js'
import { withWholeSession } from '../api-fake.js'

vi.setConfig({ testTimeout: 40_000 })

const HERE = dirname(fileURLToPath(import.meta.url))
const FAKE = (name: string) => join(HERE, '../__fixtures__/fake-harness', name)
const node = process.execPath
const TIMING = {
  pollMs: 40,
  scanMs: 200,
  heartbeatMs: 60_000,
  admissionMs: 100,
  startupWindowMs: 60_000,
  startupPollMs: 60_000,
  reportWaitMs: 100,
  reportPollMs: 20,
  killGraceMs: 200,
  // The fake workers here end at once; the short-life rule has its own test.
  failedLaunchMs: 0,
}

let home: string
let repo: string
let daemons: RunningDaemon[] = []
let delivered: QueuedOp[]
const started: number[] = []
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), '876-acceptance-machine-'))
  repo = mkdtempSync(join(tmpdir(), '876-acceptance-machine-repo-'))
  delivered = []
  vi.stubEnv('PROJECTS_DAEMON_DIR', join(home, 'daemon'))
  vi.stubEnv('HOME', home)
})
afterEach(async () => {
  for (const daemon of daemons) await daemon.stop()
  daemons = []
  // Anything this test started and the daemon did not already stop.
  for (const pid of started.splice(0)) {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      /* already gone */
    }
  }
  vi.unstubAllEnvs()
  await new Promise((r) => setTimeout(r, 300))
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  rmSync(repo, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
})

const env = () => ({ PROJECTS_DAEMON_DIR: join(home, 'daemon') })
function fakeApi(): DaemonApi {
  return withWholeSession({
    async session() {
      return { children: [], currentTask: null, note: null, lastActivityAt: null, processStatus: 'connected', endedAt: null, state: 'active' } as unknown as AgentSessionStatus
    },
    async reports() {
      return [] as ExecutionReport[]
    },
    async briefScope() {
      return { scopePaths: ['src'], forbiddenPaths: [] }
    },
    async deliver(op): Promise<Delivery> {
      delivered.push(op)
      return op.kind === 'report' ? { ok: true, reportId: 'rpt_1' } : { ok: true }
    },
  })
}
async function startDaemon(extra: Partial<Parameters<typeof runDaemon>[0]> = {}): Promise<DaemonClient> {
  const daemon = await runDaemon({
    homeDir: home,
    env: env(),
    version: 'test',
    api: () => fakeApi(),
    timing: TIMING,
    readMeminfo: async () => 'MemAvailable: 8388608 kB',
    readPressure: async () => 'some avg10=0.00',
    ...extra,
  })
  if (!daemon) throw new Error('daemon did not start')
  daemons.push(daemon)
  return createDaemonClient(daemonPaths(home, env()).socket)
}
const updates = (status: string, executionId?: string) =>
  delivered.filter(
    (op) =>
      op.kind === 'runtime-update' &&
      (op.body as { runtimeStatus?: string }).runtimeStatus === status &&
      (!executionId || op.executionId === executionId)
  )
async function until<T>(read: () => T | undefined | false, ms = 15_000) {
  const deadline = Date.now() + ms
  for (;;) {
    const value = read()
    if (value) return value
    if (Date.now() > deadline) throw new Error('condition not met in time')
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
}

describe('fleet acceptance: one machine', () => {
  it.each([
    ['manual unseen "Requires a human"', 2, 'NOT-RECORDED\tunseen\tRequires a human'],
    ['failed broken "Command failed"; manual unseen "Requires a human"', 1, 'FAIL\tbroken\tCommand failed'],
    ['passed ready "Observed"', 0, 'PASS\tready\tObserved'],
  ] as const)('records runbook outcome for %s with exit %s', (script, status, record) => {
    const out = join(home, 'acceptance-record')
    const result = spawnSync('sh', ['-c', `. "$1"; ${script}; finish`, 'acceptance', join(HERE, 'acceptance/lib.sh')], {
      env: { PATH: process.env.PATH, ACCEPTANCE_OUT: out },
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
    })
    expect(result.status).toBe(status)
    expect(result.stdout).toContain(record)
    expect(readFileSync(join(out, 'results.tsv'), 'utf8')).toContain(record)
  })

  it('M1. when the machine goes away mid-phase the binding becomes lost with the reason, and nothing is reported as done', async () => {
    const first = await startDaemon()
    await first.call('launch', {
      executionId: 'exec_phase',
      parentExecutionId: 'exec_parent',
      command: [node, FAKE('slow-worker.mjs')],
      env: { PROJECTS_EXECUTION_ID: 'exec_phase', FAKE_SLEEP_MS: '60000' },
      cwd: repo,
    })
    await until(() => updates('starting', 'exec_phase').length > 0)
    const worker = (await first.call('status', {})).processes.find((p) => p.executionId === 'exec_phase')
    expect(worker?.pid).toEqual(expect.any(Number))

    // A reboot stops the daemon and kills everything with it. The worker below is
    // the stand-in this test launched, so ending it is the test's own to do.
    await daemons[0]!.stop()
    daemons = []
    process.kill(worker!.pid!, 'SIGKILL')
    await until(() => !existsSync(`/proc/${worker!.pid}`) || undefined)
    delivered.length = 0

    // The daemon comes back with the same state directory.
    const second = await startDaemon()
    await until(() => updates('lost', 'exec_phase').length > 0)
    const lost = updates('lost', 'exec_phase')[0]!.body as Record<string, unknown>
    expect(lost.runtimeStatus).toBe('lost')
    expect(String(lost.endDetail ?? '')).not.toBe('')
    expect(lost.endClass).not.toBe('ok')
    // Nothing is claimed as finished: no completed report, no successful session end.
    for (const op of delivered) {
      if (op.kind === 'report') expect((op.body as { kind?: string }).kind).toBe('recovery')
      if (op.kind === 'end-session') expect((op.body as { outcome?: string }).outcome).not.toBe('success')
      if (op.kind === 'runtime-update') expect((op.body as { endClass?: string }).endClass).not.toBe('ok')
    }
    expect((await second.call('status', {})).processes.find((p) => p.executionId === 'exec_phase')?.phase).not.toBe('running')
  })

  it('M2. after a phase is accepted no worktree, process, dev server or branch from it remains', async () => {
    const git = (cwd: string, ...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString()
    git(repo, 'init', '-q', '-b', 'main')
    writeFileSync(join(repo, 'README.md'), 'hello\n')
    git(repo, 'add', '.')
    git(repo, 'commit', '-q', '-m', 'init')
    // The phase's worktree and branch, merged into main.
    const worktree = join(home, 'phase-worktree')
    git(repo, 'worktree', 'add', '-q', '-b', 'phase-p2', worktree)
    writeFileSync(join(worktree, 'work.txt'), 'done\n')
    git(worktree, 'add', '.')
    git(worktree, 'commit', '-q', '-m', 'phase work')
    git(repo, 'merge', '-q', '--ff-only', 'phase-p2')

    // What the phase left running: a worker's leftover in its process group, and a dev server.
    const orphan = spawn('/bin/sh', ['-c', 'sleep 300 & exit 0'], { detached: true, stdio: 'ignore', cwd: worktree })
    orphan.unref()
    const leaderPid = orphan.pid!
    const server = spawn(node, ['-e', "const s=require('http').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port)});setInterval(()=>{},1000)"], {
      detached: true,
      stdio: ['ignore', 'pipe', 'ignore'],
      cwd: worktree,
    })
    started.push(server.pid!)
    const port = await new Promise<number>((resolve) => server.stdout!.once('data', (chunk) => resolve(Number(String(chunk).trim()))))
    let table = await readProcfs()
    const leftover = [...table.values()].find((p) => p.pgid === leaderPid && p.name === 'sleep')
    expect(leftover, 'the leftover process is in the phase group').toBeDefined()
    started.push(leftover!.pid)
    const serverProcess = table.get(server.pid!)!

    const ports = new PortRegistry(join(home, 'ports.json'), { listeners: async () => [] })
    await writeFile(
      join(home, 'ports.json'),
      JSON.stringify([{ port, pid: serverProcess.pid, startTime: serverProcess.startTime, pgid: serverProcess.pgid, executionId: 'exec_phase', source: 'run', registeredAt: Date.now() }])
    )
    const entry: Entry = {
      id: 'exec:exec_phase', managed: true, phase: 'finalized', pid: leaderPid, startTime: '0', executionId: 'exec_phase',
      parentExecutionId: null, briefId: null, nativeRef: null, cwd: worktree, registeredAt: 0, spawnedAt: 0, baseline: null,
      launch: null, deadlineAt: null, startupUnconfirmed: false, sharedTree: false,
      exit: { at: 1, code: 0, known: true, signal: null, cause: 'exit', detail: null },
      recoveryReportId: null, reportReadyAt: null,
    } as unknown as Entry

    // The pass sees them idle for longer than the ten-minute window.
    const tracker = new IdleTracker()
    const t0 = Date.now()
    table = await readProcfs()
    tracker.update(table, t0)
    const runs = join(home, 'runs')
    await mkdir(runs, { recursive: true })
    const report = await runCleanup({
      homeDir: home,
      runsDir: runs,
      trigger: 'run',
      runId: null,
      repositories: [repo],
      entries: [entry],
      owned: new OwnedWorktrees(join(home, 'owned.json')),
      ports,
      tracker,
      sessions: async () => ({ endedAt: Math.floor(t0 / 1000) - 3600, runId: null }) as never,
      read: readProcfs,
      now: () => t0 + 11 * 60_000,
      statfs: async () => ({ totalBytes: 100, freeBytes: 60 }),
    })

    const gone = (pid: number) => !existsSync(`/proc/${pid}`) || /\) Z /.test(spawnSync('cat', [`/proc/${pid}/stat`], { encoding: 'utf8' }).stdout)
    // Worktree and branch.
    expect(existsSync(worktree)).toBe(false)
    expect(git(repo, 'branch', '--list', 'phase-p2').trim()).toBe('')
    expect(git(repo, 'worktree', 'list', '--porcelain').match(/^worktree /gm)).toHaveLength(1)
    // Process and dev server, and its port.
    await until(() => (gone(leftover!.pid) && gone(server.pid!)) || undefined)
    expect(ports.list()).toEqual([])
    const kinds = report.actions.map((action) => action.kind)
    expect(kinds).toEqual(expect.arrayContaining(['process', 'dev-server', 'worktree', 'branch']))
  })

  it('M3. a machine without T3 still supervises, queues and reports', async () => {
    // No t3 binary: the probe finds nothing and says so, without failing.
    const missing = Object.assign(new Error('spawn t3 ENOENT'), { code: 'ENOENT' })
    expect(
      await probeT3(async () => {
        throw missing
      })
    ).toEqual({ t3EnvironmentId: null, t3Version: null, t3LinkedEnvironments: [] })

    // A daemon on a PATH that has no t3 at all.
    const bin = join(home, 'bin')
    mkdirSync(bin)
    const client = await startDaemon({ env: { ...env(), PATH: bin, HOME: home }, heavyCapacity: async () => ({ availableMb: 4000, totalMb: 4096, pressure: 0, cores: 4 }) })

    // Queue.
    const ownerStartTime = await processStartTime(process.pid)
    const admitted = await client.call('heavy.enqueue', { jobClass: 'check', key: 'projects:typecheck', ownerPid: process.pid, ownerStartTime: ownerStartTime! })
    expect(admitted.state).toBe('admitted')
    await client.call('heavy.finish', { id: admitted.id })
    expect((await client.call('heavy.check', {})).busy).toBe(false)

    // Supervision and the delivery of its result.
    const marker = join(home, 'report-marker')
    await client.call('launch', { executionId: 'exec_no_t3', command: [node, FAKE('report-then-exit.mjs')], env: { PROJECTS_EXECUTION_ID: 'exec_no_t3', FAKE_REPORT_FILE: marker }, cwd: repo })
    await until(() => updates('exited', 'exec_no_t3').length > 0)
    expect(updates('exited', 'exec_no_t3')[0]!.body).toMatchObject({ runtimeStatus: 'exited' })
    expect((await client.call('status', {})).processes.some((p) => p.executionId === 'exec_no_t3')).toBe(true)
    // Cleanup and quotas run without T3 in the sibling cases M2, U1–U6 and H1–H7.
  })
})
