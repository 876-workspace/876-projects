import { execFile } from 'node:child_process'
import { join } from 'node:path'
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
  recommendations: string[]
}

const same = (a: string, b: string) => a.startsWith(b) || b.startsWith(a)

export function describeToolsStatus(input: ToolsStatusInput): ToolsStatus {
  const { installed, running, originMain, refresh } = input
  const superseded =
    refresh.result === 'failed' &&
    refresh.at !== null &&
    installed?.builtAt != null &&
    installed.builtAt > refresh.at
  const lastRefresh = superseded
    ? `${formatRefreshRecord(refresh)} (superseded by the build installed later)`
    : formatRefreshRecord(refresh)
  const recommendations: string[] = []
  if (installed && originMain && !same(installed.commit, originMain))
    recommendations.push(`pnpm --dir ${input.repo} agent-tools:build`)
  else if (
    installed &&
    running &&
    running !== 'unknown' &&
    !same(installed.commit, running)
  )
    recommendations.push('eight76 daemon stop && eight76 daemon start')
  return {
    installed: installed?.commit ?? null,
    running,
    originMain,
    lastRefresh,
    refreshSuperseded: superseded,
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
  if (status.recommendations.length > 0) {
    lines.push('Recommended action:')
    lines.push(...status.recommendations)
  }
  return lines
}

/** Reads the installed build and the local origin/main; never fetches or throws. */
export async function readInstalledTools(repo: string): Promise<{
  installed: ToolsStatusInput['installed']
  originMain: string | null
}> {
  let installed: ToolsStatusInput['installed'] = null
  try {
    const info = readBuildInfo(join(repo, 'cli'))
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
  return { installed, originMain }
}
