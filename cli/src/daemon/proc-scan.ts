import { cpus, freemem, hostname, totalmem } from 'node:os'
import { readdir, readFile, readlink } from 'node:fs/promises'
import { basename, join } from 'node:path'

import {
  daemonPaths,
  type HeavyCheckResult,
  type HeavyClass,
  type HeavyHolder,
} from '@876/projects/agent-daemon'

import { Costs, DEFAULT_COST_MB } from './costs.js'
import { accountInstance, harnessOf } from './observer.js'
import { machineConfig } from './machine.js'
import { matchCommandArgv, tryLoadSignatures } from '../guard/signatures.js'

export const HEAVY_SAMPLE_MS = 2000
export const BUSY_HEAVY_MIN_RSS_MB = 1024
export const BUSY_HEAVY_MIN_CPU_CORES = 0.5
export const BUSY_HEAVY_MAX_RAM_FRACTION = 0.25
export const HEAVY_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9:._/-]{0,119}$/

const PAGE_BYTES = 4096
const CLOCK_TICKS = 100
const MAX_PARENTS = 8
const ENV_KEYS = [
  'CLAUDE_CONFIG_DIR',
  'CODEX_HOME',
  'HOME',
  'PROJECTS_EXECUTION_ID',
] as const
type EnvKey = (typeof ENV_KEYS)[number]

const INFRA_NAMES = new Set([
  'systemd',
  'init',
  'tini',
  'dumb-init',
  'sshd',
  'login',
  'su',
  'sudo',
  'tmux',
  'tmux: server',
  'screen',
  'SCREEN',
  'code',
  'code-server',
  'code-tunnel',
  't3',
  't3-resource-monitor',
  'cloudflared',
  'containerd',
  'dockerd',
])

const SHELL_NAMES = new Set([
  'sh',
  'bash',
  'zsh',
  'fish',
  'dash',
  'ash',
  'ksh',
  'tcsh',
  'csh',
])

export type ParsedProcessStat = {
  name: string
  state: string
  parent: number
  cpuTicks: number
  startTime: string
  rssPages: number
}

/** Linux stat fields after comm: state, ppid, …, utime, stime, …, starttime, …, rss. */
export function parseProcessStat(text: string): ParsedProcessStat {
  const open = text.indexOf('(')
  const close = text.lastIndexOf(')')
  const name = open >= 0 && close > open ? text.slice(open + 1, close) : ''
  const fields = text.slice(close + 2).trim().split(/\s+/)
  const utime = Number(fields[11] ?? 0)
  const stime = Number(fields[12] ?? 0)
  return {
    name,
    state: fields[0] ?? '',
    parent: Number(fields[1]),
    cpuTicks:
      (Number.isFinite(utime) ? utime : 0) +
      (Number.isFinite(stime) ? stime : 0),
    startTime: fields[19] ?? '',
    rssPages: Number(fields[21] ?? 0),
  }
}

/** Read the tree RSS from procfs, including grandchildren, without spawning ps. */
export async function processTreeRssMb(
  pid: number,
  startTime: string,
  proc = '/proc'
): Promise<number> {
  const rows = new Map<number, ParsedProcessStat & { rssMb: number }>()
  for (const name of await readdir(proc).catch(() => [] as string[])) {
    if (!/^\d+$/.test(name)) continue
    try {
      const stat = parseProcessStat(await readFile(join(proc, name, 'stat'), 'utf8'))
      if (stat.state === 'Z') continue
      const status = await readFile(join(proc, name, 'status'), 'utf8').catch(
        () => ''
      )
      const kbMatch = /^VmRSS:\s+(\d+) kB/m.exec(status)?.[1]
      const rssMb = kbMatch
        ? Number(kbMatch) / 1024
        : (Math.max(0, stat.rssPages) * PAGE_BYTES) / 1024 / 1024
      rows.set(Number(name), { ...stat, rssMb })
    } catch {
      /* Processes may exit during a scan. */
    }
  }
  if (rows.get(pid)?.startTime !== startTime) return 0
  const descendants = new Set([pid])
  let changed = true
  while (changed) {
    changed = false
    for (const [id, row] of rows)
      if (!descendants.has(id) && descendants.has(row.parent)) {
        descendants.add(id)
        changed = true
      }
  }
  return [...descendants].reduce(
    (sum, id) => sum + Math.max(0, rows.get(id)?.rssMb ?? 0),
    0
  )
}

