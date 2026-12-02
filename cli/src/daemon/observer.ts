import { execFile } from 'node:child_process'
import { readdir, readFile, readlink } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'

import type { ObservedProcess } from '@876/projects'
import { OBSERVED_HARNESSES, PROTECTED_PROCESS_RULES } from '@876/projects'
import { hasT3Ancestor, isT3ServeProcess } from '@876/projects/agent-lineage'

type ProtectedRule = (typeof PROTECTED_PROCESS_RULES)[number]

export type { ObservedProcess }
export { hasT3Ancestor, isT3ServeProcess }

const exec = promisify(execFile)
const PAGE_BYTES = 4096
const CLOCK_TICKS = 100
const MAX_PARENTS = 8
const ENV_KEYS = [
  'CLAUDE_CONFIG_DIR',
  'CODEX_HOME',
  'HOME',
  'PROJECTS_EXECUTION_ID',
  'PROJECTS_LIVE_CAPTURE',
  'T3_THREAD_ID',
  'T3CODE_THREAD_ID',
] as const
type EnvKey = (typeof ENV_KEYS)[number]

/** One process as the platform reports it, before harness matching. */
export type RawProcess = {
  pid: number
  ppid: number
  /** Process group and session, where the platform reports them. */
  pgid?: number
  sid?: number
  /** The kernel's start identity: stat start tick on Linux, epoch ms elsewhere. */
  startTime: string
  name: string
  args: string[]
  /** Cumulative CPU seconds, when the platform reports them. */
  cpuSeconds: number | null
  /** Percent over the process lifetime, when only that is available. */
  cpuPercent: number | null
  rssBytes: number | null
  /** Seconds since the process started. */
  elapsedSeconds: number | null
  cwd: string | null
  /** Only the keys the observer is allowed to read. */
  env: Partial<Record<EnvKey, string>>
}

export type ProcessTable = Map<number, RawProcess>

const INTERPRETERS = new Set(['node', 'bun', 'deno', 'python', 'python3'])
const HARNESS_NAMES: ReadonlySet<string> = new Set(OBSERVED_HARNESSES)
const HARNESS_ALIASES: Record<string, string> = {
  claude2: 'claude',
  agy2: 'agy',
  agy3: 'agy',
  'agy.real': 'agy',
  antigravity: 'agy',
  'agy-acp': 'agy',
  'agy2-acp': 'agy',
  'agy3-acp': 'agy',
  'agy_acp_server.par': 'agy',
  agy_acp_server: 'agy',
  'agy_acp_server.': 'agy',
}

function resolveHarnessToken(token: string): string | null {
  // Some npm installs name the native binary `<harness>.exe` on every platform.
  const name = token.replace(/\.exe$/, '')
  if (HARNESS_NAMES.has(name)) return name
  return HARNESS_ALIASES[name] ?? null
}

/** The harness an executable is, by its own name or the script an interpreter runs. */
export function harnessOf(
  name: string,
  args: readonly string[]
): string | null {
  const own = basename(args[0] ?? name)
  const direct = resolveHarnessToken(name) ?? resolveHarnessToken(own)
  if (direct) return direct
  if (!INTERPRETERS.has(name) && !INTERPRETERS.has(own)) return null
  const script = basename(
    args.find((arg, index) => index > 0 && !arg.startsWith('-')) ?? ''
  )
  return (
    resolveHarnessToken(script) ??
    resolveHarnessToken(script.replace(/\.(?:m?js|cjs|py)$/, ''))
  )
}

const PROTECTED_NAMES: ReadonlyArray<readonly [RegExp, ProtectedRule]> = [
  [/^t3(?:-resource-monitor)?$/, 'T3 server'],
  [/^cloudflared$/, 'cloudflared'],
  [/^(?:code-server|code|code-tunnel)$/, 'VS Code or code-server'],
  [/^sshd$/, 'sshd'],
  [/^systemd(?:-.*)?$/, 'systemd'],
]
const TERMINAL_HOSTS = new Set(['tmux: server', 'tmux', 'screen', 'SCREEN'])

/**
 * Why a process must never be stopped automatically (the safe-to-stop
 * protected list), or null. The terminal check is conservative: any ancestor
 * that hosts a human terminal protects its descendants.
 */
