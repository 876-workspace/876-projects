import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import {
  mkdir,
  mkdtemp,
  readdir,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type {
  CleanupReport,
  MachineCommand,
  ObservedProcess,
} from '@876/projects'

import {
  abortOpencodeSessions,
  classifyWorktree,
  CleanupService,
  diskVerdict,
  IdleTracker,
  liveStartTime,
  OwnedWorktrees,
  opencodeAttachUrl,
  parseWorktreeList,
  reapOrphans,
  runCleanup,
  stopCandidates,
  stopOne,
  stopVerified,
  sweepLeftovers,
  type WorktreeFacts,
} from './cleanup.js'
import { machineCommandHandler } from './command-channel.js'
import type { ProcessTable, RawProcess } from './observer.js'
import { PortRegistry } from './ports.js'
import type { Entry } from './state.js'

const MIN = 60_000
const raw = (pid: number, overrides: Partial<RawProcess> = {}): RawProcess => ({
  pid,
  ppid: 1,
  pgid: pid,
  sid: pid,
  startTime: String(pid * 10),
  name: 'node',
  args: ['node', 'server.js'],
  cpuSeconds: 1,
  cpuPercent: null,
  rssBytes: 0,
  elapsedSeconds: 0,
  cwd: null,
  env: {},
  ...overrides,
})
const table = (...processes: RawProcess[]): ProcessTable =>
  new Map(processes.map((process) => [process.pid, process]))

const entry = (overrides: Partial<Entry> = {}): Entry => ({
  id: 'e1',
  managed: true,
  phase: 'finalized',
  pid: 100,
  startTime: '500',
  executionId: 'exe_1',
  parentExecutionId: null,
  briefId: null,
  nativeRef: null,
  cwd: '/work',
  registeredAt: 0,
  spawnedAt: 0,
  baseline: null,
  launch: null,
  deadlineAt: null,
  startupUnconfirmed: false,
  sharedTree: false,
  exit: {
    at: 1,
    code: 0,
    known: true,
    signal: null,
    cause: 'exit',
    detail: null,
  },
  recoveryReportId: null,
  reportReadyAt: null,
  runtimeStatus: null,
  endReason: null,
  reportId: null,
  seq: null,
  finalizedAt: 2,
  ...overrides,
})

/** A tracker that has watched the table, unchanged, for `minutes`. */
function idleTracker(processes: ProcessTable, minutes: number, now: number) {
  const tracker = new IdleTracker()
  tracker.update(processes, now - minutes * MIN)
  tracker.update(processes, now)
  return tracker
}

const dirs: string[] = []
const children: ChildProcess[] = []
afterEach(async () => {
  for (const child of children.splice(0)) {
    try {
      process.kill(-child.pid!, 'SIGKILL')
    } catch {
      /* Already gone. */
    }
  }
  for (const dir of dirs.splice(0))
    await rm(dir, { recursive: true, force: true })
})
const temp = async (prefix: string) => {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

describe('IdleTracker', () => {
  it('counts idleness from the first sample and restarts it when the process is busy', () => {
    const tracker = new IdleTracker()
    const process = raw(7, { cpuSeconds: 10 })
    expect(tracker.idleFor(process, 0)).toBeNull()
    tracker.update(table(process), 0)
    tracker.update(table({ ...process, cpuSeconds: 10.1 }), 60_000) // 0.17%: idle
    expect(tracker.idleFor(process, 60_000)).toBe(60_000)
    expect(tracker.busy(process)).toBe(false)
    tracker.update(table({ ...process, cpuSeconds: 13 }), 120_000) // 4.8%: busy
    expect(tracker.idleFor(process, 120_000)).toBe(0)
    expect(tracker.busy(process)).toBe(true)
  })
})

describe.runIf(process.platform === 'linux')('stopVerified', () => {
  const start = async (script: string) => {
    const child = spawn('/bin/sh', ['-c', script], {
      detached: true,
      stdio: 'ignore',
    })
    children.push(child)
    await new Promise((resolve) => child.once('spawn', resolve))
    await new Promise((resolve) => setTimeout(resolve, 100))
    return { pid: child.pid!, startTime: (await liveStartTime(child.pid!))! }
  }

  it('stops a process group with SIGTERM', async () => {
    const target = await start('sleep 30')
    expect(
      await stopVerified([target], { group: target.pid, graceMs: 2000 })
    ).toEqual({
      stopped: 1,
      killed: 0,
    })
    expect(await liveStartTime(target.pid)).toBeNull()
  })

  it('sends SIGKILL after the grace period', async () => {
    const target = await start('trap "" TERM; while :; do sleep 1; done')
    expect(await stopVerified([target], { graceMs: 300 })).toEqual({
      stopped: 1,
      killed: 1,
    })
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(await liveStartTime(target.pid)).toBeNull()
  })

  it('never signals a pid whose start time differs', async () => {
    const target = await start('sleep 30')
    expect(
      await stopVerified([{ pid: target.pid, startTime: '1' }], {
        group: target.pid,
      })
    ).toEqual({ stopped: 0, killed: 0 })
    expect(await liveStartTime(target.pid)).toBe(target.startTime)
  })
})

describe('opencode', () => {
  it('finds the attached server of an opencode run client', () => {
    expect(
      opencodeAttachUrl([
        'opencode',
        'run',
        '--attach',
        'http://127.0.0.1:4096',
        'go',
      ])
    ).toBe('http://127.0.0.1:4096')
    expect(opencodeAttachUrl(['opencode', 'run', '--attach=http://h:1'])).toBe(
      'http://h:1'
    )
    expect(opencodeAttachUrl(['opencode', 'run', 'go'])).toBeNull()
    expect(opencodeAttachUrl(['node', 'x', '--attach', 'u'])).toBeNull()
  })

  it('aborts only busy sessions in the working directory', async () => {
    const calls: string[] = []
    const fetcher = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        calls.push(`${init?.method ?? 'GET'} ${String(url)}`)
        const body = String(url).endsWith('/session/status')
          ? { s1: { type: 'busy' }, s2: { type: 'idle' }, s3: { type: 'busy' } }
          : String(url).endsWith('/session')
            ? [
                { id: 's1', directory: '/work/a' },
                { id: 's2', directory: '/work/a' },
                { id: 's3', directory: '/work/b' },
              ]
            : true
        return new Response(JSON.stringify(body), { status: 200 })
      }
    )
    expect(
      await abortOpencodeSessions(
        'http://oc:4096/',
        '/work/a',
        fetcher as typeof fetch
      )
    ).toEqual(['s1'])
    expect(calls).toContain('POST http://oc:4096/session/s1/abort')
    expect(calls.filter((call) => call.startsWith('POST'))).toHaveLength(1)
  })
})