/** True while pid exists with the exact startTime and is not a zombie. */
export async function isHolderAlive(
  pid: number,
  startTime: string,
  proc = '/proc'
): Promise<boolean> {
  if (!Number.isSafeInteger(pid) || pid <= 0 || !startTime) return false
  try {
    const stat = parseProcessStat(
      await readFile(join(proc, String(pid), 'stat'), 'utf8')
    )
    return stat.state !== 'Z' && stat.startTime === startTime
  } catch {
    return false
  }
}

/** Sanitize a heavy key to the daemon's allowed key pattern. */
export function sanitizeHeavyKey(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9:._/-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[:._/-]+/, '')
    .slice(0, 120)
    .replace(/-+$/, '')
  if (!cleaned || !HEAVY_KEY_PATTERN.test(cleaned)) return 'observed:unknown'
  return cleaned
}

/** Build an observed key `observed:<argv0>:<first-non-flag-arg>`, sanitized. */
export function observedKeyFromArgv(
  argv: readonly string[],
  fallbackName = 'unknown'
): string {
  const argv0 = basename(argv[0] || fallbackName) || fallbackName
  const firstArg = argv
    .slice(1)
    .find((arg) => arg.trim().length > 0 && !arg.startsWith('-'))
  const raw = firstArg ? `observed:${argv0}:${firstArg}` : `observed:${argv0}`
  return sanitizeHeavyKey(raw)
}

/**
 * A process tree counts as busy-heavy when RSS >= 1 GB and CPU > 0.5 cores
 * over the last sample, or when RSS exceeds 25% of total RAM.
 */
export function isBusyHeavyTree(
  rssMb: number,
  cpuCores: number,
  totalMb: number
): boolean {
  if (totalMb > 0 && rssMb > totalMb * BUSY_HEAVY_MAX_RAM_FRACTION) return true
  return rssMb >= BUSY_HEAVY_MIN_RSS_MB && cpuCores > BUSY_HEAVY_MIN_CPU_CORES
}

export type ProcProcess = {
  pid: number
  ppid: number
  startTime: string
  name: string
  args: string[]
  cpuTicks: number
  rssMb: number
  elapsedSeconds: number | null
}

export type ObservedBusyTree = {
  pid: number
  startTime: string
  key: string
  command: string
  argv: string[]
  rssMb: number
  cpuCores: number
  startedAt: number
  who: string
}

export type ProcScanResult = {
  sampledAt: number
  memAvailableMb: number
  totalMemoryMb: number
  cores: number
  memoryPressure: number
  /** SwapTotal and SwapFree in MB; absent where the platform does not report them. */
  swapTotalMb?: number
  swapFreeMb?: number
  busyTrees: ObservedBusyTree[]
  treeRssMb: (pid: number, startTime: string) => number
}

export type ProcLinkSource = {
  executionOf(pid: number, startTime: string): string | null
}

export type ProcScannerOptions = {
  proc?: string
  homeDir?: string
  now?: () => number
  totalMb?: () => number
  cores?: () => number
  selfPid?: number
  links?: ProcLinkSource
  minSampleIntervalMs?: number
}

function safeEnv(text: string): Partial<Record<EnvKey, string>> {
  const found: Partial<Record<EnvKey, string>> = {}
  for (const entry of text.split('\0')) {
    const split = entry.indexOf('=')
    const key = entry.slice(0, split) as EnvKey
    if (split > 0 && (ENV_KEYS as readonly string[]).includes(key))
      found[key] = entry.slice(split + 1)
  }
  return found
}

