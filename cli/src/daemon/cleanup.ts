import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import {
  mkdir,
  readdir,
  readFile,
  readlink,
  rename,
  stat,
  statfs,
  writeFile,
} from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'

import type {
  CleanupItem,
  CleanupReport,
  ObservedProcess,
  StopCandidate,
} from '@876/projects'

import { nonInteractiveGitEnv } from './git-env.js'
import {
  descendants,
  liveProcessGroup,
  observe,
  type ProcessTable,
  type RawProcess,
} from './observer.js'
import { groupOf, type ManagedGroup, PortRegistry } from './ports.js'
import { KILL_GRACE_MS, pruneRunLogs } from './processes.js'
import type { Entry, StoppedLeftoverProcess } from './state.js'
import {
  decideStop,
  IDLE_CPU_PERCENT,
  type StopOwner,
  type StopSubject,
  type StopVerdict,
} from './stop-rules.js'

export const CLEANUP_SCAN_MS = 60 * 60_000
export const PROCESS_TICK_MS = 60_000
export const DISK_PROPOSE_PERCENT = 80
export const DISK_ALERT_PERCENT = 85
export const NODE_MODULES_UNUSED_MS = 14 * 24 * 3_600_000
const SESSION_CACHE_MS = 5 * 60_000
const MAX_ITEMS = 500

// --- idle tracking ---------------------------------------------------------

const identity = (process: { pid: number; startTime: string }) =>
  `${process.pid}:${process.startTime}`

/** Remembers, per pid and start time, since when each process has stayed under 1% CPU. */
export class IdleTracker {
  private seen = new Map<
    string,
    { cpuSeconds: number; at: number; idleSince: number; busy: boolean }
  >()

  update(table: ProcessTable, now: number) {
    const next = new Map<
      string,
      { cpuSeconds: number; at: number; idleSince: number; busy: boolean }
    >()
    for (const process of table.values()) {
      if (process.cpuSeconds === null) continue
      const key = identity(process)
      const before = this.seen.get(key)
      if (!before) {
        // No history yet: idleness is counted from the first sample.
        next.set(key, {
          cpuSeconds: process.cpuSeconds,
          at: now,
          idleSince: now,
          busy: false,
        })
        continue
      }
      const percent =
        ((process.cpuSeconds - before.cpuSeconds) /
          Math.max(0.001, (now - before.at) / 1000)) *
        100
      const busy = percent >= IDLE_CPU_PERCENT
      next.set(key, {
        cpuSeconds: process.cpuSeconds,
        at: now,
        idleSince: busy ? now : before.idleSince,
        busy,
      })
    }
    this.seen = next
  }

  /** How long the process has been idle; null when it has not been sampled. */
  idleFor(
    process: { pid: number; startTime: string },
    now: number
  ): number | null {
    const seen = this.seen.get(identity(process))
    return seen ? now - seen.idleSince : null
  }

  busy(process: { pid: number; startTime: string }): boolean {
    return this.seen.get(identity(process))?.busy ?? true
  }
}

// --- stopping --------------------------------------------------------------

export type StopTarget = { pid: number; startTime: string }

/** The kernel start time of a pid, or null when it is gone. */
export async function liveStartTime(
  pid: number,
  root = '/proc'
): Promise<string | null> {
  try {
    const text = await readFile(join(root, String(pid), 'stat'), 'utf8')
    const fields = text
      .slice(text.lastIndexOf(')') + 2)
      .trim()
      .split(/\s+/)
    return fields[0] === 'Z' ? null : (fields[19] ?? null)
  } catch {
    return null
  }
}

const signal = (pid: number, name: NodeJS.Signals) => {
  try {
    process.kill(pid, name)
    return true
  } catch {
    return false
  }
}

/**
 * Stops processes identified by pid and start time: SIGTERM (to the process
 * group when one is given, so its children go too), up to the grace period,
 * then SIGKILL to each target that still has the same start time.
 */
export async function stopVerified(
  targets: readonly StopTarget[],
  options: {
    group?: number | null
    graceMs?: number
    startTimeOf?: (pid: number) => Promise<string | null>
    pollMs?: number
  } = {}
): Promise<{ stopped: number; killed: number }> {
  const startTimeOf =
    options.startTimeOf ?? ((pid: number) => liveStartTime(pid))
  const alive = async () => {
    const live: StopTarget[] = []
    for (const target of targets)
      if ((await startTimeOf(target.pid)) === target.startTime)
        live.push(target)
    return live
  }
  const before = await alive()
  if (!before.length) return { stopped: 0, killed: 0 }
  if (options.group) signal(-options.group, 'SIGTERM')
  for (const target of before) signal(target.pid, 'SIGTERM')
  const deadline = Date.now() + (options.graceMs ?? KILL_GRACE_MS)
  let survivors = await alive()
  while (survivors.length && Date.now() < deadline) {
    await new Promise((done) => setTimeout(done, options.pollMs ?? 100))
    survivors = await alive()
  }
  for (const target of survivors) signal(target.pid, 'SIGKILL')
  return { stopped: before.length, killed: survivors.length }
}

/**
 * Processes a finished Rex worker left behind: members of its process group or
 * session and descendants of its pid. Waits `graceMs` once if any exist, looks
 * again, then stops what is still alive. Returns what it stopped.
 */
