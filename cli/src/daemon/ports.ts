import {
  mkdir,
  readdir,
  readFile,
  readlink,
  rename,
  writeFile,
} from 'node:fs/promises'
import { dirname, join } from 'node:path'

import type { ProcessTable } from './observer.js'

/** One TCP socket in the LISTEN state. */
export type Listener = { port: number; inode: string }

/** A listening port a managed launch or a heavy command opened; the daemon stops it at the end of the Run. */
export type RegisteredPort = {
  port: number
  pid: number
  startTime: string
  /** Process group the listener ran in; the stop signals this group. */
  pgid: number | null
  executionId: string | null
  source: 'run' | 'heavy'
  registeredAt: number
}

/** A listener whose owner the daemon did not launch: reported, never stopped. */
export type UnregisteredPort = {
  port: number
  pid: number | null
  name: string | null
}

const LISTEN = '0A'

/** LISTEN sockets in `/proc/net/tcp` or `tcp6` text. */
export function parseListeners(text: string): Listener[] {
  const found: Listener[] = []
  for (const line of text.split('\n').slice(1)) {
    const fields = line.trim().split(/\s+/)
    if (fields.length < 10 || fields[3] !== LISTEN) continue
    const port = Number.parseInt(fields[1]!.split(':')[1] ?? '', 16)
    if (Number.isFinite(port) && port > 0)
      found.push({ port, inode: fields[9]! })
  }
  return found
}

export async function readListeners(root = '/proc'): Promise<Listener[]> {
  const files = ['tcp', 'tcp6'].map((name) => join(root, 'net', name))
  const texts = await Promise.all(
    files.map((file) => readFile(file, 'utf8').catch(() => ''))
  )
  const seen = new Set<string>()
  return texts.flatMap(parseListeners).filter((listener) => {
    const fresh = !seen.has(listener.inode)
    seen.add(listener.inode)
    return fresh
  })
}

/** Which process holds each socket inode; scans open descriptors of the given pids. */
export async function socketOwners(
  inodes: ReadonlySet<string>,
  pids: Iterable<number>,
  root = '/proc'
): Promise<Map<string, number>> {
  const owners = new Map<string, number>()
  if (!inodes.size) return owners
  for (const pid of pids) {
    const dir = join(root, String(pid), 'fd')
    for (const fd of await readdir(dir).catch(() => [] as string[])) {
      const target = await readlink(join(dir, fd)).catch(() => '')
      const inode = /^socket:\[(\d+)\]$/.exec(target)?.[1]
      if (inode && inodes.has(inode) && !owners.has(inode))
        owners.set(inode, pid)
    }
    if (owners.size === inodes.size) break
  }
  return owners
}

/** Reads only the keys that mark a heavy command and its Execution. */
export async function heavyMarker(
  pid: number,
  root = '/proc'
): Promise<{ heavy: boolean; executionId: string | null }> {
  const text = await readFile(join(root, String(pid), 'environ'), 'utf8').catch(
    () => ''
  )
  let heavy = false
  let executionId: string | null = null
  for (const entry of text.split('\0')) {
    if (entry === 'EIGHT76_HEAVY_ACTIVE=1') heavy = true
    else if (entry.startsWith('PROJECTS_EXECUTION_ID='))
      executionId = entry.slice('PROJECTS_EXECUTION_ID='.length) || null
  }
  return { heavy, executionId }
}

/** The managed launch a process belongs to: by process group or session of the launch leader. */
export type ManagedGroup = {
  leaderPid: number
  leaderStartTime: string | null
  executionId: string | null
}

export function groupOf(
  process: { pgid?: number; sid?: number; pid: number; startTime: string },
  groups: readonly ManagedGroup[],
  table?: ProcessTable
): ManagedGroup | null {
  return (
    groups.find((group) => {
      const leader = table?.get(group.leaderPid)
      // A live process under the leader's pid with another start time is a reused pid.
      if (
        leader &&
        group.leaderStartTime !== null &&
        leader.startTime !== group.leaderStartTime
      )
        return false
      if (group.leaderPid === process.pid)
        return (
          group.leaderStartTime === null ||
          group.leaderStartTime === process.startTime
        )
      return group.leaderPid === process.pgid || group.leaderPid === process.sid
    }) ?? null
  )
}

/**
 * Listening ports opened by managed launches (`eight76 run`) and heavy
 * commands (`eight76 heavy`), kept on disk so a daemon restart still knows
 * which dev servers it may stop.
 */