function isInfraBoundary(proc: ProcProcess, selfPid: number | undefined): boolean {
  if (proc.pid <= 2 || proc.ppid === 2) return true
  if (selfPid !== undefined && proc.pid === selfPid) return true
  const own = basename(proc.args[0] ?? proc.name)
  if (
    INFRA_NAMES.has(proc.name) ||
    INFRA_NAMES.has(own) ||
    proc.name.startsWith('systemd-') ||
    own.startsWith('systemd-') ||
    proc.name.startsWith('containerd-shim') ||
    own.startsWith('containerd-shim')
  )
    return true
  const line = proc.args.join(' ')
  if (
    proc.args.some((arg) =>
      /^t3(?:-resource-monitor)?(?:\.m?js)?$/.test(basename(arg))
    )
  )
    return true
  if (/vscode-server|\.vscode|code-server/.test(line)) return true
  if (/(?:^|[\s/])eight76 daemon\b|\/daemon\.js\b/.test(line)) return true
  if (own === 'codex' && proc.args.includes('app-server')) return true
  if (own === 'opencode' && proc.args.includes('serve')) return true
  if (harnessOf(proc.name, proc.args) !== null) return true
  return false
}

function isShellProcess(proc: ProcProcess): boolean {
  const own = basename(proc.args[0] ?? proc.name)
  return SHELL_NAMES.has(proc.name) || SHELL_NAMES.has(own)
}

/** SwapTotal and SwapFree from `/proc/meminfo`, in MB; empty when either is missing. */
export function parseSwapMb(
  meminfo: string
): { swapTotalMb: number; swapFreeMb: number } | Record<string, never> {
  const totalKb = /^SwapTotal:\s+(\d+) kB/m.exec(meminfo)?.[1]
  const freeKb = /^SwapFree:\s+(\d+) kB/m.exec(meminfo)?.[1]
  if (totalKb === undefined || freeKb === undefined) return {}
  return {
    swapTotalMb: Math.floor(Number(totalKb) / 1024),
    swapFreeMb: Math.floor(Number(freeKb) / 1024),
  }
}

async function readProcCapacity(
  proc: string,
  totalMbOverride?: () => number,
  coresOverride?: () => number
) {
  const meminfo = await readFile(join(proc, 'meminfo'), 'utf8').catch(() => '')
  const availKb = /^MemAvailable:\s+(\d+) kB/m.exec(meminfo)?.[1]
  const totalKb = /^MemTotal:\s+(\d+) kB/m.exec(meminfo)?.[1]
  const swap = parseSwapMb(meminfo)
  const memAvailableMb = availKb
    ? Math.floor(Number(availKb) / 1024)
    : Math.floor(freemem() / 1024 / 1024)
  const totalMemoryMb = totalMbOverride
    ? totalMbOverride()
    : totalKb
      ? Math.floor(Number(totalKb) / 1024)
      : Math.floor(totalmem() / 1024 / 1024)
  const pressureText = await readFile(
    join(proc, 'pressure', 'memory'),
    'utf8'
  ).catch(() => '')
  const pressure = Number(
    /^some\s+avg10=([\d.]+)/m.exec(pressureText)?.[1] ?? 0
  )
  let cores = coresOverride ? coresOverride() : 0
  if (!cores) {
    if (proc !== '/proc') {
      const cpuinfo = await readFile(join(proc, 'cpuinfo'), 'utf8').catch(
        () => ''
      )
      const matches = cpuinfo.match(/^processor\s*:/gm)
      cores = matches?.length ?? 0
    }
    if (!cores) cores = Math.max(1, cpus().length)
  }
  return {
    memAvailableMb,
    totalMemoryMb,
    cores,
    memoryPressure: Number.isFinite(pressure) ? pressure : 0,
    ...swap,
  }
}

