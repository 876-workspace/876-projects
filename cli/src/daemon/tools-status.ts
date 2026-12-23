import { execFile } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { promisify } from 'node:util'

import { readBuildInfo } from '@876/projects/agent-tools/build-provenance'

import {
  formatRefreshRecord,
  type LocalToolsRefreshRecord,
} from './local-tools-refresh.js'

const exec = promisify(execFile)

export type ToolsStatusInput = {
  /** The commit the running daemon reports in its ping. */
  running: string | null
  /** The commit of the installed (dist) build and when it was built. */
  installed: { commit: string; builtAt: number | null } | null
  /** origin/main as known locally, without fetching. */
  originMain: string | null
  refresh: LocalToolsRefreshRecord
  /** The checkout to rebuild in. */
  repo: string
}

export type ToolsStatus = {
  installed: string | null
  running: string | null
  originMain: string | null
  lastRefresh: string
  /** True when a failed scheduled refresh is older than the installed build. */
  refreshSuperseded: boolean
  /** True when the daemon tried to restart into the installed build and still runs the old one. */
  restartFailed: boolean
  recommendations: string[]
}

/** Whether two commits are one, when either may be shortened. */
export const sameCommit = (a: string, b: string) =>
  a.startsWith(b) || b.startsWith(a)

export function describeToolsStatus(input: ToolsStatusInput): ToolsStatus {
  const { installed, running, originMain, refresh } = input
  const superseded =
    refresh.result === 'failed' &&
    refresh.at !== null &&
    ((installed?.builtAt != null && installed.builtAt > refresh.at) ||
      (refresh.buildCompletedAt != null &&
        refresh.buildCompletedAt > refresh.at))
  const lastRefresh = superseded
    ? `${formatRefreshRecord(refresh)} (superseded by the build installed later)`
    : formatRefreshRecord(refresh)
  const outdated =
    installed !== null &&
    running !== null &&
    running !== 'unknown' &&
    !sameCommit(installed.commit, running)
  const recommendations: string[] = []
  if (installed && originMain && !sameCommit(installed.commit, originMain))
    recommendations.push(`pnpm --dir ${input.repo} agent-tools:build`)
  else if (outdated) recommendations.push('eight76 daemon restart')
  return {
    installed: installed?.commit ?? null,
    running,
    originMain,
    lastRefresh,
    refreshSuperseded: superseded,
    restartFailed:
      outdated &&
      refresh.restartAttemptedSha !== null &&
      sameCommit(installed.commit, refresh.restartAttemptedSha),
    recommendations,
  }
}

export function formatToolsStatus(status: ToolsStatus): string[] {
  const short = (sha: string | null) => sha?.slice(0, 12) ?? 'unknown'
  const lines = [
    `installed tools build: ${short(status.installed)}`,
    `running daemon build: ${short(status.running)}`,
    `last scheduled refresh: ${status.lastRefresh}`,
  ]
  if (status.restartFailed)
    lines.push('automatic restart did not take effect; see daemon.log')
  if (status.recommendations.length > 0) {
    lines.push('Recommended action:')
    lines.push(...status.recommendations)
  }
  return lines
}

/**
 * The checkout the running CLI was built from: the first ancestor of the CLI
 * entry that holds dist/build-info.json, as `<checkout>/cli/dist/...`.
 */
export function resolveCliCheckout(
  entry: string | undefined = process.argv[1]
): { repo: string; pkgDir: string } | null {
  if (!entry) return null
  try {
    let dir = dirname(realpathSync(entry))
    for (let i = 0; i < 8; i++) {
      if (existsSync(join(dir, 'build-info.json')) && dirname(dir) !== dir) {
        // `<pkg>/dist` is a symlink to `<pkg>/.builds/<build>` (PROJ-228).
        const parent = dirname(dir)
        const pkgDir = basename(parent) === '.builds' ? dirname(parent) : parent
        return { repo: dirname(pkgDir), pkgDir }
      }
      const parent = dirname(dir)
      if (parent === dir) break
      dir = parent
    }
  } catch {
    // entry not resolvable
  }
  return null
}

/**
 * Reads the installed build (from the running CLI's own dist, falling back to
 * `fallbackRepo`) and the local origin/main; never fetches or throws. `repo`
 * is the checkout the build came from, for the rebuild recommendation.
 */
export async function readInstalledTools(
  fallbackRepo: string,
  entry?: string
): Promise<{
  installed: ToolsStatusInput['installed']
  originMain: string | null
  repo: string
}> {
  const own = resolveCliCheckout(entry)
  const repo = own?.repo ?? fallbackRepo
  let installed: ToolsStatusInput['installed'] = null
  try {
    const info = readBuildInfo(own?.pkgDir ?? join(repo, 'cli'))
    if (info) {
      const builtAt = Date.parse(info.builtAt)
      installed = {
        commit: info.commit,
        builtAt: Number.isNaN(builtAt) ? null : builtAt,
      }
    }
  } catch {
    // not built
  }
  const originMain = await exec('git', ['rev-parse', 'origin/main'], {
    cwd: repo,
  })
    .then((r) => r.stdout.trim() || null)
    .catch(() => null)
  return { installed, originMain, repo }
}
