import { readdirSync, readFileSync, readlinkSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'

import { readBuildInfo } from '@876/projects/agent-tools/build-provenance'

/** A running 876 MCP server started before its checkout's installed build. */
export interface StaleMcpServer {
  pid: number
  /** The MCP package directory the process runs from. */
  mcpDir: string
  startedAt: string
  installedBuiltAt: string
}

export interface McpProcessScanOptions {
  procRoot?: string
  /** Kernel clock ticks per second (`getconf CLK_TCK`; 100 on Linux). */
  clockTicks?: number
  selfPid?: number
}

function read(path: string): string | null {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return null
  }
}

/** Boot time in epoch ms from `<proc>/stat`'s `btime` line. */
function bootTimeMs(procRoot: string): number | null {
  const match = /^btime (\d+)$/m.exec(read(join(procRoot, 'stat')) ?? '')
  return match ? Number(match[1]) * 1000 : null
}

/** Process start in epoch ms, from field 22 of `<proc>/<pid>/stat`. */
function startTimeMs(
  procRoot: string,
  pid: number,
  bootMs: number,
  clockTicks: number
): number | null {
  const stat = read(join(procRoot, String(pid), 'stat'))
  if (!stat) return null
  // The command name (field 2) may hold spaces; fields resume after ')'.
  const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ')
  const ticks = Number(fields[19])
  return Number.isFinite(ticks) ? bootMs + (ticks / clockTicks) * 1000 : null
}

/**
 * The MCP package directory of a `node … <mcp>/dist/index.js` process, or
 * null when the command line is not an 876 MCP server.
 */
export function mcpDirOfCommand(
  argv: string[],
  cwd: string | null
): string | null {
  if (argv.length < 2 || basename(argv[0]!) !== 'node') return null
  const script = argv.slice(1).find((arg) => !arg.startsWith('-'))
  if (!script || !/(^|\/)dist\/index\.js$/.test(script)) return null
  if (!isAbsolute(script) && !cwd) return null
  const mcpDir = dirname(
    dirname(isAbsolute(script) ? script : resolve(cwd!, script))
  )
  const pkg = read(join(mcpDir, 'package.json'))
  if (!pkg) return null
  try {
    const name = (JSON.parse(pkg) as { name?: unknown }).name
    return name === '@876/projects-mcp' ? mcpDir : null
  } catch {
    return null
  }
}

/**
 * Running 876 MCP servers whose process started before the build installed
 * in their checkout (PROJ-228). Read-only: it never signals a process.
 */
export function findStaleMcpServers(
  options: McpProcessScanOptions = {}
): StaleMcpServer[] {
  const procRoot = options.procRoot ?? '/proc'
  const clockTicks = options.clockTicks ?? 100
  const selfPid = options.selfPid ?? process.pid
  const bootMs = bootTimeMs(procRoot)
  if (bootMs === null) return []
  let entries: string[]
  try {
    entries = readdirSync(procRoot)
  } catch {
    return []
  }
  const stale: StaleMcpServer[] = []
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue
    const pid = Number(entry)
    if (pid === selfPid) continue
    const cmdline = read(join(procRoot, entry, 'cmdline'))
    if (!cmdline) continue
    const argv = cmdline.split('\0').filter(Boolean)
    let cwd: string | null = null
    try {
      cwd = readlinkSync(join(procRoot, entry, 'cwd'))
    } catch {
      cwd = null
    }
    const mcpDir = mcpDirOfCommand(argv, cwd)
    if (!mcpDir) continue
    const info = readBuildInfo(mcpDir)
    const started = startTimeMs(procRoot, pid, bootMs, clockTicks)
    const builtMs = info ? Date.parse(info.builtAt) : NaN
    if (!info || started === null || !Number.isFinite(builtMs)) continue
    if (started < builtMs)
      stale.push({
        pid,
        mcpDir,
        startedAt: new Date(started).toISOString(),
        installedBuiltAt: info.builtAt,
      })
  }
  return stale.sort((a, b) => a.pid - b.pid)
}

/** Doctor lines for stale servers; empty when there are none. */
export function formatStaleMcpServers(stale: StaleMcpServer[]): string[] {
  if (stale.length === 0) return []
  return [
    `MCP servers older than their installed build: ${stale.length} [ACTION]`,
    ...stale.map(
      (server) =>
        `  pid ${server.pid} (${server.mcpDir}) started ${server.startedAt}, build installed ${server.installedBuiltAt}`
    ),
    `  Stop them so their harness relaunches the current build: kill ${stale.map((server) => server.pid).join(' ')}`,
  ]
}