async function readProcTable(
  proc: string
): Promise<{ table: Map<number, ProcProcess>; uptimeSeconds: number | null }> {
  const uptimeText = await readFile(join(proc, 'uptime'), 'utf8').catch(() => '')
  const parsedUptime = Number(uptimeText.split(/\s+/)[0])
  const uptimeSeconds =
    uptimeText.trim() && Number.isFinite(parsedUptime) ? parsedUptime : null
  const table = new Map<number, ProcProcess>()
  const entries = await readdir(proc).catch(() => [] as string[])
  for (const name of entries) {
    if (!/^\d+$/.test(name)) continue
    const pid = Number(name)
    try {
      const stat = parseProcessStat(await readFile(join(proc, name, 'stat'), 'utf8'))
      if (stat.state === 'Z') continue
      const status = await readFile(join(proc, name, 'status'), 'utf8').catch(
        () => ''
      )
      const kbMatch = /^VmRSS:\s+(\d+) kB/m.exec(status)?.[1]
      const rssMb = kbMatch
        ? Number(kbMatch) / 1024
        : (Math.max(0, stat.rssPages) * PAGE_BYTES) / 1024 / 1024
      const cmdline = await readFile(join(proc, name, 'cmdline'), 'utf8').catch(
        () => ''
      )
      const args = cmdline.split('\0').filter(Boolean)
      const startTicks = Number(stat.startTime)
      const elapsedSeconds =
        uptimeSeconds !== null && Number.isFinite(startTicks)
          ? Math.max(0, uptimeSeconds - startTicks / CLOCK_TICKS)
          : null
      table.set(pid, {
        pid,
        ppid: stat.parent,
        startTime: stat.startTime,
        name: stat.name,
        args,
        cpuTicks: stat.cpuTicks,
        rssMb,
        elapsedSeconds,
      })
    } catch {
      /* Processes may exit while being scanned. */
    }
  }
  return { table, uptimeSeconds }
}

function parentChain(table: Map<number, ProcProcess>, start: ProcProcess): ProcProcess[] {
  const parents: ProcProcess[] = []
  const seen = new Set<number>([start.pid])
  for (
    let next = table.get(start.ppid);
    next && parents.length < MAX_PARENTS && !seen.has(next.pid);
    next = table.get(next.ppid)
  ) {
    seen.add(next.pid)
    parents.push(next)
  }
  return parents
}

async function attributeTreeWho(
  root: ProcProcess,
  table: Map<number, ProcProcess>,
  proc: string,
  homeDir: string,
  links?: ProcLinkSource
): Promise<string> {
  const chain = [root, ...parentChain(table, root)]
  for (const node of chain) {
    const linked = links?.executionOf(node.pid, node.startTime)
    if (linked) return `execution ${linked}`
  }
  const readEnv = async (pid: number) =>
    safeEnv(
      await readFile(join(proc, String(pid), 'environ'), 'utf8').catch(() => '')
    )
  const readCwdBase = async (pid: number) => {
    const link = await readlink(join(proc, String(pid), 'cwd')).catch(() => null)
    return link ? basename(link) : null
  }
  for (const node of chain) {
    const env = await readEnv(node.pid)
    if (env.PROJECTS_EXECUTION_ID)
      return `execution ${env.PROJECTS_EXECUTION_ID}`
  }
  const rootCwd = await readCwdBase(root.pid)
  for (const node of chain) {
    const harness = harnessOf(node.name, node.args)
    if (harness) {
      const env = await readEnv(node.pid)
      const account = accountInstance(harness, env, homeDir)
      const cwdBase = (await readCwdBase(node.pid)) ?? rootCwd
      return `${harness}${account ? ` (${account})` : ''}${cwdBase ? ` in ${cwdBase}` : ''}`
    }
  }
  for (const node of chain.slice(1)) {
    const own = basename(node.args[0] ?? node.name)
    if (
      own === 'tmux' ||
      node.name === 'tmux: server' ||
      own === 'sshd' ||
      own === 'code-server' ||
      own === 'code' ||
      own === 't3'
    ) {
      const label = node.name === 'tmux: server' ? 'tmux' : own
      return rootCwd ? `${label} in ${rootCwd}` : label
    }
  }
  return 'unattributed'
}

