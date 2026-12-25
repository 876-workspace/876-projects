import { AsyncLocalStorage } from 'node:async_hooks'
import { homedir } from 'node:os'
import {
  harnessFromEnv,
  findHarnessPid,
  readPidEntry,
  type PidEntry,
  type ProcessIO,
} from '@876/projects/agent-lineage'
import { nativeSessionIdFromEnv } from '@876/projects/agent-session-state'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { harnessRefKey } from '@876/projects/agent-lineage'
import { defaultProcessIO } from './client-identity.js'
import type { Config } from './config.js'

export type ClientInfo = {
  name: string
  version?: string
}

type SessionScope = {
  /** The request thread, or the conversation this request resolved to. */
  nativeId?: string
  organizationId?: string
  fromRequest: boolean
  resolved?: boolean
}
const sessionScope = new AsyncLocalStorage<SessionScope>()
const requestClientInfoStorage = new AsyncLocalStorage<ClientInfo | null>()

function clientInfoFromExtra(extra: unknown): ClientInfo | null {
  if (!extra || typeof extra !== 'object' || !('mcpReq' in extra)) return null
  const request = extra.mcpReq
  if (!request || typeof request !== 'object' || !('envelope' in request))
    return null
  const envelope = request.envelope
  if (!envelope || typeof envelope !== 'object') return null
  const info = (envelope as Record<string, unknown>)[
    'io.modelcontextprotocol/clientInfo'
  ]
  if (!info || typeof info !== 'object') return null
  const name =
    'name' in info && typeof info.name === 'string' ? info.name.trim() : ''
  if (!name) return null
  const version =
    'version' in info && typeof info.version === 'string'
      ? info.version.trim() || undefined
      : undefined
  return version ? { name, version } : { name }
}

/** Per-request client info supplied by modern MCP transport envelopes. */
export function requestClientInfo(): ClientInfo | undefined {
  return requestClientInfoStorage.getStore() ?? undefined
}

/** Transport identity is supplied by the MCP host, never tool arguments. */
export function withWorkSession<T>(
  extra: unknown,
  callback: () => T,
  organizationId?: string
): T {
  const request =
    extra && typeof extra === 'object' && 'mcpReq' in extra
      ? extra.mcpReq
      : null
  const meta =
    request && typeof request === 'object' && '_meta' in request
      ? request._meta
      : null
  const threadId =
    meta && typeof meta === 'object' && 'threadId' in meta
      ? meta.threadId
      : null
  // Codex app-server shares MCP processes across threads. Its per-request
  // identity must take precedence over process-wide environment defaults.
  const requestThread = typeof threadId === 'string' ? threadId.trim() : ''
  const clientInfo = clientInfoFromExtra(extra)
  const run = () =>
    clientInfo ? requestClientInfoStorage.run(clientInfo, callback) : callback()
  const outer = sessionScope.getStore()
  const inherited = !requestThread && outer?.resolved ? outer : undefined
  // A nested call that brings no identity keeps the one around it.
  if (outer && !requestThread && !nativeSessionIdFromEnv()) return run()
  return sessionScope.run(
    {
      nativeId: requestThread || inherited?.nativeId,
      organizationId,
      fromRequest: !!requestThread,
      resolved: !!inherited,
    },
    run
  )
}

export const hasRequestThread = () =>
  sessionScope.getStore()?.fromRequest === true

export function nativeWorkSessionKey(
  env: NodeJS.ProcessEnv = process.env
): string | null {
  return (
    sessionScope.getStore()?.nativeId ??
    pidEntryNativeId ??
    nativeSessionIdFromEnv(env)
  )
}

/** Process inspection behind the pid entry lookup; tests replace it. */
export type NativeSessionHost = {
  homeDir?: string
  io?: ProcessIO
  startPid?: number
}

export type NativeSessionReading = {
  /** True when the conversation differs from the one used until now. */
  changed: boolean
  nativeId: string | null
  /** The valid pid entry of the Claude Code ancestor, when there is one. */
  entry: PidEntry | null
  homeDir: string
  organizationId: string
}

type NativeSessionListener = (
  reading: NativeSessionReading
) => void | Promise<void>

const nativeSessionListeners = new Set<NativeSessionListener>()
let nativeSessionHost: NativeSessionHost = {}
let initializedClientName: string | undefined
let claudePid: number | null = null
/** Set while the pid entry names another conversation than the environment. */
let pidEntryNativeId: string | null = null
let refreshQueue: Promise<unknown> = Promise.resolve()

export function onNativeSessionReading(listener: NativeSessionListener) {
  nativeSessionListeners.add(listener)
}

/** Replace the process inspection and forget everything read so far. */
export function resetNativeSession(host: NativeSessionHost = {}) {
  nativeSessionHost = host
  initializedClientName = undefined
  claudePid = null
  pidEntryNativeId = null
}

