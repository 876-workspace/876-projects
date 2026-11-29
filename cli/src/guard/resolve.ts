import { accessSync, constants, realpathSync, statSync } from 'node:fs'
import { hostname } from 'node:os'
import { delimiter, dirname, isAbsolute, join } from 'node:path'
import { machineConfig } from '../daemon/machine.js'

export const DEFAULT_GUARD_WAIT_MS = 90_000
const MAX_GUARD_WAIT_MS = 86_400_000

const WAIT_UNITS: Record<string, number> = {
  ms: 1,
  s: 1000,
  m: 60_000,
  h: 3_600_000,
}

export class GuardToolNotFoundError extends Error {
  readonly exitCode = 127
  readonly tool: string
  readonly sawSelfOnly: boolean

  constructor(tool: string, sawSelfOnly: boolean, guardDir?: string) {
    const detail = sawSelfOnly
      ? `${tool}: found only inside guard directory${guardDir ? ` (${guardDir})` : ''}; no underlying binary on PATH`
      : `${tool}: command not found on PATH`
    super(`876-guard: ${detail}`)
    this.name = 'GuardToolNotFoundError'
    this.tool = tool
    this.sawSelfOnly = sawSelfOnly
  }
}

export type ResolveRealToolOptions = {
  pathEnv?: string
  selfPath?: string
  guardDirs?: readonly string[]
}

function tryRealpath(target: string): string | undefined {
  try {
    return realpathSync(target)
  } catch {
    return undefined
  }
}

function isExecutableFile(candidate: string): boolean {
  try {
    const info = statSync(candidate)
    if (!info.isFile()) return false
    accessSync(candidate, constants.X_OK)
    return true
  } catch {
    return false
  }
}

/**
 * Walk `PATH` and return the first executable for `tool` outside the guard directory
 * (matching both canonical directory paths and resolved symlink targets).
 */
export function resolveRealTool(tool: string, options: ResolveRealToolOptions = {}): string {
  if (!tool) throw new GuardToolNotFoundError(tool, false)

  const skippedDirs = new Set<string>()
  const skippedFiles = new Set<string>()
  let guardDirLabel: string | undefined

  if (options.selfPath) {
    const selfDirReal = tryRealpath(dirname(options.selfPath))
    if (selfDirReal) {
      skippedDirs.add(selfDirReal)
      guardDirLabel = selfDirReal
    }
    const selfReal = tryRealpath(options.selfPath)
    if (selfReal) skippedFiles.add(selfReal)
  }

  for (const dir of options.guardDirs ?? []) {
    const dirReal = tryRealpath(dir)
    if (dirReal) {
      skippedDirs.add(dirReal)
      guardDirLabel ??= dirReal
    }
  }

  if (tool.includes('/') || isAbsolute(tool)) {
    const dirReal = tryRealpath(dirname(tool))
    const fileReal = tryRealpath(tool)
    const pointsToGuard = Boolean(
      (dirReal && skippedDirs.has(dirReal)) ||
        (fileReal && (skippedFiles.has(fileReal) || skippedDirs.has(dirname(fileReal)))),
    )
    if (pointsToGuard) throw new GuardToolNotFoundError(tool, true, guardDirLabel)
    if (!isExecutableFile(tool)) throw new GuardToolNotFoundError(tool, false, guardDirLabel)
    return tool
  }

  const pathEnv = options.pathEnv ?? process.env.PATH ?? ''
  let sawSelf = false

  for (const rawDir of pathEnv.split(delimiter)) {
    if (!rawDir) continue
    const dirReal = tryRealpath(rawDir)
    if (!dirReal) continue
    const candidate = join(rawDir, tool)

    if (skippedDirs.has(dirReal)) {
      if (isExecutableFile(candidate)) sawSelf = true
      continue
    }

    if (!isExecutableFile(candidate)) continue
    const candidateReal = tryRealpath(candidate)
    if (!candidateReal) continue

    if (skippedFiles.has(candidateReal) || skippedDirs.has(dirname(candidateReal))) {
      sawSelf = true
      continue
    }

    return candidate
  }

  throw new GuardToolNotFoundError(tool, sawSelf, guardDirLabel)
}

/**
 * Parse `EIGHT76_GUARD_WAIT` (bare numbers mean seconds; optional `ms|s|m|h` suffix).
 */
export function parseGuardWaitMs(raw?: string): number {
  if (raw === undefined || raw.trim() === '') return DEFAULT_GUARD_WAIT_MS
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h)?$/i.exec(raw.trim())
  if (!match) {
    throw new Error(`Invalid EIGHT76_GUARD_WAIT duration: ${raw}`)
  }
  const amount = Number(match[1])
  const unit = (match[2] ?? 's').toLowerCase()
  const ms = Math.round(amount * (WAIT_UNITS[unit] ?? 0))
  if (!Number.isFinite(ms) || ms < 0 || ms > MAX_GUARD_WAIT_MS) {
    throw new Error(`EIGHT76_GUARD_WAIT out of range (0..24h): ${raw}`)
  }
  return ms
}

/** Resolve the machine display label, falling back to OS hostname on read error. */
export async function resolveMachineName(homeDir: string): Promise<string> {
  try {
    const config = await machineConfig(homeDir)
    return config.label || hostname()
  } catch {
    return hostname()
  }
}