type RawScanState = {
  sampledAt: number
  memAvailableMb: number
  totalMemoryMb: number
  cores: number
  memoryPressure: number
  swapTotalMb?: number
  swapFreeMb?: number
  uptimeSeconds: number | null
  table: Map<number, ProcProcess>
  cpuCoresByPid: Map<number, number>
}

/**
 * Throttled `/proc` scanner for whole-machine process trees, CPU deltas, memory,
 * and PSI pressure.
 */
export class ProcScanner {
  private readonly proc: string
  private readonly homeDir: string
  private readonly now: () => number
  private readonly minSampleIntervalMs: number
  private previousCpu = new Map<string, number>()
  private previousSampleAt: number | null = null
  private lastRaw: RawScanState | null = null

  constructor(private readonly options: ProcScannerOptions = {}) {
    this.proc = options.proc ?? '/proc'
    this.homeDir = options.homeDir ?? process.env.HOME ?? '/'
    this.now = options.now ?? Date.now
    this.minSampleIntervalMs = options.minSampleIntervalMs ?? HEAVY_SAMPLE_MS
  }

  async scan(options: {
    ownedRoots?: ReadonlyArray<{ pid: number; startTime: string }>
    force?: boolean
  } = {}): Promise<ProcScanResult> {
    const now = this.now()
    const raw =
      !options.force &&
      this.lastRaw &&
      now - this.lastRaw.sampledAt < this.minSampleIntervalMs
        ? this.lastRaw
        : await this.readRaw(now)

    const ownedPids = new Set<number>()
    for (const root of options.ownedRoots ?? []) {
      const proc = raw.table.get(root.pid)
      if (!proc || proc.startTime !== root.startTime) continue
      ownedPids.add(root.pid)
    }
    if (ownedPids.size > 0) {
      let changed = true
      while (changed) {
        changed = false
        for (const proc of raw.table.values()) {
          if (!ownedPids.has(proc.pid) && ownedPids.has(proc.ppid)) {
            ownedPids.add(proc.pid)
            changed = true
          }
        }
      }
    }

    const rootMemo = new Map<number, number | null>()
    const visiting = new Set<number>()
    const findTreeRoot = (pid: number): number | null => {
      if (rootMemo.has(pid)) return rootMemo.get(pid)!
      if (ownedPids.has(pid)) {
        rootMemo.set(pid, null)
        return null
      }
      const proc = raw.table.get(pid)
      if (!proc) return null
      if (visiting.has(pid)) return null
      if (isInfraBoundary(proc, this.options.selfPid)) {
        rootMemo.set(pid, null)
        return null
      }
      visiting.add(pid)
      const parentRoot =
        proc.ppid !== proc.pid && raw.table.has(proc.ppid)
          ? findTreeRoot(proc.ppid)
          : null
      visiting.delete(pid)
      if (isShellProcess(proc)) {
        rootMemo.set(pid, parentRoot)
        return parentRoot
      }
      const root = parentRoot ?? pid
      rootMemo.set(pid, root)
      return root
    }

    const trees = new Map<
      number,
      { root: ProcProcess; rssMb: number; cpuCores: number }
    >()
    for (const proc of raw.table.values()) {
      const rootPid = findTreeRoot(proc.pid)
      if (rootPid === null) continue
      const rootProc = raw.table.get(rootPid)
      if (!rootProc) continue
      const existing = trees.get(rootPid) ?? {
        root: rootProc,
        rssMb: 0,
        cpuCores: 0,
      }
      existing.rssMb += Math.max(0, proc.rssMb)
      existing.cpuCores += raw.cpuCoresByPid.get(proc.pid) ?? 0
      trees.set(rootPid, existing)
    }

    const busyTrees: ObservedBusyTree[] = []
    for (const tree of [...trees.values()].sort(
      (a, b) => a.root.pid - b.root.pid
    )) {
      if (
        !isBusyHeavyTree(tree.rssMb, tree.cpuCores, raw.totalMemoryMb)
      )
        continue
      const argv = tree.root.args.length ? tree.root.args : [tree.root.name]
      const command = argv.join(' ') || tree.root.name
      const startTicks = Number(tree.root.startTime)
      const startedAt =
        raw.uptimeSeconds !== null && Number.isFinite(startTicks)
          ? Math.round(
              raw.sampledAt -
                raw.uptimeSeconds * 1000 +
                (startTicks / CLOCK_TICKS) * 1000
            )
          : raw.sampledAt
      const who = await attributeTreeWho(
        tree.root,
        raw.table,
        this.proc,
        this.homeDir,
        this.options.links
      )
      busyTrees.push({
        pid: tree.root.pid,
        startTime: tree.root.startTime,
        key: observedKeyFromArgv(argv, tree.root.name),
        command,
        argv,
        rssMb: Math.round(tree.rssMb * 10) / 10,
        cpuCores: Math.round(tree.cpuCores * 100) / 100,
        startedAt,
        who,
      })
    }

    const treeRssMb = (pid: number, startTime: string): number => {
      const root = raw.table.get(pid)
      if (!root || root.startTime !== startTime) return 0
      const subtree = new Set([pid])
      let changed = true
      while (changed) {
        changed = false
        for (const proc of raw.table.values()) {
          if (!subtree.has(proc.pid) && subtree.has(proc.ppid)) {
            subtree.add(proc.pid)
            changed = true
          }
        }
      }
      let sum = 0
      for (const id of subtree) sum += Math.max(0, raw.table.get(id)?.rssMb ?? 0)
      return sum
    }

    return {
      sampledAt: raw.sampledAt,
      memAvailableMb: raw.memAvailableMb,
      totalMemoryMb: raw.totalMemoryMb,
      cores: raw.cores,
      memoryPressure: raw.memoryPressure,
      ...(raw.swapTotalMb !== undefined
        ? { swapTotalMb: raw.swapTotalMb, swapFreeMb: raw.swapFreeMb }
        : {}),
      busyTrees,
      treeRssMb,
    }
  }