export const nativeSessionHostIO = () => nativeSessionHost.io

export const isPidEntryNativeId = (nativeId: string) =>
  !hasRequestThread() && nativeId === pidEntryNativeId

/** The client named at initialize, for requests without their own envelope. */
export function setInitializedClientName(name: string | undefined) {
  initializedClientName = name
}

function followsPidEntry(config: Config, env: NodeJS.ProcessEnv): boolean {
  if (hasRequestThread() || config.principal) return false
  if (
    env.PROJECTS_EXECUTION_ID?.trim() ||
    env.PROJECTS_CALLER_EXECUTION_ID?.trim() ||
    env.PROJECTS_DELEGATION_TOKEN?.trim()
  )
    return false
  if (env.CODEX_THREAD_ID || env.CODEX_SESSION_ID) return false
  if (
    env.MUSE_SESSION_ID &&
    !env.CLAUDE_SESSION_ID &&
    !env.CLAUDE_CODE_SESSION_ID
  )
    return false
  const client = requestClientInfo()?.name ?? initializedClientName
  return (
    (client ? harnessRefKey(client) : harnessFromEnv(env)) === 'claude-code'
  )
}

async function readClaudePidEntry(homeDir: string): Promise<PidEntry | null> {
  const { io = defaultProcessIO, startPid = process.ppid } = nativeSessionHost
  try {
    claudePid ??= await findHarnessPid('claude-code', startPid, io)
    if (!claudePid) return null
    const entry = await readPidEntry(homeDir, claudePid, io)
    // An entry written without a conversation id holds the execution id.
    return entry?.harness === 'claude-code' &&
      entry.nativeSessionId &&
      !entry.nativeSessionId.startsWith('agex_')
      ? entry
      : null
  } catch {
    return null
  }
}

/**
 * Claude Code can clear or resume a conversation without restarting this
 * process, so the environment keeps the first id. The SessionStart hook
 * records the current one in the pid entry; read it for this request.
 */
export async function refreshNativeSession(
  config: Config,
  env: NodeJS.ProcessEnv = process.env
): Promise<void> {
  const scope = sessionScope.getStore()
  if (scope?.resolved || !followsPidEntry(config, env)) return
  // One reading at a time, so a slower older read never undoes a newer one.
  const reading = refreshQueue.then(async () => {
    const homeDir = nativeSessionHost.homeDir ?? homedir()
    const entry = await readClaudePidEntry(homeDir)
    const envId = nativeSessionIdFromEnv(env)
    const previous = pidEntryNativeId ?? envId
    const nativeId = entry?.nativeSessionId ?? envId
    pidEntryNativeId = nativeId !== envId ? nativeId : null
    for (const listener of nativeSessionListeners)
      await listener({
        // Gaining a first id replaces no conversation.
        changed: previous !== null && nativeId !== previous,
        nativeId,
        entry,
        homeDir,
        organizationId: config.organizationId,
      })
    return nativeId
  })
  refreshQueue = reading.catch(() => undefined)
  const nativeId = await reading.catch(() => undefined)
  if (scope && nativeId !== undefined) {
    scope.nativeId = nativeId ?? undefined
    scope.resolved = true
  }
}

/** `withWorkSession` for a tool call: resolves the conversation first. */
export function withLiveWorkSession<T>(
  extra: unknown,
  callback: () => Promise<T>,
  config: Config
): Promise<T> {
  return withWorkSession(
    extra,
    async () => {
      await refreshNativeSession(config)
      return callback()
    },
    config.organizationId
  )
}

export function guidanceSessionKey(): string | null {
  const nativeId = nativeWorkSessionKey()
  return nativeId
    ? `${sessionScope.getStore()?.organizationId ?? 'local'}:${nativeId}`
    : null
}

export async function resolveWorkSession(
  client: ProjectsOperatorClient,
  config: Config,
  projectId: string
) {
  const nativeId = nativeWorkSessionKey()
  if (!nativeId)
    return {
      data: null,
      error: {
        code: 'projects/authorization-context-unavailable',
        message:
          'No native harness session identity is available for work authorization. Configure the MCP host to provide the current native session ID as CLAUDE_SESSION_ID, CLAUDE_CODE_SESSION_ID, CODEX_THREAD_ID, CODEX_SESSION_ID, or MUSE_SESSION_ID (Codex may instead supply request metadata threadId), then record explicit Issue authorization before retrying. An MCP agent session alone does not bind work authorization.',
      },
    }
  const result = await client.delivery.sessions.createOrResume(
    config.organizationId,
    {
      projectId,
      sourceRef: `work-authorization:${nativeId}:${projectId}`,
      externalSessionId: nativeId,
      clientName: '876-projects-mcp',
      userId: config.defaultUserId ?? null,
    }
  )
  return result
}