export async function sweepLeftovers(options: {
  pid: number
  graceMs: number
  readTable: () => Promise<ProcessTable>
  /** Upper bound on process age, so reused pids from before the launch are ignored. */
  maxAgeSeconds?: number | null
  excludePid?: number
  stop?: typeof stopVerified
  sleep?: (ms: number) => Promise<void>
}): Promise<StoppedLeftoverProcess[]> {
  const find = async () =>
    liveProcessGroup(await options.readTable(), options.pid, null, {
      excludePid: options.excludePid ?? process.pid,
      maxAgeSeconds: options.maxAgeSeconds ?? null,
    }).filter((proc) => proc.pid !== options.pid)
  if (!(await find()).length) return []
  await (options.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms))))(
    options.graceMs
  )
  const members = await find()
  if (!members.length) return []
  await (options.stop ?? stopVerified)(
    members.map((proc) => ({ pid: proc.pid, startTime: proc.startTime })),
    { group: options.pid }
  )
  return members.map((proc) => ({
    pid: proc.pid,
    name: proc.name,
    ...(proc.args.length > 0 ? { args: proc.args } : {}),
  }))
}

/**
 * Aborts the busy sessions of an `opencode serve` server in one directory,
 * because stopping only the `opencode run` client leaves the session writing.
 */
export async function abortOpencodeSessions(
  url: string,
  directory: string | null,
  fetcher: typeof fetch = fetch
): Promise<string[]> {
  const base = url.replace(/\/$/, '')
  const get = async <T>(path: string): Promise<T | null> => {
    const response = await fetcher(`${base}${path}`, {
      signal: AbortSignal.timeout(3000),
    }).catch(() => null)
    return response?.ok
      ? ((await response.json().catch(() => null)) as T | null)
      : null
  }
  const status =
    (await get<Record<string, { type?: string }>>('/session/status')) ?? {}
  const sessions =
    (await get<{ id: string; directory?: string }[]>('/session')) ?? []
  const aborted: string[] = []
  for (const session of sessions) {
    if (status[session.id]?.type !== 'busy') continue
    if (
      directory &&
      session.directory &&
      resolve(session.directory) !== resolve(directory)
    )
      continue
    const response = await fetcher(
      `${base}/session/${encodeURIComponent(session.id)}/abort`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(3000),
      }
    ).catch(() => null)
    if (response?.ok) aborted.push(session.id)
  }
  return aborted
}

/** The server URL an `opencode run --attach <url>` client talks to. */
export function opencodeAttachUrl(args: readonly string[]): string | null {
  if (
    basename(args[0] ?? '') !== 'opencode' &&
    !args.some((arg) => /\/opencode(?:\.m?js)?$/.test(arg))
  )
    return null
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!
    if (arg === '--attach') return args[index + 1] ?? null
    if (arg.startsWith('--attach=')) return arg.slice('--attach='.length)
  }
  return null
}

// --- process decisions -----------------------------------------------------

const parentsOf = (table: ProcessTable, process: RawProcess) => {
  const parents: RawProcess[] = []
  for (
    let next = table.get(process.ppid);
    next && parents.length < 8 && next.pid !== process.pid;
    next = table.get(next.ppid)
  )
    parents.push(next)
  return parents
}

const startTicks = (value: string | null) =>
  value && /^\d+$/.test(value) ? Number(value) : null

/** Members of an ended managed launch that are still alive: same process group or session. */
export function orphansOf(entry: Entry, table: ProcessTable): RawProcess[] {
  if (!entry.managed || entry.pid === null || entry.exit === null) return []
  const leader = table.get(entry.pid)
  // A live process under the leader's pid is either the leader (not an orphan) or a reused pid.
  if (leader) return []
  const launched = startTicks(entry.startTime)
  return [...table.values()].filter(
    (process) =>
      (process.pgid === entry.pid || process.sid === entry.pid) &&
      (launched === null ||
        (startTicks(process.startTime) ?? launched) >= launched)
  )
}

export type ProcessContext = {
  table: ProcessTable
  tracker: IdleTracker
  now: number
}

function subjectOf(
  context: ProcessContext,
  process: RawProcess,
  owner: StopOwner,
  cwdExists: boolean | null
): StopSubject {
  return {
    pid: process.pid,
    startTime: process.startTime,
    name: process.name,
    args: process.args,
    parents: parentsOf(context.table, process),
    owner,
    cwdExists,
    idleForMs: context.tracker.idleFor(process, context.now),
    busyChildren: descendants(context.table, process.pid).filter((child) =>
      context.tracker.busy(child)
    ).length,
  }
}

/** Decides each orphan of an ended managed launch; the group is reaped only when every member may go. */
export function decideOrphans(
  entry: Entry,
  context: ProcessContext
): { members: RawProcess[]; verdicts: StopVerdict[]; reap: boolean } {
  const members = orphansOf(entry, context.table)
  const owner: StopOwner = {
    kind: 'managed',
    executionId: entry.executionId,
    endedAt: entry.exit?.at ?? null,
  }
  const verdicts = members.map((member) =>
    decideStop(subjectOf(context, member, owner, null), context.now)
  )
  return {
    members,
    verdicts,
    reap:
      members.length > 0 &&
      verdicts.every((verdict) => verdict.decision === 'reap'),
  }
}

/** When a linked session ended (epoch ms), null while open, undefined when unknown. */
export type SessionEnd = (
  executionId: string
) => Promise<{ endedAt: number | null; runId: string | null } | undefined>

/** Caches session reads so a minute tick does not ask the API for every process. */
export function cachedSessions(
  read: (
    executionId: string
  ) => Promise<{ endedAt: string | null; runId: string } | null>,
  now: () => number = Date.now
): SessionEnd {
  const cache = new Map<
    string,
    {
      at: number
      value: { endedAt: number | null; runId: string | null } | undefined
    }
  >()
  return async (executionId) => {
    const hit = cache.get(executionId)
    if (hit && now() - hit.at < SESSION_CACHE_MS) return hit.value
    const session = await read(executionId).catch(() => null)
    const value = session
      ? {
          endedAt: session.endedAt ? Date.parse(session.endedAt) : null,
          runId: session.runId,
        }
      : undefined
    cache.set(executionId, { at: now(), value })
    return value
  }
}