  private async readRaw(now: number): Promise<RawScanState> {
    const [cap, procData] = await Promise.all([
      readProcCapacity(this.proc, this.options.totalMb, this.options.cores),
      readProcTable(this.proc),
    ])
    const cpuCoresByPid = new Map<number, number>()
    const nextCpu = new Map<string, number>()
    const deltaWallSec =
      this.previousSampleAt !== null && now > this.previousSampleAt
        ? (now - this.previousSampleAt) / 1000
        : null

    for (const proc of procData.table.values()) {
      const id = `${proc.pid}:${proc.startTime}`
      nextCpu.set(id, proc.cpuTicks)
      const prevTicks = this.previousCpu.get(id)
      let cores = 0
      if (prevTicks !== undefined && deltaWallSec !== null && deltaWallSec > 0) {
        cores =
          Math.max(0, proc.cpuTicks - prevTicks) / CLOCK_TICKS / deltaWallSec
      } else if (
        this.previousSampleAt !== null &&
        deltaWallSec !== null &&
        deltaWallSec > 0
      ) {
        const windowSec =
          proc.elapsedSeconds !== null && proc.elapsedSeconds > 0
            ? Math.min(deltaWallSec, proc.elapsedSeconds)
            : deltaWallSec
        cores = proc.cpuTicks / CLOCK_TICKS / Math.max(0.1, windowSec)
      } else if (proc.elapsedSeconds !== null && proc.elapsedSeconds > 0) {
        cores = proc.cpuTicks / CLOCK_TICKS / Math.max(1, proc.elapsedSeconds)
      }
      cpuCoresByPid.set(proc.pid, cores)
    }

    this.previousCpu = nextCpu
    this.previousSampleAt = now
    const state: RawScanState = {
      sampledAt: now,
      memAvailableMb: cap.memAvailableMb,
      totalMemoryMb: cap.totalMemoryMb,
      cores: cap.cores,
      memoryPressure: cap.memoryPressure,
      ...(cap.swapTotalMb !== undefined
        ? { swapTotalMb: cap.swapTotalMb, swapFreeMb: cap.swapFreeMb }
        : {}),
      uptimeSeconds: procData.uptimeSeconds,
      table: procData.table,
      cpuCoresByPid,
    }
    this.lastRaw = state
    return state
  }
}