export function protectedReason(
  process: Pick<RawProcess, 'name' | 'args'>,
  parents: readonly { name: string; args?: readonly string[] }[]
): ProtectedRule | null {
  const own = basename(process.args[0] ?? process.name)
  for (const [pattern, reason] of PROTECTED_NAMES)
    if (pattern.test(process.name) || pattern.test(own)) return reason
  const line = process.args.join(' ')
  if (
    process.args.some((arg) =>
      /^t3(?:-resource-monitor)?(?:\.m?js)?$/.test(basename(arg))
    )
  )
    return 'T3 server'
  if (/vscode-server|\.vscode|code-server/.test(line))
    return 'VS Code agent host'
  if (/(?:^|[\s/])eight76 daemon\b|\/daemon\.js\b/.test(line))
    return '876 daemon'
  if (own === 'codex' && process.args.includes('app-server'))
    return 'Codex app-server'
  if (own === 'opencode' && process.args.includes('serve'))
    return 'opencode serve'
  for (const parent of parents) {
    if (TERMINAL_HOSTS.has(parent.name)) return 'attached terminal session'
    if (/^(?:code|code-server)$/.test(parent.name)) return 'VS Code terminal'
  }
  return null
}

const configDirs: Record<string, (home: string) => string> = {
  claude: (home) => join(home, '.claude'),
  codex: (home) => join(home, '.codex'),
  agy: (home) => join(home, '.gemini'),
  gemini: (home) => join(home, '.gemini'),
  opencode: (home) => join(home, '.local', 'share', 'opencode'),
  cline: (home) => join(home, '.cline'),
}

/**
 * The account instance a harness runs under: its config directory, shown
 * relative to the user's home. Only `CLAUDE_CONFIG_DIR`, `CODEX_HOME` and
 * `HOME` are ever consulted.
 */
export function accountInstance(
  harness: string,
  env: Partial<Record<EnvKey, string | undefined>>,
  homeDir: string
): string | null {
  const explicit =
    harness === 'claude'
      ? env.CLAUDE_CONFIG_DIR
      : harness === 'codex'
        ? env.CODEX_HOME
        : undefined
  const home = env.HOME ?? homeDir
  const dir = explicit ?? configDirs[harness]?.(home) ?? home
  return dir === homeDir
    ? '~'
    : dir.startsWith(`${homeDir}/`)
      ? `~${dir.slice(homeDir.length)}`
      : dir
}

const safeEnv = (text: string): RawProcess['env'] => {
  const found: RawProcess['env'] = {}
  for (const entry of text.split('\0')) {
    const split = entry.indexOf('=')
    const key = entry.slice(0, split) as EnvKey
    if (split > 0 && (ENV_KEYS as readonly string[]).includes(key))
      found[key] = entry.slice(split + 1)
  }
  return found
}

const NEEDS_DETAIL = new Set([
  ...INTERPRETERS,
  ...HARNESS_NAMES,
  ...Object.keys(HARNESS_ALIASES),
])

/** Reads the process table from `/proc`; env, cmdline and cwd only for harness candidates. */
export async function readProcfs(root = '/proc'): Promise<ProcessTable> {
  const table: ProcessTable = new Map()
  const uptime = Number(
    (await readFile(join(root, 'uptime'), 'utf8').catch(() => '')).split(' ')[0]
  )
  for (const entry of await readdir(root).catch(() => [] as string[])) {
    if (!/^\d+$/.test(entry)) continue
    const pid = Number(entry)
    try {
      const stat = await readFile(join(root, entry, 'stat'), 'utf8')
      const end = stat.lastIndexOf(')')
      const name = stat.slice(stat.indexOf('(') + 1, end)
      const fields = stat
        .slice(end + 2)
        .trim()
        .split(/\s+/)
      // Fields are numbered from 3 in proc(5); `fields[0]` is the state.
      if (fields[0] === 'Z') continue
      const ticks = Number(fields[11]) + Number(fields[12])
      const start = Number(fields[19])
      const raw: RawProcess = {
        pid,
        ppid: Number(fields[1]),
        pgid: Number(fields[2]),
        sid: Number(fields[3]),
        startTime: String(fields[19]),
        name,
        args: [],
        cpuSeconds: Number.isFinite(ticks) ? ticks / CLOCK_TICKS : null,
        cpuPercent: null,
        rssBytes: Number.isFinite(Number(fields[21]))
          ? Number(fields[21]) * PAGE_BYTES
          : null,
        elapsedSeconds:
          Number.isFinite(uptime) && Number.isFinite(start)
            ? Math.max(0, uptime - start / CLOCK_TICKS)
            : null,
        cwd: null,
        env: {},
      }
      if (NEEDS_DETAIL.has(name) || /^(?:tmux|code|t3|sshd)/.test(name)) {
        raw.args = (await readFile(join(root, entry, 'cmdline'), 'utf8'))
          .split('\0')
          .filter(Boolean)
        if (harnessOf(name, raw.args)) {
          raw.cwd = await readlink(join(root, entry, 'cwd')).catch(() => null)
          raw.env = safeEnv(
            await readFile(join(root, entry, 'environ'), 'utf8').catch(() => '')
          )
        }
      }
      table.set(pid, raw)
    } catch {
      /* The process exited while it was being read. */
    }
  }
  return table
}

