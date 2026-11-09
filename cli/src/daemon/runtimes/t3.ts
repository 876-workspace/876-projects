import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client'

import type { ProjectsClient } from '@876/projects'
import type { AgentEndReason } from '@876/projects/agent-end-reason'

import { normalizeT3Url, readT3Token } from './t3-credentials.js'

/** T3 thread statuses that mean the run is still going. */
const ACTIVE_STATUSES = new Set([
  'idle',
  'preparing',
  'queued',
  'starting',
  'running',
  'waiting',
])

/** Terminal T3 statuses → 876 end reason (D15). */
export function t3EndReason(status: string): AgentEndReason | null {
  switch (status) {
    case 'completed':
      return 'completed'
    case 'failed':
    case 'rolled_back':
      return 'crashed'
    case 'interrupted':
    case 'cancelled':
      return 'canceled'
    default:
      return null
  }
}

export const T3_NOT_CONNECTED_CODE = 't3-not-connected'

export const t3NotConnectedMessage = (url: string) =>
  `876 is not connected to T3 Code at ${url}. Run eight76 t3 connect --url ${url} --pairing-code <code> (create the code in T3 Code under Settings → Sharing & access).`

/** One authenticated MCP session on a T3 environment. */
export type T3Session = {
  callTool(name: string, args: Record<string, unknown>): Promise<unknown>
  close(): Promise<void>
}
export type T3Connector = (url: string, token: string) => Promise<T3Session>