describe('reaping managed orphans', () => {
  const now = 100 * MIN

  it('reaps the surviving group of an ended launch, aborting opencode first, and records it', async () => {
    const processes = table(
      raw(101, { pgid: 100, sid: 100, startTime: '600' }),
      raw(102, {
        pgid: 100,
        sid: 100,
        ppid: 101,
        startTime: '700',
        name: 'opencode',
        args: ['opencode', 'run', '--attach', 'http://oc:1'],
      }),
      raw(300, { startTime: '800' })
    )
    const stop = vi.fn(async () => ({ stopped: 2, killed: 0 }))
    const abort = vi.fn(async () => ['ses_1'])
    const recorded: string[] = []
    const result = await reapOrphans({
      entries: [entry()],
      table: processes,
      now,
      tracker: idleTracker(processes, 10, now),
      stop,
      abortOpencode: abort,
      recordOnBinding: async (executionId, action) => {
        recorded.push(`${executionId}: ${action.reason}`)
      },
    })
    expect(abort).toHaveBeenCalledWith('http://oc:1', '/work')
    expect(stop).toHaveBeenCalledWith(
      [
        expect.objectContaining({ pid: 101 }),
        expect.objectContaining({ pid: 102 }),
      ],
      { group: 100 }
    )
    expect(result.actions).toEqual([
      {
        kind: 'process',
        target: '101:600, 102:700 (group 100)',
        reason:
          'its managed Execution exe_1 ended; idle for 10 min; SIGTERM to the group; opencode sessions aborted first: ses_1',
      },
    ])
    expect(recorded).toEqual([`exe_1: ${result.actions[0]!.reason}`])
  })

  it('keeps the whole group while any member is busy or not yet idle for 10 minutes', async () => {
    const processes = table(raw(101, { pgid: 100 }), raw(102, { pgid: 100 }))
    const tracker = idleTracker(processes, 10, now)
    tracker.update(
      table(raw(101, { pgid: 100 }), raw(102, { pgid: 100, cpuSeconds: 100 })),
      now + 1000
    )
    const stop = vi.fn()
    const result = await reapOrphans({
      entries: [entry()],
      table: processes,
      now: now + 1000,
      tracker,
      stop,
    })
    expect(stop).not.toHaveBeenCalled()
    expect(result.kept[0]!.reason).toMatch(/not been idle for 10 min/)
  })

  it('leaves live leaders, reused leader pids and protected members alone', async () => {
    const stop = vi.fn()
    const live = table(raw(100, { startTime: '500' }), raw(101, { pgid: 100 }))
    await reapOrphans({
      entries: [entry()],
      table: live,
      now,
      tracker: idleTracker(live, 20, now),
      stop,
    })
    const reused = table(
      raw(100, { startTime: '999' }),
      raw(101, { pgid: 100 })
    )
    await reapOrphans({
      entries: [entry()],
      table: reused,
      now,
      tracker: idleTracker(reused, 20, now),
      stop,
    })
    const running = table(raw(101, { pgid: 100 }))
    await reapOrphans({
      entries: [entry({ exit: null, phase: 'running' })],
      table: running,
      now,
      tracker: idleTracker(running, 20, now),
      stop,
    })
    const guarded = table(
      raw(101, { pgid: 100, name: 'cloudflared', args: ['cloudflared'] })
    )
    const result = await reapOrphans({
      entries: [entry()],
      table: guarded,
      now,
      tracker: idleTracker(guarded, 20, now),
      stop,
    })
    expect(stop).not.toHaveBeenCalled()
    expect(result.kept[0]!.reason).toBe('cloudflared')
  })
})

