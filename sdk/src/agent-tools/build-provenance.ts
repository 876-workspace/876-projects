import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Build provenance for the prebuilt agent tools (CLI and MCP bundles).
 *
 * Staleness is content-based, never mtime-based: the source hash covers the
 * index entries of the bundled source trees plus the content of every
 * modified or untracked file, so `touch` alone never changes it. Node-only;
 * keep this file free of non-erasable TypeScript syntax and of imports other
 * than Node built-ins, because `scripts/agent-tools/build.mjs` loads it
 * directly through Node's type stripping.
 */

/** Source trees whose contents decide whether a bundle is current. */
export const BUILD_SOURCE_PATHS = ['cli/src', 'mcp/src', 'sdk/src'] as const

export const BUILD_INFO_FILE = 'build-info.json'

/** Command that refreshes a stale or missing bundle. */
export const AGENT_TOOLS_BUILD_COMMAND = 'pnpm agent-tools:build'

export type BuiltPackage = 'cli' | 'mcp'

export interface BuildInfo {
  package: BuiltPackage
  /** Full commit sha of HEAD when the bundle was built. */
  commit: string
  /** True when the bundled source trees differed from HEAD at build time. */
  dirty: boolean
  /** Hex sha256 from {@link computeSourceHash} taken before the build ran. */
  sourceHash: string
  /** ISO timestamp. */
  builtAt: string
}

export interface SourceState {
  commit: string
  dirty: boolean
  sourceHash: string
}

export type BuildCurrencyStatus = 'current' | 'stale' | 'missing' | 'unknown'

export interface BuildCurrency {
  status: BuildCurrencyStatus
  info?: BuildInfo
  reason?: string
}

function git(repoDir: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd: repoDir,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  })
}

/** Paths reported by `git status --porcelain=v1 -z` (modified or untracked). */
function changedPaths(repoDir: string): string[] {
  const fields = git(repoDir, [
    'status',
    '--porcelain=v1',
    '-z',
    '--untracked-files=all',
    '--',
    ...BUILD_SOURCE_PATHS,
  ]).split('\0')
  const paths: string[] = []
  for (let i = 0; i < fields.length; i++) {
    const field = fields[i]!
    if (field.length < 4) continue
    paths.push(field.slice(3))
    // Renames and copies carry the original path as an extra field.
    if (field[0] === 'R' || field[0] === 'C') i++
  }
  return [...new Set(paths)].sort()
}

function hashState(repoDir: string): { sourceHash: string; dirty: boolean } {
  const staged = git(repoDir, ['ls-files', '-s', '--', ...BUILD_SOURCE_PATHS])
  const paths = changedPaths(repoDir)
  const present = paths.filter((path) => existsSync(join(repoDir, path)))
  const hashes = present.length
    ? git(repoDir, ['hash-object', '--', ...present])
        .trim()
        .split('\n')
    : []
  const contentHash = new Map(present.map((path, i) => [path, hashes[i]!]))
  const hash = createHash('sha256').update(staged)
  for (const path of paths)
    hash.update(`\0${path}\0${contentHash.get(path) ?? 'deleted'}`)
  return { sourceHash: hash.digest('hex'), dirty: paths.length > 0 }
}

/** sha256 hex of the bundled source trees' content. Throws outside git. */
export function computeSourceHash(repoDir: string): string {
  return hashState(repoDir).sourceHash
}

/** Commit, dirty flag and source hash for a build about to run. */
export function readSourceState(repoDir: string): SourceState {
  const { sourceHash, dirty } = hashState(repoDir)
  return {
    commit: git(repoDir, ['rev-parse', 'HEAD']).trim(),
    dirty,
    sourceHash,
  }
}

/** `<pkgDir>/dist/build-info.json`, or null when absent or malformed. */
export function readBuildInfo(pkgDir: string): BuildInfo | null {
  try {
    const raw: unknown = JSON.parse(
      readFileSync(join(pkgDir, 'dist', BUILD_INFO_FILE), 'utf8')
    )
    if (!raw || typeof raw !== 'object') return null
    const info = raw as Record<string, unknown>
    if (
      (info.package !== 'cli' && info.package !== 'mcp') ||
      typeof info.commit !== 'string' ||
      typeof info.dirty !== 'boolean' ||
      typeof info.sourceHash !== 'string' ||
      typeof info.builtAt !== 'string'
    )
      return null
    return {
      package: info.package,
      commit: info.commit,
      dirty: info.dirty,
      sourceHash: info.sourceHash,
      builtAt: info.builtAt,
    }
  } catch {
    return null
  }
}

/** A git checkout of this repository (not an npm install of its packages). */
function isCheckout(repoDir: string): boolean {
  return (
    existsSync(join(repoDir, '.git')) && existsSync(join(repoDir, 'cli', 'src'))
  )
}

/**
 * Compares a bundle's recorded source hash with the working tree. Never
 * builds. `unknown` when `repoDir` is not a git checkout (an installed
 * package) or git cannot be read.
 */
export function checkBuildCurrency(
  repoDir: string,
  pkgDir: string
): BuildCurrency {
  if (!isCheckout(repoDir))
    return { status: 'unknown', reason: 'not a git checkout' }
  const info = readBuildInfo(pkgDir)
  if (!info) return { status: 'missing', reason: `no dist/${BUILD_INFO_FILE}` }
  let current: string
  try {
    current = computeSourceHash(repoDir)
  } catch {
    return { status: 'unknown', info, reason: 'git unavailable' }
  }
  return current === info.sourceHash
    ? { status: 'current', info }
    : { status: 'stale', info, reason: 'sources changed since the build' }
}

/** One doctor/log line for a currency result. */
export function describeBuildCurrency(currency: BuildCurrency): string {
  switch (currency.status) {
    case 'current':
      return 'current'
    case 'stale':
      return `stale — run ${AGENT_TOOLS_BUILD_COMMAND}`
    case 'missing':
      return 'missing'
    case 'unknown':
      return 'unknown (installed package)'
  }
}

/** Build command that works from any working directory. */
export function buildCommandFor(repoDir: string): string {
  return `pnpm --dir ${repoDir} agent-tools:build`
}

/** What a bundle records about itself, for doctor output. */
export function describeBuildRecord(info: BuildInfo): string {
  const dirty = info.dirty ? ', dirty' : ''
  return `commit ${info.commit.slice(0, 7)}${dirty}, source ${info.sourceHash.slice(0, 12)}, built ${info.builtAt}`
}

/** Currency plus the bundle's own record, as one line. */
export function formatBuildProvenance(currency: BuildCurrency): string {
  const state = describeBuildCurrency(currency)
  return currency.info
    ? `${state} (${describeBuildRecord(currency.info)})`
    : state
}

/** Nearest ancestor directory of `moduleUrl` that holds a package.json. */
export function packageDirOf(moduleUrl: string): string | null {
  let dir = dirname(fileURLToPath(moduleUrl))
  for (;;) {
    if (existsSync(join(dir, 'package.json'))) return dir
    const parent = resolve(dir, '..')
    if (parent === dir) return null
    dir = parent
  }
}