/** Observed harness processes the rule makes stop candidates, with the rule's reason. */
export async function stopCandidates(
  context: ProcessContext & {
    observed: readonly ObservedProcess[]
    managed: readonly ManagedGroup[]
    sessions: SessionEnd
    cwdExists?: (path: string) => boolean
  }
): Promise<StopCandidate[]> {
  const candidates: StopCandidate[] = []
  for (const observed of context.observed) {
    const raw = context.table.get(observed.pid)
    if (!raw || raw.startTime !== observed.startTime || observed.protected)
      continue
    // Managed launches are the daemon's own; they are reaped, not proposed.
    if (groupOf(raw, context.managed, context.table)) continue
    const session = observed.executionId
      ? await context.sessions(observed.executionId)
      : undefined
    const owner: StopOwner =
      observed.executionId && session
        ? {
            kind: 'observed',
            executionId: observed.executionId,
            endedAt: session.endedAt,
          }
        : { kind: 'unknown' }
    const verdict = decideStop(
      subjectOf(
        context,
        raw,
        owner,
        observed.cwd ? (context.cwdExists ?? existsSync)(observed.cwd) : null
      ),
      context.now
    )
    if (verdict.decision === 'candidate')
      candidates.push({
        pid: observed.pid,
        startTime: observed.startTime,
        harness: observed.harness,
        cwd: observed.cwd,
        executionId: observed.executionId,
        reason: verdict.reason,
      })
  }
  return candidates
}

// --- worktrees and branches ------------------------------------------------

export type Git = (
  cwd: string,
  args: string[]
) => Promise<{ code: number; stdout: string }>

export const runGit: Git = (cwd, args) =>
  new Promise((done) => {
    execFile(
      'git',
      args,
      {
        cwd,
        timeout: 15_000,
        maxBuffer: 4 * 1024 * 1024,
        env: nonInteractiveGitEnv(),
      },
      (error, stdout) =>
        done({
          code: error ? (typeof error.code === 'number' ? error.code : 1) : 0,
          stdout: String(stdout ?? '').trim(),
        })
    )
  })

export type WorktreeRecord = {
  path: string
  head: string | null
  branch: string | null
  main: boolean
  locked: boolean
  prunable: boolean
}