describe('stop candidates', () => {
  const now = 100 * MIN
  const observed = (
    process: RawProcess,
    executionId: string | null
  ): ObservedProcess => ({
    pid: process.pid,
    startTime: process.startTime,
    harness: 'claude',
    parents: [],
    cwd: process.cwd,
    cpuPercent: 0,
    rssBytes: 0,
    account: null,
    executionId,
    protected: false,
    protectedReason: null,
  })

  it('lists observed processes whose session ended, never managed ones', async () => {
    const ended = raw(201, { name: 'claude', args: ['claude'], cwd: '/work' })
    const open = raw(202, { name: 'claude', args: ['claude'], cwd: '/work' })
    const unlinked = raw(203, {
      name: 'claude',
      args: ['claude'],
      cwd: '/gone',
    })
    const managed = raw(204, {
      name: 'claude',
      args: ['claude'],
      pgid: 100,
      cwd: '/gone',
    })
    const processes = table(ended, open, unlinked, managed)
    const candidates = await stopCandidates({
      table: processes,
      tracker: idleTracker(processes, 15, now),
      now,
      observed: [
        observed(ended, 'exe_ended'),
        observed(open, 'exe_open'),
        observed(unlinked, null),
        observed(managed, null),
      ],
      managed: [
        { leaderPid: 100, leaderStartTime: '500', executionId: 'exe_m' },
      ],
      sessions: async (id) =>
        id === 'exe_ended'
          ? { endedAt: now - 30 * MIN, runId: 'run_1' }
          : { endedAt: null, runId: 'run_1' },
      cwdExists: (path) => path !== '/gone',
    })
    expect(candidates).toEqual([
      {
        pid: 201,
        startTime: '2010',
        harness: 'claude',
        cwd: '/work',
        executionId: 'exe_ended',
        reason: 'its session exe_ended ended 30 min ago; idle for 15 min',
      },
      {
        pid: 203,
        startTime: '2030',
        harness: 'claude',
        cwd: '/gone',
        executionId: null,
        reason: 'its working directory no longer exists; idle for 15 min',
      },
    ])
  })

  it('rechecks the rule before a requested stop and records the requester', async () => {
    const ended = raw(201, {
      name: 'claude',
      args: ['claude'],
      env: { PROJECTS_EXECUTION_ID: 'exe_ended' },
    })
    const guarded = raw(202, { name: 'claude', args: ['claude'], ppid: 50 })
    const processes = table(
      ended,
      guarded,
      raw(50, { name: 'tmux: server', args: ['tmux'] })
    )
    const stop = vi.fn(async () => ({ stopped: 1, killed: 0 }))
    const common = {
      table: processes,
      tracker: idleTracker(processes, 15, now),
      entries: [],
      sessions: async () => ({ endedAt: now - 30 * MIN, runId: 'run_1' }),
      homeDir: '/home/u',
      now: () => now,
      stop,
    }
    const done = await stopOne({
      ...common,
      pid: 201,
      startTime: '2010',
      requestedBy: 'exe_orch',
      commandId: 'cmd_1',
    })
    expect(done.commandId).toBe('cmd_1')
    expect(done.actions).toEqual([
      {
        kind: 'process',
        target: '201:2010',
        reason:
          'stopped: its session exe_ended ended 30 min ago; idle for 15 min; requested by exe_orch',
      },
    ])
    expect(stop).toHaveBeenCalledWith([expect.objectContaining({ pid: 201 })], {
      group: null,
    })

    const refused = await stopOne({
      ...common,
      pid: 202,
      startTime: '2020',
      requestedBy: null,
    })
    expect(refused.kept[0]!.reason).toBe(
      'not stopped (protected): attached terminal session'
    )
    const missing = await stopOne({
      ...common,
      pid: 201,
      startTime: '1',
      requestedBy: null,
    })
    expect(missing.kept[0]!.reason).toMatch(/^not running/)
    expect(stop).toHaveBeenCalledTimes(1)
  })
})

