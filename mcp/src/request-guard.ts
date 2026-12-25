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

// Long operations answer before the usual 60 s transport timeout consumes the reply.
const MCP_RESPONSE_TIMEOUT_MS = DEFAULT_TOOL_TIMEOUT_MS - 10_000
/** A read answers within 12 s and a write within 25 s (D07). */
export const READ_TIMEOUT_MS = 12_000
export const WRITE_TIMEOUT_MS = 25_000
/** Each item after the first adds this to a batch write's limit. */
export const BATCH_ITEM_TIMEOUT_MS = 2_000
/** After two failures in a row, calls answer at once for this long. */
export const UNAVAILABLE_PAUSE_MS = 60_000

/**
 * Workflows that wait or work longer on purpose keep the deadline every tool
 * had before D07: the reply deadline of the MCP transport.
 */
export const LONG_OPERATION_TIMEOUT_MS: Readonly<Record<string, number>> = {
  'delegate.wait': MCP_RESPONSE_TIMEOUT_MS,
  'plan.import': MCP_RESPONSE_TIMEOUT_MS,
  'plan.reconcile': MCP_RESPONSE_TIMEOUT_MS,
  'plan.supersede': MCP_RESPONSE_TIMEOUT_MS,
  'plan_artifact.publish': MCP_RESPONSE_TIMEOUT_MS,
  'run.complete': MCP_RESPONSE_TIMEOUT_MS,
  'docs.write': MCP_RESPONSE_TIMEOUT_MS,
  'docs.check': MCP_RESPONSE_TIMEOUT_MS,
  'docs.init': MCP_RESPONSE_TIMEOUT_MS,
  'github_issue.publish': MCP_RESPONSE_TIMEOUT_MS,
  'release.prepare': MCP_RESPONSE_TIMEOUT_MS,
  'code.reconcile': MCP_RESPONSE_TIMEOUT_MS,
  'development.reconcile': MCP_RESPONSE_TIMEOUT_MS,
  'review.machine_scan': MCP_RESPONSE_TIMEOUT_MS,
  'software.structural_seed': MCP_RESPONSE_TIMEOUT_MS,
  'capture.develop_into_plan': MCP_RESPONSE_TIMEOUT_MS,
}
/** Calls that wait on purpose: their slowness says nothing about the API. */
const WAITS_ON_PURPOSE = new Set(['delegate.wait'])
const READ_TOOLS = new Set([
  'projects_read',
  'projects_context',
  'projects_describe',
])
/** Answered from memory: never paused. */
const LOCAL_TOOLS = new Set(['projects_describe'])

/** One tool call, as the guard sees it. */
export type ToolCall = {
  tool: string
  /** The workflow or operation the call runs, when the tool takes one. */
  operation?: string
  /** Items in a batch write. */
  items?: number
  /** The API the call reaches; outages are tracked per address. */
  apiUrl?: string
}
const callOf = (call: string | ToolCall): ToolCall =>
  typeof call === 'string' ? { tool: call } : call

type CallStore = {
  signal: AbortSignal
  /** The newest API answer of this call: an outage or a real answer. */
  outcome?: 'answer' | 'outage'
  /** Describes how far the call got, for an answer cut short. */
  progress?: () => string
}
const requestStore = new AsyncLocalStorage<CallStore>()
export const mcpToolSignal = () => requestStore.getStore()?.signal

/**
 * Records what the API answered within the current tool call: a timeout, a
 * network error or status 502, 503 or 504 is an outage; anything else,
 * refusals included, is an answer.
 */
export function noteApiOutcome(outcome: 'answer' | 'outage'): void {
  const store = requestStore.getStore()
  if (store) store.outcome = outcome
}

/** Lets a long call say how far it got if its limit cuts it short. */
export function setCallProgress(describe: () => string): void {
  const store = requestStore.getStore()
  if (store) store.progress = describe
}

/** `PROJECTS_MCP_TOOL_TIMEOUT_MS`, else the limit of this kind of call. */
export function toolTimeoutMs(
  call: string | ToolCall,
  env: NodeJS.ProcessEnv = process.env
): number {
  const raw = Number(env.PROJECTS_MCP_TOOL_TIMEOUT_MS)
  if (Number.isFinite(raw) && raw > 0) return raw
  const { tool, operation, items } = callOf(call)
  if (operation && LONG_OPERATION_TIMEOUT_MS[operation])
    return LONG_OPERATION_TIMEOUT_MS[operation]
  if (READ_TOOLS.has(tool)) return READ_TIMEOUT_MS
  return WRITE_TIMEOUT_MS + Math.max(0, (items ?? 1) - 1) * BATCH_ITEM_TIMEOUT_MS
}

type ApiState = {
  failures: number
  pausedUntil: number
  trialInFlight: boolean
}

/**
 * Whether each API address can be reached. Two failed calls in a row pause
 * it for 60 s; then one trial call decides. It holds no request data, so one
 * HTTP server can share it among everyone who reaches the same API.
 */