export function parseWorktreeList(text: string): WorktreeRecord[] {
  return text
    .split(/\n\s*\n/)
    .map((block) => block.split('\n'))
    .filter((lines) => lines[0]?.startsWith('worktree '))
    .map((lines, index) => ({
      path: lines[0]!.slice('worktree '.length),
      head: lines.find((line) => line.startsWith('HEAD '))?.slice(5) ?? null,
      branch:
        lines
          .find((line) => line.startsWith('branch '))
          ?.slice('branch '.length)
          .replace(/^refs\/heads\//, '') ?? null,
      main: index === 0,
      locked: lines.some(
        (line) => line === 'locked' || line.startsWith('locked ')
      ),
      prunable: lines.some(
        (line) => line === 'prunable' || line.startsWith('prunable ')
      ),
    }))
}

export type WorktreeClass = 'attached' | 'removable' | 'dirty' | 'unknown'
export type WorktreeOrigin = 'daemon' | 'claude-code' | 't3' | 'other'

export type WorktreeFacts = WorktreeRecord & {
  repo: string
  origin: WorktreeOrigin
  /** Never removed: the monorepo's pinned `.projects-source/<pin>` checkout. */
  pinned: boolean
  attached: boolean
  dirty: boolean | null
  /** The base it is merged into, if any. */
  mergedInto: string | null
  /** The upstream that already contains every commit, if any. */
  pushedTo: string | null
}

/** attached (a live process works there), removable (clean, merged or pushed), dirty (never removed) or unknown. */
export function classifyWorktree(facts: WorktreeFacts): {
  class: WorktreeClass
  reason: string
} {
  if (facts.pinned)
    return { class: 'unknown', reason: 'pinned source checkout; never removed' }
  if (facts.attached)
    return { class: 'attached', reason: 'a live process works in it' }
  if (facts.prunable)
    return {
      class: 'unknown',
      reason:
        'its directory is missing; `git worktree prune` would drop the record',
    }
  if (facts.dirty === null)
    return { class: 'unknown', reason: 'git status could not be read' }
  if (facts.dirty)
    return {
      class: 'dirty',
      reason: 'uncommitted or untracked changes; never removed',
    }
  if (facts.locked) return { class: 'unknown', reason: 'locked' }
  if (facts.mergedInto)
    return {
      class: 'removable',
      reason: `clean and merged into ${facts.mergedInto}`,
    }
  if (facts.pushedTo)
    return {
      class: 'removable',
      reason: `clean and fully pushed to ${facts.pushedTo}`,
    }
  return {
    class: 'unknown',
    reason: 'clean, but has commits that are neither merged nor pushed',
  }
}

const inside = (path: string, dir: string) =>
  path === dir || path.startsWith(`${dir}/`)

/** The bases a branch may be merged into: the remote default branch and local main/master. */
export async function integrationBases(
  git: Git,
  repo: string,
  extra: readonly string[] = []
) {
  const bases: string[] = []
  const remote = await git(repo, [
    'symbolic-ref',
    '--quiet',
    '--short',
    'refs/remotes/origin/HEAD',
  ])
  if (remote.code === 0 && remote.stdout) bases.push(remote.stdout)
  for (const name of [...extra, 'main', 'master'])
    if (
      !bases.includes(name) &&
      (
        await git(repo, [
          'rev-parse',
          '--verify',
          '--quiet',
          `${name}^{commit}`,
        ])
      ).code === 0
    )
      bases.push(name)
  return bases
}

export async function worktreeFacts(
  git: Git,
  repo: string,
  record: WorktreeRecord,
  options: {
    bases: readonly string[]
    liveCwds: readonly string[]
    owned: ReadonlySet<string>
    t3Root: string
    /** The commit a daemon worktree started at, when recorded. */
    start?: string
  }
): Promise<WorktreeFacts> {
  const pinned = record.path.includes('/.projects-source/')
  const origin: WorktreeOrigin = options.owned.has(record.path)
    ? 'daemon'
    : /\/\.claude\/worktrees\/agent-[^/]+$/.test(record.path)
      ? 'claude-code'
      : inside(record.path, options.t3Root)
        ? 't3'
        : 'other'
  const facts: WorktreeFacts = {
    ...record,
    repo,
    origin,
    pinned,
    attached: options.liveCwds.some((cwd) => inside(cwd, record.path)),
    dirty: null,
    mergedInto: null,
    pushedTo: null,
  }
  if (record.prunable || pinned || facts.attached) return facts
  const status = await git(record.path, [
    'status',
    '--porcelain',
    '--untracked-files=normal',
  ])
  facts.dirty = status.code === 0 ? status.stdout.length > 0 : null
  if (facts.dirty !== false || !record.head) return facts
  if (facts.origin === 'daemon' && options.start && record.head === options.start) {
    facts.mergedInto = 'its launch base (no commits)'
    return facts
  }
  for (const base of options.bases)
    if (
      (await git(repo, ['merge-base', '--is-ancestor', record.head, base]))
        .code === 0
    ) {
      facts.mergedInto = base
      break
    }
  if (!facts.mergedInto && record.branch) {
    const upstream = await git(record.path, [
      'rev-parse',
      '--abbrev-ref',
      '--symbolic-full-name',
      '@{u}',
    ])
    if (upstream.code === 0 && upstream.stdout) {
      const ahead = await git(record.path, [
        'rev-list',
        '--count',
        `${upstream.stdout}..HEAD`,
      ])
      if (ahead.code === 0 && ahead.stdout === '0')
        facts.pushedTo = upstream.stdout
    }
  }
  return facts
}

/** Whether another ref also holds the branch tip, so deleting it loses nothing. */
async function heldElsewhere(git: Git, repo: string, branch: string) {
  const refs = await git(repo, [
    'for-each-ref',
    `--contains=refs/heads/${branch}`,
    '--format=%(refname)',
  ])
  return (
    refs.code === 0 &&
    refs.stdout
      .split('\n')
      .some((ref) => ref && ref !== `refs/heads/${branch}`)
  )
}

/** The main checkout of the repository a worktree belongs to. */
export async function mainCheckout(
  git: Git,
  path: string
): Promise<string | null> {
  const common = await git(path, [
    'rev-parse',
    '--path-format=absolute',
    '--git-common-dir',
  ])
  if (common.code !== 0 || !common.stdout) return null
  return basename(common.stdout) === '.git'
    ? dirname(common.stdout)
    : common.stdout
}

/** A worktree a managed launch created; `start` is the commit it began at. */
export type OwnedWorktree = {
  path: string
  repo: string
  branch: string | null
  start?: string
}

/** Worktrees a managed launch ran in, with their branch; the daemon may remove these. */
export class OwnedWorktrees {
  private entries: OwnedWorktree[] = []
  private loaded = false
  constructor(private readonly file: string) {}

  async load() {
    if (this.loaded) return this.entries
    try {
      const parsed = JSON.parse(await readFile(this.file, 'utf8'))
      this.entries = Array.isArray(parsed) ? parsed : []
    } catch {
      this.entries = []
    }
    this.loaded = true
    return this.entries
  }

  paths() {
    return new Set(this.entries.map((entry) => entry.path))
  }

  list() {
    return this.entries
  }

  async set(entries: OwnedWorktree[]) {
    this.entries = entries
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 })
    await writeFile(`${this.file}.tmp`, JSON.stringify(entries), {
      mode: 0o600,
    })
    await rename(`${this.file}.tmp`, this.file)
  }
}

/** Every process's working directory, for the attached check. */
export async function liveCwds(
  table: ProcessTable,
  root = '/proc'
): Promise<string[]> {
  const found: string[] = []
  for (const pid of table.keys()) {
    const cwd = await readlink(join(root, String(pid), 'cwd')).catch(() => null)
    if (cwd && cwd !== '/') found.push(cwd)
  }
  return found
}

/** Linked worktrees in T3's worktree directory, as `<root>/<project>/<name>`. */
async function t3Worktrees(root: string): Promise<string[]> {
  const found: string[] = []
  for (const project of await readdir(root, { withFileTypes: true }).catch(
    () => []
  ))
    if (project.isDirectory())
      for (const tree of await readdir(join(root, project.name), {
        withFileTypes: true,
      }).catch(() => []))
        if (
          tree.isDirectory() &&
          existsSync(join(root, project.name, tree.name, '.git'))
        )
          found.push(join(root, project.name, tree.name))
  return found
}

// --- disk ------------------------------------------------------------------

export function diskVerdict(totalBytes: number, freeBytes: number) {
  const usedPercent =
    totalBytes > 0
      ? Math.round(((totalBytes - freeBytes) / totalBytes) * 1000) / 10
      : 0
  return {
    usedPercent,
    propose: usedPercent >= DISK_PROPOSE_PERCENT,
    alert: usedPercent >= DISK_ALERT_PERCENT,
  }
}

async function nodeModulesUnused(
  checkout: string,
  now: number
): Promise<number | null> {
  const dir = join(checkout, 'node_modules')
  const marker = await stat(join(dir, '.modules.yaml')).catch(() =>
    stat(dir).catch(() => null)
  )
  if (!marker) return null
  const used = Math.max(marker.mtimeMs, marker.atimeMs)
  return now - used >= NODE_MODULES_UNUSED_MS ? now - used : null
}

// --- the pass --------------------------------------------------------------

