import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'

export const PARENT_SESSION_ENV = 'PROJECTS_PARENT_SESSION'
export const BRIEF_ENV = 'PROJECTS_BRIEF_ID'
export type HarnessKey =
  'claude-code' | 'codex' | 'cursor' | 'opencode' | 'agy' | 'gemini'
export type NativeRef = {
  harness: HarnessKey
  nativeSessionId: string
  agentId?: string
}
const harnesses: HarnessKey[] = [
  'claude-code',
  'codex',
  'cursor',
  'opencode',
  'agy',
  'gemini',
]
export function formatNativeRef(ref: NativeRef): string {
  return `${ref.harness}:${ref.nativeSessionId}${ref.agentId ? `#${ref.agentId}` : ''}`
}
export function parseNativeRef(value: string): NativeRef | null {
  const match = /^([^:]+):([^:#\s]+)(?:#([^#\s]+))?$/.exec(value)
  if (!match || !harnesses.includes(match[1] as HarnessKey)) return null
  return {
    harness: match[1] as HarnessKey,
    nativeSessionId: match[2]!,
    ...(match[3] ? { agentId: match[3] } : {}),
  }
}
export function parseParentSession(
  value: string | undefined
): { executionId: string } | { nativeRef: NativeRef } | null {
  if (!value) return null
  if (/^agex_[A-Za-z0-9_-]+$/.test(value)) return { executionId: value }
  const ref = parseNativeRef(value)
  return ref ? { nativeRef: ref } : null
}
export type PidEntry = {
  pid: number
  startTime: string
  harness: HarnessKey
  nativeSessionId: string
  nativeRef: string
  executionId: string | null
  cwd: string
  registeredAt: number
}
export const pidRegistryDir = (homeDir: string) => join(homeDir, '.876', 'pids')
/** Injectable process I/O keeps ancestry tests independent of the host. */
export type ProcessIO = {
  readFile: (path: string) => Promise<string>
  exec: (file: string, args: string[]) => Promise<string>
  platform: string
}
const execute = promisify(execFile)
const processIO: ProcessIO = {
  readFile: (path) => readFile(path, 'utf8'),
  exec: async (file, args) =>
    (await execute(file, args, { timeout: 500, maxBuffer: 65536 })).stdout,
  platform: process.platform,
}
async function processInfo(pid: number, io: ProcessIO) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return null
  try {
    if (io.platform === 'linux') {
      const stat = await io.readFile(`/proc/${pid}/stat`)
      const end = stat.lastIndexOf(')')
      const fields = stat
        .slice(end + 2)
        .trim()
        .split(/\s+/)
      return {
        parent: Number(fields[1]),
        start: fields[19] ?? null,
        name: stat.slice(stat.indexOf('(') + 1, end),
      }
    }
    if (io.platform === 'darwin') {
      const start = Date.parse(
        (await io.exec('ps', ['-o', 'lstart=', '-p', String(pid)])).trim()
      )
      return {
        parent: Number(
          (await io.exec('ps', ['-o', 'ppid=', '-p', String(pid)])).trim()
        ),
        start: Number.isFinite(start) ? String(start) : null,
        name: (await io.exec('ps', ['-o', 'comm=', '-p', String(pid)])).trim(),
      }
    }
  } catch {
    /* Exited processes and unavailable process inspection are no match. */
  }
  return null
}
export async function processStartTime(
  pid: number,
  io = processIO
): Promise<string | null> {
  return (await processInfo(pid, io))?.start ?? null
}
export async function parentPid(
  pid: number,
  io = processIO
): Promise<number | null> {
  return (await processInfo(pid, io))?.parent || null
}
const binaryNames: Record<HarnessKey, string[]> = {
  'claude-code': ['claude'],
  codex: ['codex'],
  cursor: ['cursor', 'cursor-agent', 'agent'],
  opencode: ['opencode'],
  agy: ['agy', 'antigravity'],
  gemini: ['gemini'],
}
const nodePackages: Partial<Record<HarnessKey, RegExp>> = {
  'claude-code': /\/@anthropic-ai\/claude-code\/.*cli\.js$/,
  codex: /\/@openai\/codex\/.*codex\.js$/,
  gemini: /\/@google\/gemini-cli\/.*(?:index|gemini)\.js$/,
  cursor: /\/(?:@cursor\/|cursor-agent\/).*\.(?:m?js|cjs)$/,
  opencode: /\/opencode[^/]*\/.*\.(?:m?js|cjs)$/,
  agy: /\/(?:agy|antigravity)[^/]*\/.*\.(?:m?js|cjs)$/,
}
export async function findHarnessPid(
  harness: HarnessKey,
  startPid = process.ppid,
  io = processIO
): Promise<number | null> {
  let pid: number | null = startPid
  const seen = new Set<number>()
  for (let depth = 0; pid && depth < 20 && !seen.has(pid); depth++) {
    seen.add(pid)
    const info = await processInfo(pid, io)
    if (!info) break
    const matches = (name: string) =>
      binaryNames[harness].some((bin) =>
        new RegExp(`^${bin}(?:-bin)?(?:-\\d[\\w.-]*)?$`).test(basename(name))
      )
    if (matches(info.name)) return pid
    if (/^(node|nodejs)(?:$|-)/.test(basename(info.name))) {
      try {
        const command =
          io.platform === 'linux'
            ? await io.readFile(`/proc/${pid}/cmdline`)
            : await io.exec('ps', ['-o', 'command=', '-p', String(pid)])
        const script = command
          .split(/\0|\s+/)
          .slice(1)
          .find((part) => part && !part.startsWith('-'))
        if (
          script &&
          (matches(script.replace(/\.(?:m?js|cjs)$/, '')) ||
            nodePackages[harness]?.test(script))
        )
          return pid
      } catch {
        /* The process may exit between stat and cmdline. */
      }
    }
    pid = info.parent
  }
  return null
}
export async function registerPid(
  homeDir: string,
  entry: PidEntry
): Promise<void> {
  await mkdir(pidRegistryDir(homeDir), { recursive: true, mode: 0o700 })
  const file = join(pidRegistryDir(homeDir), `${entry.pid}.json`)
  const tmp = `${file}.${randomUUID()}.tmp`
  try {
    await writeFile(tmp, JSON.stringify(entry), { mode: 0o600 })
    await rename(tmp, file)
  } finally {
    await rm(tmp, { force: true })
  }
}
export async function removePidEntry(
  homeDir: string,
  pid: number
): Promise<void> {
  await rm(join(pidRegistryDir(homeDir), `${pid}.json`), { force: true })
}
export async function readPidEntry(
  homeDir: string,
  pid: number,
  io = processIO
): Promise<PidEntry | null> {
  try {
    const entry: PidEntry = JSON.parse(
      await readFile(join(pidRegistryDir(homeDir), `${pid}.json`), 'utf8')
    )
    if (
      entry.pid === pid &&
      entry.startTime &&
      entry.startTime === (await processStartTime(pid, io)) &&
      parseNativeRef(entry.nativeRef)
    )
      return entry
    await removePidEntry(homeDir, pid)
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code !== 'ENOENT' &&
      !(error instanceof SyntaxError)
    )
      throw error
    if (error instanceof SyntaxError) await removePidEntry(homeDir, pid)
  }
  return null
}
export async function updatePidEntry(
  homeDir: string,
  pid: number,
  change: Partial<PidEntry>
): Promise<void> {
  const entry = await readPidEntry(homeDir, pid)
  if (entry)
    await registerPid(homeDir, {
      ...entry,
      ...change,
      pid: entry.pid,
      startTime: entry.startTime,
    })
}
export async function resolveAncestorEntry(
  homeDir: string,
  opts: { startPid?: number; excludePid?: number } = {},
  io = processIO
): Promise<PidEntry | null> {
  let pid: number | null = opts.startPid ?? process.ppid
  const seen = new Set<number>()
  for (let depth = 0; pid && depth < 20 && !seen.has(pid); depth++) {
    seen.add(pid)
    if (pid !== opts.excludePid) {
      const entry = await readPidEntry(homeDir, pid, io)
      if (entry) return entry
    }
    pid = await parentPid(pid, io)
  }
  return null
}
export async function resolveLineage(
  opts: {
    env: Record<string, string | undefined>
    homeDir: string
    selfNativeRef?: string
    selfHarnessPid?: number
  },
  io = processIO
): Promise<
  | { kind: 'managed'; executionId: string; briefId?: string }
  | {
      kind: 'parent'
      parent: { executionId: string } | { nativeRef: NativeRef }
      briefId?: string
      source: 'env' | 'ancestry'
    }
  | { kind: 'none'; briefId?: string }