/** macOS: harness and pid only (no environment attribution). */
export async function readPs(
  run: () => Promise<string> = async () =>
    (
      await exec(
        'ps',
        ['-axww', '-o', 'pid=,ppid=,pcpu=,rss=,lstart=,command='],
        { timeout: 3000, maxBuffer: 8_000_000 }
      )
    ).stdout
): Promise<ProcessTable> {
  const table: ProcessTable = new Map()
  const line =
    /^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s+(.*)$/
  for (const text of (await run()).split('\n')) {
    const match = line.exec(text)
    if (!match) continue
    const args = match[6]!.split(/\s+/)
    const started = Date.parse(match[5]!)
    table.set(Number(match[1]), {
      pid: Number(match[1]),
      ppid: Number(match[2]),
      startTime: String(started),
      name: basename(args[0] ?? ''),
      args,
      cpuSeconds: null,
      cpuPercent: Number(match[3]),
      rssBytes: Number(match[4]) * 1024,
      elapsedSeconds: null,
      cwd: null,
      env: {},
    })
  }
  return table
}

export type LinkSource = {
  /** Executions that hooks or the daemon registered, by pid and start time. */
  executionOf(pid: number, startTime: string): string | null
  /** T3 thread id known for a bound process, if any. */
  threadOf?(pid: number, startTime: string): string | null
}

export type ObserveOptions = {
  homeDir: string
  platform?: NodeJS.Platform
  /** Cumulative CPU seconds and the time they were read, from the previous scan. */
  previous?: ReadonlyMap<string, { cpuSeconds: number; at: number }>
  now?: number
  links?: LinkSource
}

const key = (process: Pick<RawProcess, 'pid' | 'startTime'>) =>
  `${process.pid}:${process.startTime}`

/** Harness processes in the table, labelled, in pid order. */
export function observe(
  table: ProcessTable,
  options: ObserveOptions
): {
  processes: ObservedProcess[]
  cpu: Map<string, { cpuSeconds: number; at: number }>
} {
  const now = options.now ?? Date.now()
  const cpu = new Map<string, { cpuSeconds: number; at: number }>()
  const chain = (start: RawProcess) => {
    const parents: RawProcess[] = []
    for (
      let next = table.get(start.ppid);
      next && parents.length < MAX_PARENTS && next.pid !== start.pid;
      next = table.get(next.ppid)
    )
      parents.push(next)
    return parents
  }
  const processes: ObservedProcess[] = []
  for (const raw of [...table.values()].sort((a, b) => a.pid - b.pid)) {
    const harness = harnessOf(raw.name, raw.args)
    if (!harness) continue
    const parents = chain(raw)
    // A helper a harness starts for itself is part of that harness, not another agent.
    if (parents[0] && harnessOf(parents[0].name, parents[0].args) === harness)
      continue
    const before = options.previous?.get(key(raw))
    let cpuPercent = raw.cpuPercent
    if (raw.cpuSeconds !== null) {
      cpu.set(key(raw), { cpuSeconds: raw.cpuSeconds, at: now })
      cpuPercent = before
        ? ((raw.cpuSeconds - before.cpuSeconds) /
            Math.max(0.001, (now - before.at) / 1000)) *
          100
        : raw.elapsedSeconds
          ? (raw.cpuSeconds / Math.max(1, raw.elapsedSeconds)) * 100
          : null
    }
    const linux = (options.platform ?? process.platform) === 'linux'
    const reason = protectedReason(raw, parents)
    const rawThreadRef =
      raw.env.T3_THREAD_ID ||
      raw.env.T3CODE_THREAD_ID ||
      options.links?.threadOf?.(raw.pid, raw.startTime) ||
      null
    const threadRef = rawThreadRef ? rawThreadRef.slice(0, 200) : null
    const t3Thread = Boolean(threadRef) || parents.some(isT3ServeProcess)
    processes.push({
      pid: raw.pid,
      startTime: raw.startTime,
      harness,
      parents: parents.map((parent) => ({
        pid: parent.pid,
        name: parent.name.slice(0, 100),
      })),
      cwd: raw.cwd,
      cpuPercent:
        cpuPercent === null
          ? null
          : Math.round(Math.max(0, cpuPercent) * 10) / 10,
      rssBytes: raw.rssBytes,
      account: linux
        ? accountInstance(harness, raw.env, options.homeDir)
        : null,
      executionId:
        raw.env.PROJECTS_EXECUTION_ID?.trim() ||
        options.links?.executionOf(raw.pid, raw.startTime)?.trim() ||
        null,
      protected: reason !== null,
      protectedReason: reason,
      ...(t3Thread ? { t3Thread: true } : {}),
      ...(threadRef ? { threadRef } : {}),
    })
  }
  return { processes, cpu }
}