export type CleanupOptions = {
  homeDir: string
  runsDir: string
  trigger: CleanupReport['trigger']
  runId?: string | null
  commandId?: string | null
  /** Main checkouts of registered repositories (from the machine inventory). */
  repositories: readonly string[]
  entries: readonly Entry[]
  owned: OwnedWorktrees
  ports: PortRegistry
  tracker: IdleTracker
  sessions: SessionEnd
  read: () => Promise<ProcessTable>
  git?: Git
  /** Extra integration branches a phase branch may be merged into. */
  bases?: readonly string[]
  now?: () => number
  statfs?: (path: string) => Promise<{ totalBytes: number; freeBytes: number }>
  stop?: typeof stopVerified
  abortOpencode?: typeof abortOpencodeSessions
  cwds?: (table: ProcessTable) => Promise<string[]>
  /** Records a reaped process on its Execution's binding. */
  recordOnBinding?: (executionId: string, action: CleanupItem) => Promise<void>
}

const seconds = (ms: number) => Math.floor(ms / 1000)

export function managedGroups(entries: readonly Entry[]): ManagedGroup[] {
  return entries
    .filter((entry) => entry.managed && entry.pid !== null)
    .map((entry) => ({
      leaderPid: entry.pid!,
      leaderStartTime: entry.startTime,
      executionId: entry.executionId,
    }))
}

/** Stops one process (or a reaped group) after an `opencode serve` session abort where needed. */
async function stopWithAbort(
  processes: readonly RawProcess[],
  options: {
    group: number | null
    stop: typeof stopVerified
    abort: typeof abortOpencodeSessions
    cwd?: string | null
  }
) {
  const aborted: string[] = []
  for (const process of processes) {
    const url = opencodeAttachUrl(process.args)
    if (url)
      aborted.push(
        ...(await options.abort(url, options.cwd ?? null).catch(() => []))
      )
  }
  const result = await options.stop(processes, { group: options.group })
  return { ...result, aborted }
}

/** Reaps ended managed launches' orphans whose every member passes the rule. */
export async function reapOrphans(
  options: Pick<
    CleanupOptions,
    'entries' | 'tracker' | 'recordOnBinding' | 'stop' | 'abortOpencode'
  > & {
    table: ProcessTable
    now: number
  }
): Promise<{ actions: CleanupItem[]; kept: CleanupItem[] }> {
  const actions: CleanupItem[] = []
  const kept: CleanupItem[] = []
  for (const entry of options.entries) {
    const decision = decideOrphans(entry, {
      table: options.table,
      tracker: options.tracker,
      now: options.now,
    })
    if (!decision.members.length) continue
    const target = `${decision.members.map(identity).join(', ')} (group ${entry.pid})`
    if (!decision.reap) {
      const blocking = decision.verdicts.find(
        (verdict) => verdict.decision !== 'reap'
      )!
      kept.push({ kind: 'process', target, reason: blocking.reason })
      continue
    }
    const result = await stopWithAbort(decision.members, {
      group: entry.pid,
      stop: options.stop ?? stopVerified,
      abort: options.abortOpencode ?? abortOpencodeSessions,
      cwd: entry.cwd,
    })
    if (!result.stopped) continue
    const action: CleanupItem = {
      kind: 'process',
      target,
      reason: `${decision.verdicts[0]!.reason}; SIGTERM to the group${result.killed ? `, SIGKILL to ${result.killed} after ${KILL_GRACE_MS / 1000} s` : ''}${result.aborted.length ? `; opencode sessions aborted first: ${result.aborted.join(', ')}` : ''}`,
    }
    actions.push(action)
    if (entry.executionId)
      await options
        .recordOnBinding?.(entry.executionId, action)
        .catch(() => undefined)
  }
  return { actions, kept }
}

/** Stops registered dev servers whose Execution ended and frees their ports. */
async function stopDevServers(
  options: CleanupOptions,
  table: ProcessTable,
  now: number
): Promise<{ actions: CleanupItem[]; kept: CleanupItem[] }> {
  const actions: CleanupItem[] = []
  const kept: CleanupItem[] = []
  for (const port of [...options.ports.list()]) {
    const process = table.get(port.pid)
    if (!process || process.startTime !== port.startTime) {
      await options.ports.remove(port)
      actions.push({
        kind: 'port',
        target: String(port.port),
        reason: 'its registered process exited; port released',
      })
      continue
    }
    const managed = options.entries.find(
      (entry) => entry.executionId && entry.executionId === port.executionId
    )
    const session = port.executionId
      ? await options.sessions(port.executionId)
      : undefined
    if (options.runId && session?.runId && session.runId !== options.runId)
      continue
    const endedAt = session?.endedAt ?? (managed?.exit ? managed.exit.at : null)
    const owner: StopOwner = {
      kind: 'managed',
      executionId: port.executionId,
      endedAt,
    }
    const verdict = decideStop(
      subjectOf({ table, tracker: options.tracker, now }, process, owner, null),
      now
    )
    const target = `port ${port.port}, ${identity(port)} (${process.name}, ${port.source})`
    if (verdict.decision !== 'reap') {
      kept.push({ kind: 'dev-server', target, reason: verdict.reason })
      continue
    }
    const result = await stopWithAbort([process], {
      // Its own group holds its children; any other group is not the server's to signal.
      group: port.pgid === port.pid ? port.pid : null,
      stop: options.stop ?? stopVerified,
      abort: options.abortOpencode ?? abortOpencodeSessions,
      cwd: null,
    })
    await options.ports.remove(port)
    actions.push({
      kind: 'dev-server',
      target,
      reason: `${verdict.reason}; stopped${result.killed ? ' (SIGKILL after grace)' : ''}`,
    })
    actions.push({ kind: 'port', target: String(port.port), reason: 'freed' })
  }
  return { actions, kept }
}