describe('worktree classification', () => {
  const facts = (overrides: Partial<WorktreeFacts>): WorktreeFacts => ({
    path: '/r/wt',
    head: 'abc',
    branch: 'phase',
    main: false,
    locked: false,
    prunable: false,
    repo: '/r',
    origin: 'daemon',
    pinned: false,
    attached: false,
    dirty: false,
    mergedInto: null,
    pushedTo: null,
    ...overrides,
  })

  it.each([
    [
      { pinned: true, mergedInto: 'main' },
      'unknown',
      'pinned source checkout; never removed',
    ],
    [{ attached: true, dirty: true }, 'attached', 'a live process works in it'],
    [
      { dirty: true, mergedInto: 'main' },
      'dirty',
      'uncommitted or untracked changes; never removed',
    ],
    [{ dirty: null }, 'unknown', 'git status could not be read'],
    [{ locked: true, mergedInto: 'main' }, 'unknown', 'locked'],
    [
      { mergedInto: 'origin/main' },
      'removable',
      'clean and merged into origin/main',
    ],
    [
      { pushedTo: 'origin/phase' },
      'removable',
      'clean and fully pushed to origin/phase',
    ],
    [
      {},
      'unknown',
      'clean, but has commits that are neither merged nor pushed',
    ],
  ] as const)('%o → %s', (overrides, expected, reason) => {
    expect(classifyWorktree(facts(overrides))).toEqual({
      class: expected,
      reason,
    })
  })

  it('parses git worktree list output', () => {
    expect(
      parseWorktreeList(
        'worktree /r\nHEAD aaa\nbranch refs/heads/main\n\nworktree /r/.claude/worktrees/agent-1\nHEAD bbb\ndetached\nlocked\n\nworktree /gone\nHEAD ccc\nbranch refs/heads/x\nprunable gitdir file points to non-existent location\n'
      )
    ).toEqual([
      {
        path: '/r',
        head: 'aaa',
        branch: 'main',
        main: true,
        locked: false,
        prunable: false,
      },
      {
        path: '/r/.claude/worktrees/agent-1',
        head: 'bbb',
        branch: null,
        main: false,
        locked: true,
        prunable: false,
      },
      {
        path: '/gone',
        head: 'ccc',
        branch: 'x',
        main: false,
        locked: false,
        prunable: true,
      },
    ])
  })

  it('proposes pnpm store prune at 80% and alerts at 85%', () => {
    expect(diskVerdict(100, 25)).toEqual({
      usedPercent: 75,
      propose: false,
      alert: false,
    })
    expect(diskVerdict(100, 20)).toEqual({
      usedPercent: 80,
      propose: true,
      alert: false,
    })
    expect(diskVerdict(100, 15)).toEqual({
      usedPercent: 85,
      propose: true,
      alert: true,
    })
  })
})