> {
  const brief = opts.env[BRIEF_ENV] ? { briefId: opts.env[BRIEF_ENV] } : {}
  if (opts.env.PROJECTS_EXECUTION_ID)
    return {
      kind: 'managed',
      executionId: opts.env.PROJECTS_EXECUTION_ID,
      ...brief,
    }
  const parent = parseParentSession(opts.env[PARENT_SESSION_ENV])
  if (
    parent &&
    (!('nativeRef' in parent) ||
      formatNativeRef(parent.nativeRef) !== opts.selfNativeRef)
  )
    return { kind: 'parent', parent, source: 'env', ...brief }
  const ancestor = await resolveAncestorEntry(
    opts.homeDir,
    { excludePid: opts.selfHarnessPid },
    io
  )
  if (ancestor && ancestor.nativeRef !== opts.selfNativeRef)
    return {
      kind: 'parent',
      parent: ancestor.executionId
        ? { executionId: ancestor.executionId }
        : { nativeRef: parseNativeRef(ancestor.nativeRef)! },
      source: 'ancestry',
      ...brief,
    }
  return { kind: 'none', ...brief }
}

/** The session-start/attempt `parent` input for a resolved lineage parent. */
export function parentInput(
  parent: { executionId: string } | { nativeRef: NativeRef }
): { sessionId: string } | { nativeRef: string } {
  return 'executionId' in parent
    ? { sessionId: parent.executionId }
    : { nativeRef: formatNativeRef(parent.nativeRef) }
}