/**
 * What changed meaningfully: identity, linkage, protection and coarse CPU and
 * memory buckets. Jitter does not make a new heartbeat payload.
 */
export function observedSignature(processes: readonly ObservedProcess[]) {
  return JSON.stringify(
    processes.map((process) => [
      process.pid,
      process.startTime,
      process.cwd,
      process.account,
      process.executionId,
      process.protected,
      Boolean(process.t3Thread),
      process.threadRef ?? null,
      process.cpuPercent === null ? null : Math.round(process.cpuPercent / 25),
      process.rssBytes === null
        ? null
        : Math.round(process.rssBytes / 256 / 1024 ** 2),
    ])
  )
}

/** Scans on every heartbeat and says whether the set changed since the last send. */
export class ProcessObserver {
  private previous = new Map<string, { cpuSeconds: number; at: number }>()
  private sent: string | null = null

  constructor(
    private readonly options: {
      homeDir: string
      links?: LinkSource
      read?: () => Promise<ProcessTable>
      platform?: NodeJS.Platform
      now?: () => number
      onScan?: (scan: {
        table: ProcessTable
        processes: readonly ObservedProcess[]
      }) => void | Promise<void>
      onStop?: () => void | Promise<void>
    }
  ) {}

  async scan(): Promise<{ processes: ObservedProcess[]; changed: boolean }> {
    const platform = this.options.platform ?? process.platform
    const table = await (
      this.options.read ?? (platform === 'linux' ? readProcfs : readPs)
    )()
    const { processes, cpu } = observe(table, {
      homeDir: this.options.homeDir,
      platform,
      previous: this.previous,
      now: this.options.now?.() ?? Date.now(),
      ...(this.options.links ? { links: this.options.links } : {}),
    })
    this.previous = cpu
    await this.options.onScan?.({ table, processes })
    return {
      processes,
      changed: observedSignature(processes) !== this.sent,
    }
  }

  /** Stops any scan-attached observers cleanly. */
  async stop(): Promise<void> {
    await this.options.onStop?.()
  }

  /** Called once the API accepted the set. */
  sentSet(processes: readonly ObservedProcess[]) {
    this.sent = observedSignature(processes)
  }
}

/** The live process tree below `pid`, for the report-ready check. */
export function descendants(table: ProcessTable, pid: number): RawProcess[] {
  const found: RawProcess[] = []
  const pending = [pid]
  while (pending.length) {
    const parent = pending.pop()!
    for (const process of table.values())
      if (process.ppid === parent && process.pid !== parent) {
        found.push(process)
        pending.push(process.pid)
      }
  }
  return found
}

const startTicks = (value: string | null | undefined) =>
  value && /^\d+$/.test(value) ? Number(value) : null