const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    'git',
    ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args],
    {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  ).toString()

/** A disposable repository with every kind of worktree the pass must handle. */
async function fixtureRepo() {
  const root = await temp('cleanup-')
  const repo = join(root, 'repo')
  await mkdir(repo)
  git(repo, 'init', '-q', '-b', 'main')
  await writeFile(join(repo, 'README.md'), 'hello\n')
  git(repo, 'add', '.')
  git(repo, 'commit', '-q', '-m', 'init')
  const tree = (name: string, branch: string) => {
    const path = join(root, name)
    git(repo, 'worktree', 'add', '-q', '-b', branch, path)
    return path
  }
  const merged = tree('merged', 'phase-merged')
  await writeFile(join(merged, 'a.txt'), 'a\n')
  git(merged, 'add', '.')
  git(merged, 'commit', '-q', '-m', 'phase work')
  git(repo, 'merge', '-q', '--ff-only', 'phase-merged')
  const dirty = tree('dirty', 'phase-dirty')
  await writeFile(join(dirty, 'wip.txt'), 'unsaved\n')
  const attached = tree('attached', 'phase-attached')
  const unmerged = tree('unmerged', 'phase-unmerged')
  await writeFile(join(unmerged, 'b.txt'), 'b\n')
  git(unmerged, 'add', '.')
  git(unmerged, 'commit', '-q', '-m', 'not merged')
  await mkdir(join(repo, '.claude', 'worktrees'), { recursive: true })
  const agent = join(repo, '.claude', 'worktrees', 'agent-abc')
  git(repo, 'worktree', 'add', '-q', '-b', 'agent-abc', agent)
  await mkdir(join(root, '.projects-source'))
  const pinned = join(root, '.projects-source', 'pin1')
  git(repo, 'worktree', 'add', '-q', '--detach', pinned)
  git(repo, 'branch', 'old-feature', 'main~1')
  return { root, repo, merged, dirty, attached, unmerged, agent, pinned }
}

