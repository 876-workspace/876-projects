import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  BUILD_INFO_FILE,
  packageDirOf,
  readBuildInfo,
  type BuildInfo,
} from '@876/projects/agent-tools/build-provenance'
import type { CallToolResult } from '@modelcontextprotocol/server'

import { toolError } from './format.js'

/** Every tool call answers within this limit unless overridden by env. */
export const DEFAULT_TOOL_TIMEOUT_MS = 60_000

/** `PROJECTS_MCP_TOOL_TIMEOUT_MS`, or the default when unset or invalid. */
export function toolTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(env.PROJECTS_MCP_TOOL_TIMEOUT_MS)
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_TOOL_TIMEOUT_MS
}

/** Short label for one build: source hash prefix plus build time. */
export function buildLabel(info: BuildInfo): string {
  return `${info.sourceHash.slice(0, 12)} built ${info.builtAt}`
}

const sameBuild = (a: BuildInfo, b: BuildInfo) =>
  a.sourceHash === b.sourceHash && a.builtAt === b.builtAt

function readInfoFile(path: string): BuildInfo | null {
  try {
    const raw = JSON.parse(readFileSync(path, 'utf8')) as Partial<BuildInfo>
    return typeof raw.sourceHash === 'string' && typeof raw.builtAt === 'string'
      ? (raw as BuildInfo)
      : null
  } catch {
    return null
  }
}

export interface BuildWatch {
  /** The build this process loaded, or null when run from source. */
  own: BuildInfo | null
  /** The installed build when it differs from {@link own}, else null. */
  newerInstalled(): BuildInfo | null
}

/**
 * Compares the build this process loaded with the one installed in
 * `<pkg>/dist`. The loaded build is the build-info.json next to the running
 * bundle (its own build directory once dist is a symlink), read once at
 * start; the installed one is re-read on every call. Source runs never stale.
 */
export function createBuildWatch(
  moduleUrl: string = import.meta.url
): BuildWatch {
  const pkgDir = packageDirOf(moduleUrl)
  const own = pkgDir
    ? readInfoFile(join(dirname(fileURLToPath(moduleUrl)), BUILD_INFO_FILE))
    : null
  return {
    own,
    newerInstalled() {
      if (!own || !pkgDir) return null
      const installed = readBuildInfo(pkgDir)
      return installed && !sameBuild(own, installed) ? installed : null
    },
  }
}

export interface RequestGuardOptions {
  timeoutMs?: number
  watch?: BuildWatch
  /** Called once, after the last in-flight call answered on a stale build. */
  onStale?: (installed: BuildInfo) => void
  now?: () => number
}

export type GuardedCall = (
  tool: string,
  run: () => Promise<unknown>
) => Promise<unknown>

export function timeoutResult(tool: string, timeoutMs: number): CallToolResult {
  return toolError({
    code: 'mcp/tool-timeout',
    message: `876 MCP tool ${tool} did not answer within ${Math.round(timeoutMs / 1000)} s and was abandoned. The 876 MCP server may be stuck or running an outdated build: reconnect it (/mcp in Claude Code, or restart the session) and retry.`,
    retryable: true,
  })
}

/**
 * Wraps every tool call: it always answers within the timeout, and when a
 * newer build is installed the server stops after its in-flight calls have
 * answered, so the harness relaunches it on the new build.
 */
export function createRequestGuard(
  options: RequestGuardOptions = {}
): GuardedCall {
  const timeoutMs = options.timeoutMs ?? toolTimeoutMs()
  const watch = options.watch
  let inFlight = 0
  let staleTarget: BuildInfo | null = null
  let stopped = false

  const settle = () => {
    inFlight--
    if (staleTarget && inFlight === 0 && !stopped) {
      stopped = true
      options.onStale?.(staleTarget)
    }
  }

  return async (tool, run) => {
    if (!staleTarget && watch) {
      const installed = watch.newerInstalled()
      if (installed) {
        staleTarget = installed
        console.error(
          `876 Projects MCP: build ${watch.own ? buildLabel(watch.own) : 'unknown'} is running but ${buildLabel(installed)} is installed; stopping after this call so the harness restarts on the new build.`
        )
      }
    }
    inFlight++
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<CallToolResult>((resolve) => {
      timer = setTimeout(() => {
        console.error(
          `876 Projects MCP: ${tool} exceeded ${timeoutMs} ms; answered with a timeout error.`
        )
        resolve(timeoutResult(tool, timeoutMs))
      }, timeoutMs)
    })
    try {
      return await Promise.race([Promise.resolve().then(run), timeout])
    } finally {
      clearTimeout(timer)
      settle()
    }
  }
}

let processGuard: GuardedCall = createRequestGuard()

/** Replaces the process-wide guard; the stdio entry point calls it once. */
export function configureRequestGuard(options: RequestGuardOptions) {
  processGuard = createRequestGuard(options)
}

/** Runs one tool call through the process-wide guard. */
export const guardToolCall: GuardedCall = (tool, run) => processGuard(tool, run)