/**
 * One cleanup pass. Removes only what the daemon owns: ended managed
 * launches' orphans, run logs beyond 20, worktrees a managed launch ran in
 * that are clean and merged or pushed, their merged branches, and registered
 * dev servers. Everything else is proposed or kept with its reason.
 */
export async function runCleanup(
  options: CleanupOptions
): Promise<CleanupReport> {
  const now = options.now ?? Date.now
  const startedAt = now()
  const git = options.git ?? runGit
  const actions: CleanupItem[] = []
  const proposals: CleanupItem[] = []
  const kept: CleanupItem[] = []

  // Processes and dev servers.
  const table = await options.read()
  options.tracker.update(table, now())
  const reaped = await reapOrphans({ ...options, table, now: now() })
  actions.push(...reaped.actions)
  kept.push(...reaped.kept)
  const unregistered = await options.ports.refresh(
    table,
    managedGroups(options.entries)
  )
  const servers = await stopDevServers(options, table, now())
  actions.push(...servers.actions)
  kept.push(...servers.kept)
  for (const listener of unregistered)
    kept.push({
      kind: 'port',
      target: `${listener.port}${listener.pid ? ` (${listener.name ?? 'pid'} ${listener.pid})` : ''}`,
      reason:
        'listening, not registered by eight76 run or heavy; reported only',
    })

  // Run logs.
  for (const name of await pruneRunLogs(options.runsDir))
    actions.push({
      kind: 'log',
      target: name,
      reason: 'older than the newest 20 run logs',
    })

  // Worktrees and branches.
  const owned = await options.owned.load()
  const ownedPaths = new Set(owned.map((entry) => entry.path))
  for (const entry of options.entries)
    if (entry.managed) ownedPaths.add(entry.cwd)
  const t3Root = join(options.homeDir, '.t3', 'worktrees')
  const repos = new Set<string>()
  for (const path of [
    ...options.repositories,
    ...owned.map((entry) => entry.repo),
    ...(await t3Worktrees(t3Root)),
  ]) {
    const main = existsSync(path) ? await mainCheckout(git, path) : null
    if (main) repos.add(main)
  }
  const cwds = await (options.cwds ?? liveCwds)(table)
  const running = options.entries
    .filter((entry) => entry.exit === null && entry.phase !== 'finalized')
    .map((entry) => entry.cwd)
  const nextOwned: OwnedWorktree[] = []
  const ownedBranches: OwnedWorktree[] = owned.filter((entry) => entry.branch)
  const startOfPath = new Map(
    owned.flatMap((entry) => (entry.start ? [[entry.path, entry.start] as const] : []))
  )
  for (const repo of repos) {
    const list = await git(repo, ['worktree', 'list', '--porcelain'])
    if (list.code !== 0) {
      kept.push({
        kind: 'worktree',
        target: repo,
        reason: 'git worktree list failed',
      })
      continue
    }
    const bases = await integrationBases(git, repo, options.bases)
    const records = parseWorktreeList(list.stdout)
    for (const record of records) {
      if (record.main) continue
      const ownedHere = [...ownedPaths].some((path) =>
        inside(path, record.path)
      )
      const start = startOfPath.get(record.path)
      const facts = await worktreeFacts(git, repo, record, {
        bases,
        liveCwds: [...cwds, ...running],
        owned: ownedHere ? new Set([record.path]) : new Set(),
        t3Root,
        ...(start ? { start } : {}),
      })
      const keepOwned = () => {
        if (facts.origin === 'daemon')
          nextOwned.push({
            path: record.path,
            repo,
            branch: record.branch,
            ...(start ? { start } : {}),
          })
      }
      const verdict = classifyWorktree(facts)
      const target = `${record.path}${record.branch ? ` [${record.branch}]` : ''}`
      const label = `${verdict.class}: ${verdict.reason}`
      if (verdict.class !== 'removable') {
        keepOwned()
        if (verdict.class === 'unknown' && record.prunable)
          proposals.push({ kind: 'worktree', target, reason: label })
        else kept.push({ kind: 'worktree', target, reason: label })
        continue
      }
      if (facts.origin !== 'daemon') {
        proposals.push({
          kind: 'worktree',
          target,
          reason: `${label}; created by ${facts.origin === 'claude-code' ? 'Claude Code' : facts.origin === 't3' ? 'T3' : 'someone else'}`,
        })
        continue
      }
      // Without --force git itself refuses a worktree with changes.
      const removed = await git(repo, ['worktree', 'remove', record.path])
      if (removed.code !== 0) {
        keepOwned()
        kept.push({
          kind: 'worktree',
          target,
          reason: 'git refused to remove it',
        })
        continue
      }
      actions.push({
        kind: 'worktree',
        target,
        reason: `removed: ${verdict.reason}`,
      })
      if (record.branch)
        ownedBranches.push({
          path: record.path,
          repo,
          branch: record.branch,
          ...(start ? { start } : {}),
        })
    }

    // Local branches: the daemon's merged phase branches go; other merged branches are proposed.
    const checkedOut = new Set(
      parseWorktreeList(
        (await git(repo, ['worktree', 'list', '--porcelain'])).stdout
      ).flatMap((record) => record.branch ?? [])
    )
    const mine = new Set(
      ownedBranches
        .filter((entry) => entry.repo === repo)
        .map((entry) => entry.branch!)
    )
    const startOfBranch = new Map(
      ownedBranches.flatMap((entry) =>
        entry.repo === repo && entry.start
          ? [[entry.branch!, entry.start] as const]
          : []
      )
    )
    const local = await git(repo, [
      'for-each-ref',
      '--format=%(refname:short)',
      'refs/heads',
    ])
    for (const branch of local.code === 0
      ? local.stdout.split('\n').filter(Boolean)
      : []) {
      if (checkedOut.has(branch) || bases.includes(branch)) continue
      const base = await (async () => {
        for (const candidate of bases)
          if (
            (
              await git(repo, [
                'merge-base',
                '--is-ancestor',
                branch,
                candidate,
              ])
            ).code === 0
          )
            return candidate
        return null
      })()
      // A daemon branch with no commits beyond the commit its worktree started
      // at holds no work (a worker that ended before changing anything).
      const start = startOfBranch.get(branch)
      const empty =
        !base &&
        start !== undefined &&
        (await git(repo, ['merge-base', '--is-ancestor', branch, start]))
          .code === 0 &&
        (await heldElsewhere(git, repo, branch))
      if (empty) {
        const deleted = await git(repo, ['branch', '-D', branch])
        const target = `${repo} ${branch}`
        if (deleted.code === 0)
          actions.push({
            kind: 'branch',
            target,
            reason: 'deleted: worker branch with no commits beyond its base',
          })
        else
          proposals.push({
            kind: 'branch',
            target,
            reason: 'no commits beyond its base, but git refused to delete it',
          })
        continue
      }
      if (!base) continue
      const target = `${repo} ${branch}`
      if (!mine.has(branch)) {
        proposals.push({
          kind: 'branch',
          target,
          reason: `merged into ${base}`,
        })
        continue
      }
      const deleted = await git(repo, ['branch', '-d', branch])
      if (deleted.code === 0)
        actions.push({
          kind: 'branch',
          target,
          reason: `deleted: phase branch merged into ${base}`,
        })
      else
        proposals.push({
          kind: 'branch',
          target,
          reason: `merged into ${base}, but git refused to delete it`,
        })
    }
  }
  await options.owned.set(nextOwned)

  // Disk.
  const volume = await (
    options.statfs ??
    (async (path: string) => {
      const info = await statfs(path)
      return {
        totalBytes: info.blocks * info.bsize,
        freeBytes: info.bavail * info.bsize,
      }
    })
  )(options.homeDir).catch(() => null)
  let disk: CleanupReport['disk'] = null
  if (volume) {
    const verdict = diskVerdict(volume.totalBytes, volume.freeBytes)
    disk = {
      path: options.homeDir,
      ...volume,
      usedPercent: verdict.usedPercent,
      alert: verdict.alert,
    }
    if (verdict.alert)
      proposals.push({
        kind: 'disk',
        target: options.homeDir,
        reason: `home volume ${verdict.usedPercent}% used; alert at ${DISK_ALERT_PERCENT}%`,
      })
    if (verdict.propose) {
      proposals.push({
        kind: 'pnpm-store',
        target: 'pnpm store prune',
        reason: `home volume ${verdict.usedPercent}% used (at least ${DISK_PROPOSE_PERCENT}%)`,
      })
      const checkouts = new Set<string>([...repos])
      for (const repo of repos)
        for (const record of parseWorktreeList(
          (await git(repo, ['worktree', 'list', '--porcelain'])).stdout
        ))
          checkouts.add(record.path)
      for (const checkout of checkouts) {
        if ([...cwds, ...running].some((cwd) => inside(cwd, checkout))) continue
        const unused = await nodeModulesUnused(checkout, now())
        if (unused !== null)
          proposals.push({
            kind: 'node_modules',
            target: join(checkout, 'node_modules'),
            reason: `unused for ${Math.floor(unused / 86_400_000)} days`,
          })
      }
    }
  }

  return {
    trigger: options.trigger,
    runId: options.runId ?? null,
    commandId: options.commandId ?? null,
    startedAt: seconds(startedAt),
    finishedAt: seconds(now()),
    actions: actions.slice(0, MAX_ITEMS),
    proposals: proposals.slice(0, MAX_ITEMS),
    kept: kept.slice(0, MAX_ITEMS),
    disk,
  }
}