describe.runIf(process.platform === 'linux')('runCleanup', () => {
  it('removes only the daemon’s clean merged worktree and branch, and proposes or keeps the rest', async () => {
    const fx = await fixtureRepo()
    const home = await temp('cleanup-home-')
    const runs = join(home, 'runs')
    await mkdir(runs)
    for (let index = 0; index < 22; index++) {
      const file = join(runs, `exe_${index}.log`)
      await writeFile(file, '')
      await utimes(file, index, index)
    }
    const owned = new OwnedWorktrees(join(home, 'owned.json'))
    const managed = (cwd: string, id: string) =>
      entry({ id, executionId: id, cwd, pid: null })
    const report = await runCleanup({
      homeDir: home,
      runsDir: runs,
      trigger: 'run',
      runId: 'run_1',
      repositories: [fx.repo],
      // Managed launches ran in these worktrees, so the daemon owns them.
      entries: [
        managed(fx.merged, 'exe_a'),
        managed(fx.dirty, 'exe_b'),
        managed(fx.attached, 'exe_c'),
        managed(fx.unmerged, 'exe_d'),
      ],
      owned,
      ports: new PortRegistry(join(home, 'ports.json'), {
        listeners: async () => [],
      }),
      tracker: new IdleTracker(),
      sessions: async () => undefined,
      read: async () => new Map(),
      cwds: async () => [join(fx.attached, 'src')],
      now: () => 1_800_000_000_000,
      statfs: async () => ({ totalBytes: 100, freeBytes: 14 }),
    })

    expect(existsSync(fx.merged)).toBe(false)
    expect(git(fx.repo, 'branch', '--list', 'phase-merged').trim()).toBe('')
    for (const kept of [
      fx.dirty,
      fx.attached,
      fx.unmerged,
      fx.agent,
      fx.pinned,
    ])
      expect(existsSync(kept)).toBe(true)
    expect(git(fx.repo, 'branch', '--list', 'old-feature').trim()).toBe(
      'old-feature'
    )

    const lines = (items: CleanupReport['actions']) =>
      items.map(
        (item) =>
          `${item.kind} ${item.target.replace(fx.root, '<root>')}: ${item.reason}`
      )
    expect(lines(report.actions)).toEqual([
      'log exe_1.log: older than the newest 20 run logs',
      'log exe_0.log: older than the newest 20 run logs',
      'worktree <root>/merged [phase-merged]: removed: clean and merged into main',
      'branch <root>/repo phase-merged: deleted: phase branch merged into main',
    ])
    expect(lines(report.proposals)).toEqual([
      'worktree <root>/repo/.claude/worktrees/agent-abc [agent-abc]: removable: clean and merged into main; created by Claude Code',
      'branch <root>/repo old-feature: merged into main',
      'disk ' + home + ': home volume 86% used; alert at 85%',
      'pnpm-store pnpm store prune: home volume 86% used (at least 80%)',
    ])
    expect(lines(report.kept).sort()).toEqual([
      'worktree <root>/.projects-source/pin1: unknown: pinned source checkout; never removed',
      'worktree <root>/attached [phase-attached]: attached: a live process works in it',
      'worktree <root>/dirty [phase-dirty]: dirty: uncommitted or untracked changes; never removed',
      'worktree <root>/unmerged [phase-unmerged]: unknown: clean, but has commits that are neither merged nor pushed',
    ])
    expect(report).toMatchObject({
      trigger: 'run',
      runId: 'run_1',
      disk: { usedPercent: 86, alert: true },
    })
    expect((await readdir(runs)).length).toBe(20)
    // Ownership survives the journal: the kept worktrees stay registered.
    expect((await owned.load()).map((item) => item.path).sort()).toEqual(
      [fx.attached, fx.dirty, fx.unmerged].sort()
    )
  })

  it('removes an ended worker’s clean worktree and branch when it has no commits beyond its launch base', async () => {
    const root = await temp('cleanup-empty-')
    const repo = join(root, 'repo')
    await mkdir(repo)
    git(repo, 'init', '-q', '-b', 'main')
    await writeFile(join(repo, 'README.md'), 'hello\n')
    git(repo, 'add', '.')
    git(repo, 'commit', '-q', '-m', 'init')
    // The worker launched from a feature base that main does not contain.
    git(repo, 'checkout', '-q', '-b', 'feat/base')
    await writeFile(join(repo, 'base.txt'), 'base\n')
    git(repo, 'add', '.')
    git(repo, 'commit', '-q', '-m', 'feature base')
    const start = git(repo, 'rev-parse', 'HEAD').trim()
    git(repo, 'checkout', '-q', 'main')
    const worker = join(root, 'worker')
    git(repo, 'worktree', 'add', '-q', '-b', 'fix/worker', worker, start)
    const home = await temp('cleanup-empty-home-')
    const runs = join(home, 'runs')
    await mkdir(runs)
    const owned = new OwnedWorktrees(join(home, 'owned.json'))
    await owned.set([{ path: worker, repo, branch: 'fix/worker', start }])
    const report = await runCleanup({
      homeDir: home,
      runsDir: runs,
      trigger: 'run',
      runId: 'run_2',
      repositories: [repo],
      entries: [],
      owned,
      ports: new PortRegistry(join(home, 'ports.json'), {
        listeners: async () => [],
      }),
      tracker: new IdleTracker(),
      sessions: async () => undefined,
      read: async () => new Map(),
      cwds: async () => [],
      now: () => 1_800_000_000_000,
      statfs: async () => ({ totalBytes: 100, freeBytes: 90 }),
    })
    expect(existsSync(worker)).toBe(false)
    expect(git(repo, 'branch', '--list', 'fix/worker').trim()).toBe('')
    expect(git(repo, 'branch', '--list', 'feat/base').trim()).toBe('feat/base')
    expect(
      report.actions.map((item) => `${item.kind}: ${item.reason}`)
    ).toEqual([
      'worktree: removed: clean and merged into its launch base (no commits)',
      'branch: deleted: worker branch with no commits beyond its base',
    ])
    expect(await owned.load()).toEqual([])
  })

  it('keeps an empty worker branch that is the only ref holding its launch base', async () => {
    const root = await temp('cleanup-empty-')
    const repo = join(root, 'repo')
    await mkdir(repo)
    git(repo, 'init', '-q', '-b', 'main')
    await writeFile(join(repo, 'README.md'), 'hello\n')
    git(repo, 'add', '.')
    git(repo, 'commit', '-q', '-m', 'init')
    // The worker launched from a feature base that main does not contain.
    git(repo, 'checkout', '-q', '-b', 'feat/base')
    await writeFile(join(repo, 'base.txt'), 'base\n')
    git(repo, 'add', '.')
    git(repo, 'commit', '-q', '-m', 'feature base')
    const start = git(repo, 'rev-parse', 'HEAD').trim()
    git(repo, 'checkout', '-q', 'main')
    const worker = join(root, 'worker')
    git(repo, 'worktree', 'add', '-q', '-b', 'fix/worker', worker, start)
    const home = await temp('cleanup-empty-home-')
    const runs = join(home, 'runs')
    await mkdir(runs)
    // The base branch is gone, so deleting the worker branch would lose its commit.
    git(repo, 'branch', '-q', '-D', 'feat/base')
    const owned = new OwnedWorktrees(join(home, 'owned.json'))
    await owned.set([{ path: worker, repo, branch: 'fix/worker', start }])
    const report = await runCleanup({
      homeDir: home,
      runsDir: runs,
      trigger: 'run',
      runId: 'run_2',
      repositories: [repo],
      entries: [],
      owned,
      ports: new PortRegistry(join(home, 'ports.json'), {
        listeners: async () => [],
      }),
      tracker: new IdleTracker(),
      sessions: async () => undefined,
      read: async () => new Map(),
      cwds: async () => [],
      now: () => 1_800_000_000_000,
      statfs: async () => ({ totalBytes: 100, freeBytes: 90 }),
    })
    expect(git(repo, 'rev-parse', 'fix/worker').trim()).toBe(start)
  })
})