/** Real connector: MCP over streamable HTTP with the stored bearer token. */
export const connectT3Mcp: T3Connector = async (url, token) => {
  const client = new Client({ name: '876-projects', version: '0.1.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${normalizeT3Url(url)}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    })
  )
  return {
    async callTool(name, args) {
      const result = (await client.callTool(
        { name, arguments: args },
        { timeout: 11 * 60_000 }
      )) as {
        isError?: boolean
        structuredContent?: unknown
        content?: Array<{ type: string; text?: string }>
      }
      const text = result.content?.find((part) => part.type === 'text')?.text
      if (result.isError) throw new Error(text ?? `${name} failed`)
      if (result.structuredContent !== undefined)
        return result.structuredContent
      try {
        return text ? JSON.parse(text) : {}
      } catch {
        return { text }
      }
    },
    close: () => client.close(),
  }
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
const str = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null

type Binding = {
  session: T3Session
  threadId: string
  runId: string | null
  stop: () => void
}
/** T3 delegations launched by this daemon process, by Execution id. */
const bindings = new Map<string, Binding>()

export type T3Timing = {
  /** Per `t3_thread_wait` call; T3 allows at most 10 minutes. */
  waitMs: number
  heartbeatMs: number
}
export const T3_TIMING: T3Timing = { waitMs: 600_000, heartbeatMs: 60_000 }

export type StartT3Options = {
  executionId: string
  organizationId: string
  projects: ProjectsClient
  homeDir: string
  environmentUrl: string
  prompt: string
  providerInstanceId?: string
  model?: string
  workspaceStrategy?: 'worktree' | 'existing_worktree' | 'root'
  parentExecutionId?: string | null
  connector?: T3Connector
  timing?: T3Timing
  now?: () => number
  log?: (message: string) => void
}

export type StartT3Result =
  | { ok: true; threadId: string; runId: string | null }
  | { ok: false; code?: string; error: string; endReason: AgentEndReason }

/**
 * Launches the delegation as a T3 thread and observes it. Never starts a
 * local process: T3 owns the thread, 876 only binds, watches and cancels.
 */
export async function startT3Delegation(
  options: StartT3Options
): Promise<StartT3Result> {
  const { executionId, organizationId, projects } = options
  const url = normalizeT3Url(options.environmentUrl)
  const token = await readT3Token(
    options.homeDir,
    url,
    Math.floor((options.now?.() ?? Date.now()) / 1000)
  )
  if (!token)
    return {
      ok: false,
      code: T3_NOT_CONNECTED_CODE,
      error: t3NotConnectedMessage(url),
      endReason: 'auth',
    }

  let session: T3Session
  let launched: Record<string, unknown>
  try {
    session = await (options.connector ?? connectT3Mcp)(url, token)
    launched = record(
      await session.callTool('t3_thread_launch', {
        message: options.prompt,
        workspaceStrategy: options.workspaceStrategy ?? 'existing_worktree',
        ...(options.providerInstanceId
          ? { providerInstanceId: options.providerInstanceId }
          : {}),
        ...(options.model ? { model: options.model } : {}),
      })
    )
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    // An expired or revoked token surfaces as a 401 from the transport.
    const unauthorized = /\b401\b|unauthori[sz]ed/i.test(detail)
    return {
      ok: false,
      ...(unauthorized ? { code: T3_NOT_CONNECTED_CODE } : {}),
      error: unauthorized
        ? t3NotConnectedMessage(url)
        : `T3 Code at ${url} did not start the thread: ${detail}`,
      endReason: unauthorized ? 'auth' : 'crashed',
    }
  }
  const threadId = str(launched.threadId)
  const runId = str(launched.runId)
  if (!threadId) {
    await session.close().catch(() => {})
    return {
      ok: false,
      error: `T3 Code at ${url} returned no threadId.`,
      endReason: 'crashed',
    }
  }

  const parent = options.parentExecutionId
    ? { parentExecutionId: options.parentExecutionId }
    : {}
  await projects.delivery.delegation.bind(organizationId, executionId, {
    ...parent,
    provider: 't3',
    authority: 'external',
    threadRef: threadId,
    runRef: runId,
    model: options.model ?? null,
    metadata: { environmentUrl: url },
  })
  await projects.delivery.delegation.runtimeUpdate(
    organizationId,
    executionId,
    { ...parent, runtimeStatus: 'running', status: 'running' }
  )

  const timing = options.timing ?? T3_TIMING
  let stopped = false
  const heartbeat = setInterval(() => {
    void projects.delivery.delegation
      .runtimeUpdate(organizationId, executionId, {
        ...parent,
        heartbeat: true,
      })
      .catch(() => {})
  }, timing.heartbeatMs)
  heartbeat.unref?.()
  const stop = () => {
    stopped = true
    clearInterval(heartbeat)
  }
  bindings.set(executionId, { session, threadId, runId, stop })
  void observe(
    options,
    session,
    threadId,
    runId,
    timing,
    () => stopped
  ).finally(() => {
    stop()
    bindings.delete(executionId)
    void session.close().catch(() => {})
  })
  return { ok: true, threadId, runId }
}

async function observe(
  options: StartT3Options,
  session: T3Session,
  threadId: string,
  runId: string | null,
  timing: T3Timing,
  isStopped: () => boolean
): Promise<void> {
  const { executionId, organizationId, projects } = options
  const parent = options.parentExecutionId
    ? { parentExecutionId: options.parentExecutionId }
    : {}
  let failures = 0
  while (!isStopped()) {
    let status: string
    try {
      const waited = record(
        await session.callTool('t3_thread_wait', {
          threadId,
          ...(runId ? { runId } : {}),
          timeoutMs: timing.waitMs,
        })
      )
      status = str(waited.status) ?? 'running'
      failures = 0
    } catch (error) {
      // Transient T3 errors keep the loop alive; the server's own heartbeat
      // staleness reconciles a delegation we can no longer observe.
      if (++failures >= 5) {
        options.log?.(
          `t3 wait for ${executionId} gave up: ${error instanceof Error ? error.message : String(error)}`
        )
        await projects.delivery.delegation
          .runtimeUpdate(organizationId, executionId, {
            ...parent,
            runtimeStatus: 'lost',
            endReason: 'lost',
            endDetail: 'T3 Code stopped answering.',
          })
          .catch(() => {})
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 1000 * failures))
      continue
    }

    const endReason = t3EndReason(status)
    const activity = record(
      await session
        .callTool('t3_thread_read', { threadId, view: 'activity' })
        .catch(() => ({}))
    )
    const items = Array.isArray(activity.items)
      ? activity.items.map(record)
      : []
    const last = items.at(-1)
    const pending = items.filter(
      (item) => item.type === 'user_input_request' && item.status === 'pending'
    )
    const metadata = {
      t3Status: status,
      ...(last
        ? {
            lastActivityAt: last.updatedAt ?? null,
            lastActivity: str(last.title),
          }
        : {}),
      pendingQuestions: pending.length,
    }
    if (endReason) {
      await projects.delivery.delegation.runtimeUpdate(
        organizationId,
        executionId,
        {
          ...parent,
          runtimeStatus: 'exited',
          endReason,
          status:
            endReason === 'completed'
              ? 'completed'
              : endReason === 'canceled'
                ? 'canceled'
                : 'failed',
          metadata,
        }
      )
      return
    }
    if (ACTIVE_STATUSES.has(status))
      await projects.delivery.delegation
        .runtimeUpdate(organizationId, executionId, {
          ...parent,
          heartbeat: true,
          metadata,
        })
        .catch(() => {})
  }
}

/** Cancels a T3-backed delegation; false when this daemon does not own one. */
export async function cancelT3Delegation(
  executionId: string
): Promise<boolean> {
  const binding = bindings.get(executionId)
  if (!binding) return false
  await binding.session.callTool('t3_thread_interrupt', {
    threadId: binding.threadId,
    ...(binding.runId ? { runId: binding.runId } : {}),
  })
  return true
}