/**
 * Local `/proc` fallback for `eight76 heavy --check` (and guard fallback) when
 * the daemon socket is unreachable. Never makes network calls.
 */
export async function readLocalHeavyCheck(
  options: ProcScannerOptions & {
    machine?: string
    sampleDelayMs?: number
    costMb?: number
    jobClass?: HeavyClass
    key?: string
    matchSignature?: (
      argv: readonly string[]
    ) => { jobClass: HeavyClass; key: string } | null
  } = {}
): Promise<HeavyCheckResult> {
  const scanner = new ProcScanner(options)
  const delayMs = options.sampleDelayMs ?? (options.proc ? 0 : 200)
  let scan = await scanner.scan()
  if (delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, delayMs))
    scan = await scanner.scan({ force: true })
  }
  const reserveMb = scan.totalMemoryMb <= 4096 ? 768 : 1536
  const concurrencyCap = Math.max(1, Math.floor(scan.cores / 2))
  const fallbackCostMb = options.jobClass ? DEFAULT_COST_MB[options.jobClass] : 1024
  let checkCostMb = options.costMb
  if (checkCostMb === undefined && options.key && options.homeDir) {
    const costs = new Costs(
      join(daemonPaths(options.homeDir, process.env).dir, 'costs.json')
    )
    await costs.load().catch(() => undefined)
    checkCostMb = costs.cost(options.key, options.jobClass ?? 'install')
  }
  checkCostMb ??= fallbackCostMb

  const matcher =
    options.matchSignature ??
    (await (async () => {
      const { signatures } = await tryLoadSignatures(options.homeDir)
      return (argv: readonly string[]) => {
        const match = matchCommandArgv(argv, { signatures })
        return match ? { jobClass: match.jobClass, key: match.key } : null
      }
    })())
  const machine =
    options.machine ??
    (options.homeDir
      ? await machineConfig(options.homeDir)
          .then((cfg) => cfg.label)
          .catch(() => hostname())
      : hostname())
  const observed = scan.busyTrees.map((tree) => {
    const matched = matcher(tree.argv)
    return {
      pid: tree.pid,
      startTime: tree.startTime,
      key: matched?.key ?? tree.key,
      command: tree.command,
      argv: tree.argv,
      rssMb: tree.rssMb,
      cpuCores: tree.cpuCores,
      startedAt: tree.startedAt,
      who: tree.who,
      ...(matched ? { jobClass: matched.jobClass } : {}),
    }
  })

  const holders: HeavyHolder[] = observed.map((tree) => ({
    pid: tree.pid,
    startTime: tree.startTime,
    key: tree.key,
    ...(tree.jobClass ? { jobClass: tree.jobClass } : {}),
    provenance: 'observed',
    command: tree.command,
    rssMb: tree.rssMb,
    peakMb: tree.rssMb,
    startedAt: tree.startedAt,
    who: tree.who,
  }))

  let busyReason: string | undefined
  if (scan.memoryPressure >= 20)
    busyReason = `memory pressure ${scan.memoryPressure}% (limit <20%)`
  else if (observed.length >= concurrencyCap)
    busyReason = `${observed.length} heavy jobs running (limit ${concurrencyCap})`
  else if (Math.floor(scan.memAvailableMb - reserveMb) < checkCostMb)
    busyReason = `${Math.floor(scan.memAvailableMb - reserveMb)} MB available, ${checkCostMb} MB required`

  return {
    machine,
    busy: busyReason !== undefined,
    ...(busyReason ? { busyReason } : {}),
    concurrencyCap,
    memAvailableMb: scan.memAvailableMb,
    totalMemoryMb: scan.totalMemoryMb,
    reserveMb,
    memoryPressure: scan.memoryPressure,
    admitted: [],
    queued: [],
    observed,
    holders,
    ...(busyReason ? { retryAfterSec: 60 } : {}),
  }
}