describe('CleanupService', () => {
  it('reaps on its minute tick and puts the reaped group in the next report', async () => {
    const home = await temp('cleanup-service-')
    const now = 100 * MIN
    let clock = now - 11 * MIN
    const processes = table(raw(101, { pgid: 100, sid: 100, startTime: '600' }))
    const reports: CleanupReport[] = []
    const stop = vi.fn(async () => ({ stopped: 1, killed: 0 }))
    const service = new CleanupService({
      homeDir: home,
      runsDir: join(home, 'runs'),
      dir: home,
      entries: () => [entry()],
      repositories: () => [],
      sessions: async () => undefined,
      read: async () => processes,
      report: async (report) => {
        reports.push(report)
      },
      log: () => undefined,
      now: () => clock,
      stop,
    })
    await service.tick()
    expect(stop).not.toHaveBeenCalled()
    clock = now
    await service.tick()
    expect(stop).toHaveBeenCalledTimes(1)
    const report = await service.pass('hourly')
    expect(report.actions[0]).toMatchObject({
      kind: 'process',
      target: '101:600 (group 100)',
    })
    expect(reports).toHaveLength(1)
  })
})

describe('machine commands', () => {
  it('runs each delivered command once with its requester', async () => {
    const calls: string[] = []
    const handle = machineCommandHandler(
      {
        cleanup: async (runId, id) => calls.push(`cleanup ${runId} ${id}`),
        stop: async (pid, startTime, by, id) =>
          calls.push(`stop ${pid}:${startTime} by ${by} ${id}`),
      },
      () => undefined
    )
    const commands: MachineCommand[] = [
      {
        id: 'c1',
        kind: 'cleanup',
        runId: 'run_1',
        pid: null,
        startTime: null,
        requestedBy: 'exe_o',
        requestedAt: 1,
      },
      {
        id: 'c2',
        kind: 'stop',
        runId: null,
        pid: 9,
        startTime: '99',
        requestedBy: 'user_1',
        requestedAt: 1,
      },
    ]
    await handle(commands)
    await handle(commands)
    expect(calls).toEqual(['cleanup run_1 c1', 'stop 9:99 by user_1 c2'])
  })
})