export function createApiAvailability(now: () => number = Date.now) {
  const states = new Map<string, ApiState>()
  const stateOf = (apiUrl: string) => {
    let state = states.get(apiUrl)
    if (!state) {
      state = { failures: 0, pausedUntil: 0, trialInFlight: false }
      states.set(apiUrl, state)
    }
    return state
  }
  return {
    /** `paused` until a time, or `go` (a trial when the pause has passed). */
    admit(apiUrl: string): { go: true; trial: boolean } | { go: false; until: number } {
      const state = stateOf(apiUrl)
      if (state.failures < 2) return { go: true, trial: false }
      if (now() < state.pausedUntil || state.trialInFlight)
        return { go: false, until: Math.max(state.pausedUntil, now()) }
      state.trialInFlight = true
      return { go: true, trial: true }
    },
    record(apiUrl: string, outcome: 'answer' | 'outage' | 'none', trial: boolean) {
      const state = stateOf(apiUrl)
      if (trial) state.trialInFlight = false
      if (outcome === 'answer') {
        state.failures = 0
        state.pausedUntil = 0
      } else if (outcome === 'outage') {
        state.failures += 1
        if (state.failures >= 2) state.pausedUntil = now() + UNAVAILABLE_PAUSE_MS
      }
    },
  }
}
export type ApiAvailability = ReturnType<typeof createApiAvailability>

const clock = (at: number) => new Date(at).toTimeString().slice(0, 8)

export function unavailableResult(until: number): CallToolResult {
  return toolError({
    code: 'mcp/projects-unavailable',
    message: `876 Projects is unavailable. Carry on with your work and do not retry now. Mention it in your report. It will be tried again after ${clock(until)}.`,
    retryable: false,
  })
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
  /** One limit for every call, instead of the limit by kind of call. */
  timeoutMs?: number
  availability?: ApiAvailability
  watch?: BuildWatch
  /** Called once, after the last in-flight call answered on a stale build. */
  onStale?: (installed: BuildInfo) => void
  now?: () => number
}

export type GuardedCall = (
  call: string | ToolCall,
  run: () => Promise<unknown>,
  callerSignal?: AbortSignal
) => Promise<unknown>

export function timeoutResult(
  tool: string,
  timeoutMs: number,
  progress?: string
): CallToolResult {
  return toolError({
    code: 'mcp/tool-timeout',
    message: `876 MCP tool ${tool} did not answer within ${Math.round(timeoutMs / 1000)} s and was abandoned.${progress ? `\n${progress}\n` : ' '}Check whether any write took effect before retrying. If tools remain unavailable, reconnect the 876 MCP server.`,
    retryable: READ_TOOLS.has(tool),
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
  const watch = options.watch
  const now = options.now ?? Date.now
  const availability = options.availability ?? createApiAvailability(now)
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

  return async (input, run, callerSignal) => {
    const call = callOf(input)
    const { tool } = call
    const timeoutMs = options.timeoutMs ?? toolTimeoutMs(call)
    const cancelResult = () =>
      toolError({
        code: 'mcp/tool-cancelled',
        message: `876 MCP tool ${tool} was cancelled. Check whether any write took effect before retrying.`,
        retryable: false,
      })
    if (callerSignal?.aborted) return cancelResult()
    const apiKey =
      LOCAL_TOOLS.has(tool) || (call.operation && WAITS_ON_PURPOSE.has(call.operation))
        ? null
        : (call.apiUrl ?? '')
    const admitted = apiKey === null ? null : availability.admit(apiKey)
    if (admitted && !admitted.go) return unavailableResult(admitted.until)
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
    const store: CallStore = { signal: controller.signal }
    let timedOut = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let onCancel: (() => void) | undefined
    const stop = new Promise<CallToolResult>((resolve) => {
      onCancel = () => {
        resolve(cancelResult())
        controller.abort(callerSignal?.reason)
      }
      callerSignal?.addEventListener('abort', onCancel, { once: true })
      timer = setTimeout(() => {
        timedOut = true
        console.error(
          `876 Projects MCP: ${tool} exceeded ${timeoutMs} ms; answered with a timeout error.`
        )
        resolve(timeoutResult(tool, timeoutMs, store.progress?.()))
        controller.abort(
          new DOMException('Projects MCP tool deadline', 'TimeoutError')
        )
      }, timeoutMs)
    })
    try {
      const work = requestStore.run(store, async () => {
        controller.signal.throwIfAborted()
        return run()
      })
      return await Promise.race([stop, work])
    } finally {
      clearTimeout(timer)
      if (onCancel) callerSignal?.removeEventListener('abort', onCancel)
      // No fire-and-forget SDK requests should survive their parent tool.
      controller.abort()
      if (admitted)
        availability.record(
          apiKey!,
          timedOut ? 'outage' : (store.outcome ?? 'none'),
          admitted.trial
        )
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