/**
 * Live processes belonging to the launch rooted at `pid`: the leader (when its
 * start time still matches), every member of its process group or session
 * started at or after it, any previously tracked descendant still alive with
 * the same start time, any process carrying `executionId`, and all live
 * descendants of those roots.
 */
export function liveProcessGroup(
  table: ProcessTable,
  pid: number,
  startTime: string | null,
  options: {
    tracked?: ReadonlyMap<number, string>
    executionId?: string | null
    excludePid?: number
    /** Upper bound on process age when `startTime` is null (leader exited before stat). */
    maxAgeSeconds?: number | null
  } = {}
): RawProcess[] {
  const leader = table.get(pid)
  const leaderReused =
    leader !== undefined && startTime !== null && leader.startTime !== startTime
  const launched = startTicks(startTime)
  const maxAge =
    launched === null &&
    typeof options.maxAgeSeconds === 'number' &&
    Number.isFinite(options.maxAgeSeconds)
      ? Math.max(0, options.maxAgeSeconds)
      : null
  const afterLaunch = (proc: RawProcess) => {
    if (launched !== null) {
      return (startTicks(proc.startTime) ?? launched) >= launched
    }
    if (maxAge !== null && proc.elapsedSeconds !== null) {
      return proc.elapsedSeconds <= maxAge
    }
    return true
  }
  const roots = new Map<number, RawProcess>()
  if (leader && !leaderReused) roots.set(leader.pid, leader)
  for (const proc of table.values()) {
    if (proc.pid === pid || proc.pid === options.excludePid) continue
    const inGroup = !leaderReused && (proc.pgid === pid || proc.sid === pid)
    const sameExecution =
      Boolean(options.executionId) &&
      proc.env.PROJECTS_EXECUTION_ID === options.executionId
    if ((inGroup || sameExecution) && afterLaunch(proc))
      roots.set(proc.pid, proc)
  }
  if (options.tracked) {
    for (const [childPid, childStart] of options.tracked) {
      if (childPid === options.excludePid) continue
      const proc = table.get(childPid)
      if (proc && proc.startTime === childStart) roots.set(proc.pid, proc)
    }
  }
  const found = new Map(roots)
  if (!leaderReused) {
    for (const desc of descendants(table, pid))
      if (desc.pid !== options.excludePid) found.set(desc.pid, desc)
  }
  for (const root of roots.values()) {
    for (const desc of descendants(table, root.pid))
      if (desc.pid !== options.excludePid) found.set(desc.pid, desc)
  }
  return [...found.values()]
}

/**
 * Populates `PROJECTS_EXECUTION_ID` on Linux processes started at or after
 * `sinceStartTime` whose env was not loaded by `readProcfs`, so detached
 * (`setsid`) descendants of a managed launch stay linked to their Execution.
 */
export async function readExecutionMatches(
  table: ProcessTable,
  executionId: string,
  sinceStartTime: string | null,
  root = '/proc',
  /** `pid:startTime` of processes already read without a match; environ never changes after exec. */
  checked: Set<string> = new Set(),
  /** Upper bound on process age when `sinceStartTime` is null. */
  maxAgeSeconds?: number | null
): Promise<void> {
  if (process.platform !== 'linux' || !executionId) return
  const launched = startTicks(sinceStartTime)
  const maxAge =
    launched === null &&
    typeof maxAgeSeconds === 'number' &&
    Number.isFinite(maxAgeSeconds)
      ? Math.max(0, maxAgeSeconds)
      : null
  const needle = `PROJECTS_EXECUTION_ID=${executionId}`
  await Promise.all(
    [...table.values()].map(async (proc) => {
      if (proc.pid === process.pid || proc.env.PROJECTS_EXECUTION_ID) return
      const key = `${proc.pid}:${proc.startTime}`
      if (checked.has(key)) return
      if (
        launched !== null &&
        (startTicks(proc.startTime) ?? launched) < launched
      )
        return
      if (
        maxAge !== null &&
        proc.elapsedSeconds !== null &&
        proc.elapsedSeconds > maxAge
      )
        return
      const text = await readFile(
        join(root, String(proc.pid), 'environ'),
        'utf8'
      ).catch(() => '')
      if (text.split('\0').includes(needle))
        proc.env.PROJECTS_EXECUTION_ID = executionId
      else checked.add(key)
    })
  )
}