describe('sweepLeftovers', () => {
  const run = (processes: ProcessTable, stop = vi.fn(async () => ({ stopped: 0, killed: 0 }))) => {
    const sleep = vi.fn(async () => {})
    return {
      stop,
      sleep,
      result: sweepLeftovers({
        pid: 100,
        graceMs: 5000,
        readTable: async () => processes,
        excludePid: 1,
        stop,
        sleep,
      }),
    }
  }

  it('stops descendants and group members still alive after the grace period', async () => {
    const child = raw(101, { ppid: 100, pgid: 100, sid: 100, name: 'vite' })
    const grandchild = raw(102, { ppid: 101, pgid: 102, sid: 102, name: 'esbuild' })
    const s = run(table(child, grandchild))
    expect(await s.result).toEqual([
      { pid: 101, name: 'vite', args: ['node', 'server.js'] },
      { pid: 102, name: 'esbuild', args: ['node', 'server.js'] },
    ])
    expect(s.sleep).toHaveBeenCalledExactlyOnceWith(5000)
    expect(s.stop).toHaveBeenCalledWith(
      [
        { pid: 101, startTime: '1010' },
        { pid: 102, startTime: '1020' },
      ],
      { group: 100 }
    )
  })

  it('does nothing when the worker left nothing behind', async () => {
    const s = run(table(raw(500, { name: 'unrelated' })))
    expect(await s.result).toEqual([])
    expect(s.sleep).not.toHaveBeenCalled()
    expect(s.stop).not.toHaveBeenCalled()
  })

  it('leaves processes that exited during the grace period alone', async () => {
    const processes = table(raw(101, { ppid: 100, pgid: 100, sid: 100 }))
    const stop = vi.fn(async () => ({ stopped: 0, killed: 0 }))
    const result = await sweepLeftovers({
      pid: 100,
      graceMs: 1,
      readTable: async () => processes,
      excludePid: 1,
      stop,
      sleep: async () => void processes.clear(),
    })
    expect(result).toEqual([])
    expect(stop).not.toHaveBeenCalled()
  })
})
