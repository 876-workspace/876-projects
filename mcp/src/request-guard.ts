import { AsyncLocalStorage } from 'node:async_hooks'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  BUILD_INFO_FILE,
  packageDirOf,
  readBuildInfo,
  type BuildInfo,
} from '@876/projects/agent-tools/build-provenance'
import { DEFAULT_TOOL_TIMEOUT_MS } from '@876/projects/agent-tools/tool-timeout'
import type { CallToolResult } from '@modelcontextprotocol/server'

import { toolError } from './format.js'

// Return an MCP error before the usual 60 s transport timeout consumes the reply.
const MCP_RESPONSE_TIMEOUT_MS = DEFAULT_TOOL_TIMEOUT_MS - 10_000
const requestSignal = new AsyncLocalStorage<AbortSignal>()
export const mcpToolSignal = () => requestSignal.getStore()

/** `PROJECTS_MCP_TOOL_TIMEOUT_MS`, or the server's earlier reply deadline. */
export function toolTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(env.PROJECTS_MCP_TOOL_TIMEOUT_MS)
  return Number.isFinite(raw) && raw > 0 ? raw : MCP_RESPONSE_TIMEOUT_MS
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
  run: () => Promise<unknown>,
  callerSignal?: AbortSignal
) => Promise<unknown>

export function timeoutResult(tool: string, timeoutMs: number): CallToolResult {
  return toolError({
    code: 'mcp/tool-timeout',
    message: `876 MCP tool ${tool} did not answer within ${Math.round(timeoutMs / 1000)} s and was abandoned. Check whether any write took effect before retrying. If tools remain unavailable, reconnect the 876 MCP server.`,
    retryable: [
      'projects_read',
      'projects_context',
      'projects_describe',
    ].includes(tool),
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

  return async (tool, run, callerSignal) => {
    const cancelResult = () =>
      toolError({
        code: 'mcp/tool-cancelled',
        message: `876 MCP tool ${tool} was cancelled. Check whether any write took effect before retrying.`,
        retryable: false,
      })
    if (callerSignal?.aborted) return cancelResult()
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
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let onCancel: (() => void) | undefined
    const stop = new Promise<CallToolResult>((resolve) => {
      onCancel = () => {
        resolve(cancelResult())
        controller.abort(callerSignal?.reason)
      }
      callerSignal?.addEventListener('abort', onCancel, { once: true })
      timer = setTimeout(() => {
        console.error(
          `876 Projects MCP: ${tool} exceeded ${timeoutMs} ms; answered with a timeout error.`
        )
        resolve(timeoutResult(tool, timeoutMs))
        controller.abort(
          new DOMException('Projects MCP tool deadline', 'TimeoutError')
        )
      }, timeoutMs)
    })
    try {
      const work = requestSignal.run(controller.signal, async () => {
        controller.signal.throwIfAborted()
        return run()
      })
      return await Promise.race([stop, work])
    } finally {
      clearTimeout(timer)
      if (onCancel) callerSignal?.removeEventListener('abort', onCancel)
      // No fire-and-forget SDK requests should survive their parent tool.
      controller.abort()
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
export const guardToolCall: GuardedCall = (tool, run, callerSignal) =>
  processGuard(tool, run, callerSignal)
