import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export type DaemonProcessInfo = {
  pid: number
  command: string
}

const EIGHT76_DAEMON_COMMAND =
  /(?:^|[\s/\\])(?:cli[/\\]dist[/\\]daemon\.js|agent-runtime[/\\]dist[/\\]daemon\.js|eight76(?:\.js)?\s+daemon\s+run)(?:\s|$)/

// Every process this test process starts inherits the mark, however it detaches.
const TEST_TREE_MARK = `EIGHT76_TEST_TREE=${(process.env.EIGHT76_TEST_TREE ??= randomUUID())}`

function startedByThisTest(pid: number): boolean {
  try {
    return readFileSync(`/proc/${pid}/environ`, 'utf8')
      .split('\0')
      .includes(TEST_TREE_MARK)
  } catch {
    return false
  }
}

/** True when a command line belongs to an 876 agent daemon process. */
export function isEight76DaemonCommand(command: string): boolean {
  return EIGHT76_DAEMON_COMMAND.test(command)
}

/**
 * Lists live 876 agent daemon processes that this test's process tree started,
 * read from `/proc` without spawning a subprocess. The machine's own service
 * and daemons of other test runs are not listed. Returns an empty list when `/proc` is unavailable.
 */
export function listEight76DaemonProcesses(
  currentPid = process.pid
): DaemonProcessInfo[] {
  if (!existsSync('/proc')) return []
  const daemons: DaemonProcessInfo[] = []
  let entries: string[]
  try {
    entries = readdirSync('/proc')
  } catch {
    return []
  }
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue
    const pid = Number(entry)
    if (pid === currentPid) continue
    let raw: string
    try {
      raw = readFileSync(`/proc/${pid}/cmdline`, 'utf8')
    } catch {
      continue
    }
    if (!raw) continue
    const command = raw.replace(/\0+/g, ' ').trim()
    if (isEight76DaemonCommand(command) && startedByThisTest(pid)) {
      daemons.push({ pid, command })
    }
  }
  return daemons
}

export type DaemonSnapshot = {
  pids: ReadonlySet<number>
}

export function snapshotDaemonPids(
  listProcesses: () => DaemonProcessInfo[] = listEight76DaemonProcesses
): DaemonSnapshot {
  return { pids: new Set(listProcesses().map((proc) => proc.pid)) }
}

/**
 * Fails a test if it started a new 876 agent daemon process since `before`, or
 * if an isolated `daemonDir` acquired a live daemon socket or lock file.
 */
export function assertNoLeakedDaemon(
  before: DaemonSnapshot,
  options: {
    listProcesses?: () => DaemonProcessInfo[]
    daemonDir?: string
  } = {}
): void {
  const listProcesses = options.listProcesses ?? listEight76DaemonProcesses
  const leaked = listProcesses().filter((proc) => !before.pids.has(proc.pid))
  if (leaked.length > 0) {
    const details = leaked
      .map((proc) => `pid ${proc.pid}: ${proc.command}`)
      .join('; ')
    throw new Error(
      `Test left a running eight76 daemon process (${details}). Mock getDaemonClient or keep daemon autostart disabled in tests.`
    )
  }
  if (options.daemonDir) {
    for (const file of ['daemon.sock', 'daemon.lock']) {
      const target = join(options.daemonDir, file)
      if (existsSync(target)) {
        throw new Error(
          `Test left an eight76 daemon runtime file behind: ${target}.`
        )
      }
    }
  }
}