/** Rechecks the rule for one process and stops it when it is a candidate or the daemon's own orphan. */
export async function stopOne(options: {
  pid: number
  startTime: string
  requestedBy: string | null
  commandId?: string | null
  table: ProcessTable
  tracker: IdleTracker
  entries: readonly Entry[]
  sessions: SessionEnd
  homeDir: string
  now?: () => number
  stop?: typeof stopVerified
  abortOpencode?: typeof abortOpencodeSessions
  cwdExists?: (path: string) => boolean
}): Promise<CleanupReport> {
  const now = options.now ?? Date.now
  const startedAt = now()
  const target = `${options.pid}:${options.startTime}`
  const report = (item: CleanupItem, done: boolean): CleanupReport => ({
    trigger: 'stop',
    runId: null,
    commandId: options.commandId ?? null,
    startedAt: seconds(startedAt),
    finishedAt: seconds(now()),
    actions: done ? [item] : [],
    proposals: [],
    kept: done ? [] : [item],
    disk: null,
  })
  const raw = options.table.get(options.pid)
  if (!raw || raw.startTime !== options.startTime)
    return report(
      {
        kind: 'process',
        target,
        reason: 'not running (pid and start time do not match a live process)',
      },
      false
    )
  const entry = options.entries.find(
    (candidate) =>
      candidate.managed &&
      orphansOf(candidate, options.table).some(
        (member) => member.pid === raw.pid
      )
  )
  const live = options.entries.find(
    (candidate) =>
      candidate.managed &&
      candidate.pid === raw.pid &&
      candidate.startTime === raw.startTime &&
      candidate.exit === null
  )
  const context = { table: options.table, tracker: options.tracker, now: now() }
  let owner: StopOwner
  let cwd: string | null = raw.cwd
  if (live)
    owner = { kind: 'managed', executionId: live.executionId, endedAt: null }
  else if (entry) {
    owner = {
      kind: 'managed',
      executionId: entry.executionId,
      endedAt: entry.exit?.at ?? null,
    }
    cwd = entry.cwd
  } else {
    const executionId = raw.env.PROJECTS_EXECUTION_ID ?? null
    const session = executionId
      ? await options.sessions(executionId)
      : undefined
    owner =
      executionId && session
        ? { kind: 'observed', executionId, endedAt: session.endedAt }
        : { kind: 'unknown' }
  }
  const verdict = decideStop(
    subjectOf(
      context,
      raw,
      owner,
      cwd ? (options.cwdExists ?? existsSync)(cwd) : null
    ),
    context.now
  )
  const by = options.requestedBy ? `; requested by ${options.requestedBy}` : ''
  if (verdict.decision !== 'candidate' && verdict.decision !== 'reap')
    return report(
      {
        kind: 'process',
        target,
        reason: `not stopped (${verdict.decision}): ${verdict.reason}${by}`,
      },
      false
    )
  const result = await stopWithAbort([raw], {
    group: null,
    stop: options.stop ?? stopVerified,
    abort: options.abortOpencode ?? abortOpencodeSessions,
    cwd,
  })
  return report(
    {
      kind: 'process',
      target,
      reason: result.stopped
        ? `stopped: ${verdict.reason}${result.killed ? '; SIGKILL after grace' : ''}${result.aborted.length ? `; opencode sessions aborted first: ${result.aborted.join(', ')}` : ''}${by}`
        : `already gone${by}`,
    },
    result.stopped > 0
  )
}

