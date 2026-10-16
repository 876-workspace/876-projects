import { readFile, access, constants } from 'node:fs/promises'
import { delimiter, join } from 'node:path'

const HARNESS_BINARIES: Record<string, string[]> = {
  'claude-code': ['claude'],
  claude: ['claude'],
  codex: ['codex'],
  'codex-cli': ['codex'],
  'muse-code': ['muse'],
  muse: ['muse'],
  gemini: ['gemini'],
  cursor: ['cursor'],
  copilot: ['copilot'],
}

function matchesBinary(comm: string, names: string[]): boolean {
  return names.some((name) => comm === name || comm.startsWith(`${name}-`))
}

async function procStat(pid: number): Promise<ProcessBirth | null> {
  try {
    const stat = await readFile(`/proc/${pid}/stat`, 'utf8')
    const close = stat.lastIndexOf(')')
    if (close < 0) throw new Error('process-stat-malformed')
    const comm = stat.slice(stat.indexOf('(') + 1, close)
    const rest = stat.slice(close + 2).split(' ')
    const ppid = Number.parseInt(rest[1] ?? '', 10)
    const startedAt = rest[19]
    if (!Number.isSafeInteger(ppid) || !startedAt || !/^\d+$/.test(startedAt))
      throw new Error('process-stat-malformed')
    return { comm, ppid, startedAt }
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      (error.code === 'ENOENT' || error.code === 'ESRCH')
    )
      return null
    throw error
  }
}

export type ProcessBirth = { comm: string; ppid: number; startedAt: string }
export type HarnessProcess = { pid: number; comm: string; startedAt: string }

/** A PID is usable only with the same Linux process birth on every read. */
export async function readProcessBirth(
  pid: number
): Promise<ProcessBirth | null> {
  if (process.platform !== 'linux' || !Number.isSafeInteger(pid) || pid <= 1)
    return null
  return procStat(pid)
}

/**
 * Walk up from a hook process to the harness that owns the session.
 * Linux only (/proc); other platforms return null and the attach stays
 * partial (binding without a supervised-observer recipe).
 */
export type ProcStatReader = (pid: number) => Promise<ProcessBirth | null>

export async function findHarnessProcess(
  harness: string,
  startPid: number,
  platform: NodeJS.Platform = process.platform,
  readStat: ProcStatReader = procStat
): Promise<HarnessProcess | null> {
  if (platform !== 'linux') return null
  if (!Number.isSafeInteger(startPid) || startPid <= 1) return null
  const names = HARNESS_BINARIES[harness]
  if (!names) return null
  let pid = startPid
  for (let depth = 0; depth < 32; depth += 1) {
    const stat = await readStat(pid)
    if (!stat) return null
    if (matchesBinary(stat.comm, names))
      return { pid, comm: stat.comm, startedAt: stat.startedAt }
    if (stat.ppid <= 1 || stat.ppid === pid) return null
    pid = stat.ppid
  }
  return null
}

/** Resolve a binary through PATH (null when absent or not executable). */
export async function findOnPath(
  binary: string,
  pathEnv: string = process.env['PATH'] ?? ''
): Promise<string | null> {
  for (const dir of pathEnv.split(delimiter)) {
    if (!dir) continue
    const candidate = join(dir, binary)
    try {
      await access(candidate, constants.X_OK)
      return candidate
    } catch {
      // Keep scanning.
    }
  }
  return null
}

/** Companion harness kinds with a native tailer (claude-code pending). */
export function companionHarness(harness: string): 'codex' | 'muse' | null {
  if (harness === 'codex') return 'codex'
  if (harness === 'muse-code') return 'muse'
  return null
}

export function observerRecipe(
  presenceBinary: string,
  harness: 'codex' | 'muse',
  transcriptPath: string,
  hostPid: number
): string[] {
  return [
    presenceBinary,
    '--native-session',
    harness,
    transcriptPath,
    String(hostPid),
  ]
}
