import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
  chmod,
  mkdir,
  readFile,
  readdir,
  stat,
  statfs,
  writeFile,
} from 'node:fs/promises'
import {
  arch,
  cpus,
  freemem,
  hostname,
  loadavg,
  networkInterfaces,
  platform,
  release,
  totalmem,
  version,
} from 'node:os'
import { isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'
import type {
  MachineFacts,
  MachineHeavySnapshot,
  MachineInventoryReport,
  MachineInventories,
  MachineSnapshot,
} from '@876/projects'

import { nonInteractiveGitEnv } from './git-env.js'

export type MachineHeavyState = {
  entries: MachineHeavySnapshot['entries']
  waiters: MachineHeavySnapshot['waiters']
  learnedLimits?: string[]
  memAvailableMb?: number
  availableMemoryBytes?: number
  memoryPressure?: number | null
}

const exec = promisify(execFile)
const VERSION_REFRESH_MS = 6 * 3_600_000
export const SNAPSHOT_REFRESH_MS = 10 * 60_000
export const MACHINE_TOOLS = [
  'node',
  'pnpm',
  'git',
  'gh',
  'claude',
  'codex',
  'agy',
  'opencode',
  'cline',
  't3',
  'eight76',
] as const
export const CREDENTIAL_PATHS = [
  '.claude/.credentials.json',
  '.claude-account2/.credentials.json',
  '.codex/auth.json',
  '.gemini/oauth_creds.json',
  'agy2-home/.gemini/oauth_creds.json',
  'agy3-home/.gemini/oauth_creds.json',
  '.local/share/opencode/auth.json',
  '.cline/data/secrets.json',
] as const

export {
  createT3VersionGuard,
  normalizeT3Version,
  parseT3EnvironmentList,
  parseT3Status,
  probeT3,
  TESTED_T3_VERSIONS,
  type T3ProbeResult,
} from './runtimes/t3-probe.js'

export { readMachineId } from '@876/projects/agent-lineage'

export async function machineId(homeDir: string): Promise<string> {
  const dir = join(homeDir, '.876')
  const file = join(dir, 'machine-id')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const id = randomUUID()
  try {
    await writeFile(file, `${id}\n`, { flag: 'wx', mode: 0o600 })
    return id
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
  await chmod(file, 0o600)
  const existing = (await readFile(file, 'utf8')).trim()
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(existing))
    throw new Error(
      'Invalid ~/.876/machine-id. Restore this machine’s identity before starting the daemon.'
    )
  return existing
}

export type MachineConfig = {
  label: string
  role: 'interactive' | 'agents'
  roots: string[]
  fleet?: { showAccountNames?: boolean; readSignInFiles?: boolean }
  /** Most managed workers this machine runs at once; unset means the default for its size. */
  maxWorkers?: number
  /** Memory cap (MB) for each worker's systemd scope; unset means the default for its size. */
  workerMemoryMaxMb?: number
}
export async function machineConfig(homeDir: string): Promise<MachineConfig> {
  let config: Partial<MachineConfig> = {}
  try {
    config = JSON.parse(
      await readFile(join(homeDir, '.876', 'machine.json'), 'utf8')
    )
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
      throw new Error('Could not read ~/.876/machine.json.')
  }
  if (
    config.roots &&
    (!Array.isArray(config.roots) ||
      config.roots.some(
        (root) => typeof root !== 'string' || !isAbsolute(root)
      ))
  )
    throw new Error('Machine roots must be absolute directory paths.')
  return {
    label: config.label || hostname(),
    role: config.role === 'interactive' ? 'interactive' : 'agents',
    roots: config.roots ?? [join(homeDir, 'projects')],
    fleet: {
      showAccountNames: config.fleet?.showAccountNames === true,
      readSignInFiles: config.fleet?.readSignInFiles === true,
    },
    ...(Number.isInteger(config.maxWorkers) && config.maxWorkers! > 0
      ? { maxWorkers: config.maxWorkers }
      : {}),
    ...(Number.isInteger(config.workerMemoryMaxMb) &&
    config.workerMemoryMaxMb! >= 512
      ? { workerMemoryMaxMb: config.workerMemoryMaxMb }
      : {}),
  }
}

async function disk(homeDir: string) {
  try {
    const value = await statfs(homeDir)
    return {
      diskTotalBytes: value.blocks * value.bsize,
      diskFreeBytes: value.bavail * value.bsize,
    }
  } catch {
    return { diskTotalBytes: null, diskFreeBytes: null }
  }
}

export async function machineFacts(homeDir: string): Promise<MachineFacts> {
  const cpu = cpus()
  const installId =
    platform() === 'linux'
      ? await readFile('/etc/machine-id', 'utf8').then(
          (value) => value.trim(),
          () => ''
        )
      : ''
  const macs = Object.values(networkInterfaces())
    .flat()
    .filter(
      (iface) => iface && !iface.internal && iface.mac !== '00:00:00:00:00:00'
    )
    .map((iface) => iface!.mac)
    .sort()
  const fingerprint = createHash('sha256')
    .update(
      JSON.stringify([
        platform(),
        arch(),
        installId || [cpu[0]?.model, macs[0] ?? 'unknown'],
      ])
    )
    .digest('hex')
  return {
    os: platform(),
    osVersion: version().slice(0, 500),
    arch: arch(),
    kernel: release(),
    cpuModel: cpu[0]?.model ?? '',
    cpuCount: Math.max(1, cpu.length),
    totalMemoryBytes: totalmem(),
    ...(await disk(homeDir)),
    osFingerprint: fingerprint,
  }
}

export function meminfoValue(source: string, key: string): number | null {
  const match = new RegExp(`^${key}:\\s+(\\d+) kB`, 'm').exec(source)
  return match ? Number(match[1]) * 1024 : null
}
export function pressure(source: string): number | null {
  const match = /^some\s+avg10=([\d.]+)/m.exec(source)
  return match ? Number(match[1]) : null
}

type Cpu = ReturnType<typeof cpus>[number]['times']
export function cpuUtilization(before: Cpu[], after: Cpu[]): number | null {
  if (!before.length || before.length !== after.length) return null
  let idle = 0,
    total = 0
  for (let i = 0; i < after.length; i++) {
    const a = after[i]!,
      b = before[i]!
    idle += a.idle - b.idle
    total +=
      Object.values(a).reduce((sum, time) => sum + time, 0) -
      Object.values(b).reduce((sum, time) => sum + time, 0)
  }
  return total > 0 ? Math.max(0, Math.min(1, 1 - idle / total)) : null
}

function heavySignature(heavy: MachineSnapshot['heavy']): string | null {
  if (!heavy) return null
  return JSON.stringify({
    entries: heavy.entries.map((entry) => [
      entry.key,
      entry.class,
      entry.provenance,
      entry.who,
      entry.startedAt,
      entry.pidStart,
      Math.round(entry.rssMb),
      Math.round(entry.peakMb),
    ]),
    waiters: heavy.waiters.map((waiter) => [
      waiter.key,
      waiter.class,
      waiter.position,
      waiter.who,
      waiter.behindKey ?? null,
    ]),
    learnedLimits: heavy.learnedLimits ?? [],
  })
}

export function meaningfulChange(
  before: MachineSnapshot | null,
  after: MachineSnapshot
): boolean {
  if (!before) return true
  return (
    before.totalMemoryBytes !== after.totalMemoryBytes ||
    before.diskTotalBytes !== after.diskTotalBytes ||
    (before.cpuUtilization === null) !== (after.cpuUtilization === null) ||
    Math.abs((before.cpuUtilization ?? 0) - (after.cpuUtilization ?? 0)) >=
      0.2 ||
    Math.abs(after.availableMemoryBytes - before.availableMemoryBytes) >=
      after.totalMemoryBytes * 0.1 ||
    (before.cpuPressure === null) !== (after.cpuPressure === null) ||
    (before.memoryPressure === null) !== (after.memoryPressure === null) ||
    (before.cpuPressure ?? 0) >= 10 !== (after.cpuPressure ?? 0) >= 10 ||
    (before.memoryPressure ?? 0) >= 10 !== (after.memoryPressure ?? 0) >= 10 ||
    before.queuedCount !== after.queuedCount ||
    before.workerHeadroom?.workers !== after.workerHeadroom?.workers ||
    before.workerHeadroom?.maxWorkers !== after.workerHeadroom?.maxWorkers ||
    before.processIds.join('\n') !== after.processIds.join('\n') ||
    heavySignature(before.heavy) !== heavySignature(after.heavy) ||
    (after.diskTotalBytes !== null &&
      Math.abs((after.diskFreeBytes ?? 0) - (before.diskFreeBytes ?? 0)) >=
        after.diskTotalBytes * 0.1)
  )
}

const readProc = (path: string) =>
  platform() === 'linux'
    ? readFile(path, 'utf8').catch(() => '')
    : Promise.resolve('')
export class MachineSampler {
  private previousCpu: Cpu[] = []
  private published: MachineSnapshot | null = null
  readonly history: MachineSnapshot[] = []
  constructor(
    private readonly homeDir: string,
    private readonly now = Date.now
  ) {}

  async sample(
    processIds: string[] = [],
    queuedCount = 0,
    heavyState: MachineHeavyState | null = null,
    workerHeadroom?: MachineSnapshot['workerHeadroom']
  ) {
    const currentCpu = cpus().map((cpu) => cpu.times)
    const [memory, cpuPsi, memoryPsi, volume] = await Promise.all([
      readProc('/proc/meminfo'),
      readProc('/proc/pressure/cpu'),
      readProc('/proc/pressure/memory'),
      disk(this.homeDir),
    ])
    const availableMemoryBytes =
      meminfoValue(memory, 'MemAvailable') ?? freemem()
    const memoryPressure = pressure(memoryPsi)
    const heavyAvailableBytes =
      heavyState?.availableMemoryBytes ??
      (heavyState?.memAvailableMb !== undefined
        ? Math.round(heavyState.memAvailableMb * 1024 * 1024)
        : availableMemoryBytes)
    const snapshot: MachineSnapshot = {
      sampledAt: Math.floor(this.now() / 1000),
      cpuUtilization: cpuUtilization(this.previousCpu, currentCpu),
      freeMemoryBytes: freemem(),
      availableMemoryBytes,
      totalMemoryBytes: totalmem(),
      loadAverage: loadavg(),
      swapTotalBytes: meminfoValue(memory, 'SwapTotal'),
      swapFreeBytes: meminfoValue(memory, 'SwapFree'),
      cpuPressure: pressure(cpuPsi),
      memoryPressure,
      ...volume,
      processIds: [...processIds].sort(),
      queuedCount,
      ...(workerHeadroom ? { workerHeadroom } : {}),
      heavy: {
        entries: heavyState?.entries ?? [],
        waiters: heavyState?.waiters ?? [],
        learnedLimits: heavyState?.learnedLimits ?? [],
        memAvailableMb:
          heavyState?.memAvailableMb ??
          Math.floor(heavyAvailableBytes / 1024 / 1024),
        availableMemoryBytes: heavyAvailableBytes,
        memoryPressure:
          heavyState?.memoryPressure !== undefined
            ? heavyState.memoryPressure
            : memoryPressure,
      },
    }
    this.previousCpu = currentCpu
    this.history.push(snapshot)
    if (this.history.length > 60) this.history.shift()
    return snapshot
  }

  shouldPublish(snapshot: MachineSnapshot) {
    return (
      meaningfulChange(this.published, snapshot) ||
      !this.published ||
      (snapshot.sampledAt - this.published.sampledAt) * 1000 >=
        SNAPSHOT_REFRESH_MS
    )
  }
  publishedSnapshot(snapshot: MachineSnapshot) {
    this.published = snapshot
  }
}

export async function credentialInventory(
  homeDir: string
): Promise<MachineInventories['credentials']> {
  return Promise.all(
    CREDENTIAL_PATHS.map(async (relative) => {
      const path = join(homeDir, relative)
      try {
        const info = await stat(path)
        return { path, exists: true, mtime: Math.floor(info.mtimeMs / 1000) }
      } catch (error) {
        if (
          !['ENOENT', 'ENOTDIR'].includes(
            (error as NodeJS.ErrnoException).code ?? ''
          )
        )
          throw error
        return { path, exists: false, mtime: null }
      }
    })
  )
}

export async function toolVersion(name: string): Promise<string | null> {
  try {
    return (
      (
        await exec(name, ['--version'], {
          timeout: 5000,
          killSignal: 'SIGKILL',
          maxBuffer: 64 * 1024,
        })
      ).stdout
        .trim()
        .split('\n')[0]!
        .slice(0, 500) || null
    )
  } catch {
    return null
  }
}

const remoteKey = (remote: string) =>
  remote
    .trim()
    .replace(/^git@([^:]+):/, '$1/')
    .replace(/^https?:\/\//, '')
    .replace(/\.git$/, '')
    .replace(/\/$/, '')
export async function warmCheckouts(
  roots: string[],
  repositories: { id: string; url: string | null }[]
): Promise<MachineInventories['checkouts']> {
  const registered = new Map(
    repositories
      .filter((repo) => repo.url)
      .map((repo) => [remoteKey(repo.url!), repo.id])
  )
  const checkouts: MachineInventories['checkouts'] = []
  const git = async (cwd: string, args: string[]) =>
    (
      await exec('git', args, {
        cwd,
        timeout: 5000,
        maxBuffer: 1024 * 1024,
        env: nonInteractiveGitEnv(),
      })
    ).stdout.trim()
  let visited = 0
  async function scan(path: string, depth: number): Promise<void> {
    if (++visited > 2000 || checkouts.length >= 200) return
    if (
      await stat(join(path, '.git')).then(
        () => true,
        () => false
      )
    ) {
      try {
        const id = registered.get(
          remoteKey(await git(path, ['remote', 'get-url', 'origin']))
        )
        if (!id) return
        checkouts.push({
          path,
          repositoryId: id,
          branch: await git(path, [
            'symbolic-ref',
            '--quiet',
            '--short',
            'HEAD',
          ]).catch(() => null),
          head: await git(path, ['rev-parse', 'HEAD']),
          dirty: !!(await git(path, [
            'status',
            '--porcelain',
            '--untracked-files=normal',
          ])),
          nodeModules: await stat(join(path, 'node_modules')).then(
            (value) => value.isDirectory(),
            () => false
          ),
        })
      } catch {
        /* Unreadable or incomplete checkouts cannot be offered for placement. */
      }
      return
    }
    if (depth === 0) return
    for (const entry of await readdir(path, { withFileTypes: true }).catch(
      () => []
    ))
      if (
        entry.isDirectory() &&
        !entry.name.startsWith('.') &&
        entry.name !== 'node_modules'
      )
        await scan(join(path, entry.name), depth - 1)
  }
  for (const root of roots) await scan(root, 3)
  return checkouts
}

export class MachineInventory {
  private tools: MachineInventories['tools'] | null = null
  private accountModels: MachineInventoryReport['accountModels']
  private refreshed = 0
  constructor(
    private readonly homeDir: string,
    private readonly roots: string[],
    private readonly now = Date.now,
    private readonly probe = toolVersion,
    private readonly readAccountModels?: () => Promise<
      MachineInventoryReport['accountModels']
    >
  ) {}
  async collect(
    repositories: { id: string; url: string | null }[]
  ): Promise<MachineInventoryReport> {
    if (!this.tools || this.now() - this.refreshed >= VERSION_REFRESH_MS) {
      const tools: MachineInventories['tools'] = []
      for (let i = 0; i < MACHINE_TOOLS.length; i += 2)
        tools.push(
          ...(await Promise.all(
            MACHINE_TOOLS.slice(i, i + 2).map(async (name) => ({
              name,
              version: await this.probe(name),
            }))
          ))
        )
      this.tools = tools
      this.accountModels = await this.readAccountModels?.().catch(
        () => undefined
      )
      this.refreshed = this.now()
    }
    return {
      refreshedAt: Math.floor(this.now() / 1000),
      tools: this.tools,
      credentials: await credentialInventory(this.homeDir),
      checkouts: await warmCheckouts(this.roots, repositories),
      ...(this.accountModels ? { accountModels: this.accountModels } : {}),
    }
  }
}