export class PortRegistry {
  private entries: RegisteredPort[] = []
  private loaded = false
  private knownInodes = new Map<string, number | null>()
  /** Listener processes already found to be someone else's, so their environment is read once. */
  private foreign = new Set<string>()

  constructor(
    private readonly file: string,
    private readonly options: {
      root?: string
      now?: () => number
      listeners?: () => Promise<Listener[]>
      owners?: typeof socketOwners
      marker?: typeof heavyMarker
    } = {}
  ) {}

  async load() {
    if (this.loaded) return
    try {
      const parsed = JSON.parse(
        await readFile(this.file, 'utf8')
      ) as RegisteredPort[]
      this.entries = Array.isArray(parsed) ? parsed : []
    } catch {
      this.entries = []
    }
    this.loaded = true
  }

  list(): readonly RegisteredPort[] {
    return this.entries
  }

  private async persist() {
    await mkdir(dirname(this.file), { recursive: true, mode: 0o700 })
    const tmp = `${this.file}.tmp`
    await writeFile(tmp, JSON.stringify(this.entries), { mode: 0o600 })
    await rename(tmp, this.file)
  }

  /**
   * Registers new listeners owned by managed launches or heavy commands, drops
   * entries whose process is gone, and returns the listeners nobody registered.
   */
  async refresh(
    table: ProcessTable,
    groups: readonly ManagedGroup[]
  ): Promise<UnregisteredPort[]> {
    await this.load()
    const root = this.options.root ?? '/proc'
    const listeners = await (
      this.options.listeners ?? (() => readListeners(root))
    )()
    const unknown = new Set(
      listeners
        .filter((listener) => !this.knownInodes.has(listener.inode))
        .map((listener) => listener.inode)
    )
    if (unknown.size) {
      const owners = await (this.options.owners ?? socketOwners)(
        unknown,
        table.keys(),
        root
      )
      for (const inode of unknown)
        this.knownInodes.set(inode, owners.get(inode) ?? null)
    }
    const live = new Set(listeners.map((listener) => listener.inode))
    for (const inode of this.knownInodes.keys())
      if (!live.has(inode)) this.knownInodes.delete(inode)

    let changed = false
    const kept = this.entries.filter(
      (entry) => table.get(entry.pid)?.startTime === entry.startTime
    )
    if (kept.length !== this.entries.length) changed = true
    this.entries = kept
    const unregistered: UnregisteredPort[] = []
    const foreign = new Set<string>()
    // A server listening on IPv4 and IPv6 has two sockets but is one port.
    const reportOnce = (entry: UnregisteredPort) => {
      if (
        !unregistered.some(
          (other) => other.port === entry.port && other.pid === entry.pid
        )
      )
        unregistered.push(entry)
    }
    for (const listener of listeners) {
      const pid = this.knownInodes.get(listener.inode) ?? null
      const process = pid === null ? undefined : table.get(pid)
      if (!process) {
        reportOnce({ port: listener.port, pid, name: null })
        continue
      }
      if (
        this.entries.some(
          (entry) => entry.port === listener.port && entry.pid === process.pid
        )
      )
        continue
      const key = `${process.pid}:${process.startTime}`
      const group = groupOf(process, groups, table)
      const marker =
        group || this.foreign.has(key)
          ? null
          : await (this.options.marker ?? heavyMarker)(process.pid, root)
      if (!group && !marker?.heavy) {
        foreign.add(key)
        reportOnce({
          port: listener.port,
          pid: process.pid,
          name: process.name,
        })
        continue
      }
      this.entries.push({
        port: listener.port,
        pid: process.pid,
        startTime: process.startTime,
        pgid: process.pgid ?? null,
        executionId: group?.executionId ?? marker?.executionId ?? null,
        source: group ? 'run' : 'heavy',
        registeredAt: this.options.now?.() ?? Date.now(),
      })
      changed = true
    }
    this.foreign = foreign
    if (changed) await this.persist()
    return unregistered
  }

  /** Forgets a stopped listener. */
  async remove(entry: RegisteredPort) {
    await this.load()
    this.entries = this.entries.filter(
      (other) =>
        !(
          other.pid === entry.pid &&
          other.startTime === entry.startTime &&
          other.port === entry.port
        )
    )
    await this.persist()
  }
}