/**
 * The daemon's cleanup loop: every minute it samples CPU, reaps its own
 * orphans, registers dev-server ports and recomputes stop candidates; every
 * hour it runs a pass. Passes and ticks never overlap.
 */
export class CleanupService {
  readonly tracker = new IdleTracker()
  readonly owned: OwnedWorktrees
  readonly ports: PortRegistry
  private candidateList: StopCandidate[] = []
  private pending: CleanupItem[] = []
  private chain: Promise<unknown> = Promise.resolve()
  private timers: ReturnType<typeof setInterval>[] = []

  constructor(
    private readonly options: {
      homeDir: string
      runsDir: string
      dir: string
      entries: () => readonly Entry[]
      repositories: () => readonly string[]
      sessions: SessionEnd
      read: () => Promise<ProcessTable>
      report: (report: CleanupReport) => Promise<void>
      recordOnBinding?: (
        executionId: string,
        action: CleanupItem
      ) => Promise<void>
      log: (message: string) => void
      now?: () => number
      stop?: typeof stopVerified
      git?: Git
    }
  ) {
    this.owned = new OwnedWorktrees(join(options.dir, 'owned-worktrees.json'))
    this.ports = new PortRegistry(join(options.dir, 'ports.json'))
  }

  /** Observed processes that are stop candidates, from the last tick. */
  get candidates(): readonly StopCandidate[] {
    return this.candidateList
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.chain.then(work, work)
    this.chain = next.catch(() => undefined)
    return next
  }

  start() {
    const every = (ms: number, work: () => Promise<unknown>) => {
      const timer = setInterval(() => {
        void work().catch((error) =>
          this.options.log(`cleanup: ${String(error)}`)
        )
      }, ms)
      timer.unref?.()
      this.timers.push(timer)
    }
    every(PROCESS_TICK_MS, () => this.tick())
    every(CLEANUP_SCAN_MS, () => this.pass('hourly'))
  }

  stop() {
    for (const timer of this.timers) clearInterval(timer)
    this.timers = []
  }

  tick(): Promise<void> {
    return this.serial(async () => {
      const now = (this.options.now ?? Date.now)()
      const table = await this.options.read()
      this.tracker.update(table, now)
      const entries = this.options.entries()
      const reaped = await reapOrphans({
        entries,
        tracker: this.tracker,
        table,
        now,
        stop: this.options.stop,
        recordOnBinding: this.options.recordOnBinding,
      })
      for (const action of reaped.actions)
        this.options.log(`reaped ${action.target}: ${action.reason}`)
      this.pending.push(...reaped.actions)
      await this.ports.refresh(table, managedGroups(entries))
      this.candidateList = await stopCandidates({
        table,
        tracker: this.tracker,
        now,
        observed: observe(table, { homeDir: this.options.homeDir }).processes,
        managed: managedGroups(entries),
        sessions: this.options.sessions,
      })
    })
  }

  pass(
    trigger: CleanupReport['trigger'],
    runId: string | null = null,
    commandId: string | null = null
  ): Promise<CleanupReport> {
    return this.serial(async () => {
      const report = await runCleanup({
        homeDir: this.options.homeDir,
        runsDir: this.options.runsDir,
        trigger,
        runId,
        commandId,
        repositories: this.options.repositories(),
        entries: this.options.entries(),
        owned: this.owned,
        ports: this.ports,
        tracker: this.tracker,
        sessions: this.options.sessions,
        read: this.options.read,
        now: this.options.now,
        stop: this.options.stop,
        git: this.options.git,
        recordOnBinding: this.options.recordOnBinding,
      })
      report.actions = [...this.pending, ...report.actions].slice(0, MAX_ITEMS)
      this.pending = []
      await this.options
        .report(report)
        .catch((error) =>
          this.options.log(`cleanup report not sent: ${String(error)}`)
        )
      return report
    })
  }

  stopProcess(
    pid: number,
    startTime: string,
    requestedBy: string | null,
    commandId: string | null = null
  ): Promise<CleanupReport> {
    return this.serial(async () => {
      const table = await this.options.read()
      const report = await stopOne({
        pid,
        startTime,
        requestedBy,
        commandId,
        table,
        tracker: this.tracker,
        entries: this.options.entries(),
        sessions: this.options.sessions,
        homeDir: this.options.homeDir,
        now: this.options.now,
        stop: this.options.stop,
      })
      await this.options
        .report(report)
        .catch((error) =>
          this.options.log(`stop report not sent: ${String(error)}`)
        )
      return report
    })
  }
}
