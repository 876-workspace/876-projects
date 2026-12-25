import type { AgentTypeDefinition } from '@876/projects/agent-types'
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client'

import type { Brief, ProjectsClient } from '@876/projects'
import type { AgentEndReason } from '@876/projects/agent-end-reason'
import type { FeaturePolicy } from '@876/projects/agent-features'
import type {
  RuntimeEventIngest,
  RuntimeEventKind,
} from '@876/projects/runtime/envelope'

import {
  prepareObserverRegistration,
  type LaunchProjectsClient,
} from '../../projects.js'
import {
  accessWarnings,
  resolveLaunchCapabilities,
  resolveLaunchRouteAccess,
} from '../launch/access.js'
import { issueLaunchToken } from '../launch/token.js'
import {
  buildLaunchPreamble,
  guardWorkerPrompt,
} from '../launch/worker-prompt.js'
import { buildWorkerEnv } from '../launch/worker-env.js'
import type { InstallRoute } from '../launch-target.js'
import { readMachineId } from '../machine.js'
import {
  listT3Environments,
  normalizeT3Url,
  readT3Token,
} from './t3-credentials.js'
import { createT3VersionGuard, normalizeT3Version } from './t3-probe.js'

/** T3 thread statuses that mean the run is still going. */
const ACTIVE_STATUSES = new Set([
  'idle',
  'preparing',
  'queued',
  'starting',
  'running',
  'waiting',
])

/** Terminal T3 statuses → 876 end reason. */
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
  serverVersion?: string | null
  /** The server's t3_thread_launch takes an `env` object for the worker. */
  launchAcceptsEnv?: boolean
}

/** The part of the worker environment T3 receives: the Projects variables only. */
export function t3WorkerEnv(
  env: Record<string, string>
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter(([key]) => key.startsWith('PROJECTS_'))
  )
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
  const serverVersion = client.getServerVersion()?.version ?? null
  const tools = await client.listTools().catch(() => ({ tools: [] }))
  const launchTool = tools.tools.find(
    (tool) => tool.name === 't3_thread_launch'
  )
  const launchAcceptsEnv = Boolean(
    (launchTool?.inputSchema?.properties as Record<string, unknown> | undefined)
      ?.env
  )
  return {
    serverVersion,
    launchAcceptsEnv,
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

const SAFE_TOOL_NAME = /^[A-Za-z0-9_.:-]{1,64}$/
const RUNNING_STATUSES = new Set(['preparing', 'queued', 'starting', 'running'])
const IDLE_STATUSES = new Set(['idle', 'waiting'])
let activeServerVersionLog: ((message: string) => void) | undefined
const serverVersionGuard = createT3VersionGuard((message) =>
  activeServerVersionLog?.(message)
)

function checkT3ServerVersion(
  version: string | null | undefined,
  log?: (message: string) => void
): string | null {
  activeServerVersionLog = log
  try {
    return serverVersionGuard.check(version)
  } finally {
    activeServerVersionLog = undefined
  }
}

function normalizeT3HarnessKey(harness?: string): string {
  switch (harness) {
    case 'codex':
      return 'codex-cli'
    case 'claude':
      return 'claude-code'
    case 'muse':
      return 'muse-code'
    default:
      return harness && harness.trim() ? harness.trim() : 't3'
  }
}

function parseTimestampSeconds(raw: unknown, fallbackSeconds: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0)
    return raw > 1e11 ? Math.floor(raw / 1000) : Math.floor(raw)
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw)
    if (Number.isFinite(parsed) && parsed > 0) return Math.floor(parsed / 1000)
  }
  return fallbackSeconds
}

function resolveT3ItemKind(
  typeValue: unknown,
  statusValue: unknown
): RuntimeEventKind | null {
  const type = str(typeValue)?.toLowerCase()
  const status = str(statusValue)?.toLowerCase()
  if (!type) return null
  const started =
    !status ||
    status === 'pending' ||
    status === 'running' ||
    status === 'in_progress' ||
    status === 'started'
  const failed =
    status === 'failed' ||
    status === 'error' ||
    status === 'cancelled' ||
    status === 'canceled' ||
    status === 'denied' ||
    status === 'rejected'
  const completed =
    status === 'completed' ||
    status === 'succeeded' ||
    status === 'done' ||
    status === 'approved' ||
    status === 'decided'

  if (type === 'user_input_request' || type === 'approval') {
    if (started) return 'approval.requested'
    if (completed || failed) return 'approval.decided'
    return null
  }
  if (
    type === 'tool_call' ||
    type === 'tool' ||
    type === 'command_execution' ||
    type === 'file_change' ||
    type === 'mcp_tool_call' ||
    type === 'dynamic_tool_call' ||
    type === 'web_search' ||
    type === 'image_view'
  ) {
    if (started) return 'tool.started'
    if (completed) return 'tool.completed'
    if (failed) return 'tool.failed'
    return null
  }
  if (
    type === 'subagent' ||
    type === 'agent' ||
    type.startsWith('subagent.') ||
    type.startsWith('agent.')
  ) {
    if (started) return 'subagent.started'
    if (completed || failed) return 'subagent.completed'
    return null
  }
  if (type === 'compaction' || type === 'context_compaction') {
    if (started) return 'compaction.started'
    if (completed || failed) return 'compaction.completed'
    return null
  }
  if (type === 'model_call' || type === 'llm') {
    if (started) return 'model.started'
    if (completed) return 'model.completed'
    if (failed) return 'model.failed'
    return null
  }
  return null
}

type PersistedT3Binding = {
  environmentUrl: string
  threadId: string
  runId: string | null
}
let bindingsQueue: Promise<void> = Promise.resolve()

function bindingsFilePath(homeDir: string): string {
  return join(homeDir, '.876', 'daemon', 't3-bindings.json')
}

async function readSavedBindings(
  homeDir: string
): Promise<Record<string, PersistedT3Binding>> {
  try {
    const parsed = JSON.parse(
      await readFile(bindingsFilePath(homeDir), 'utf8')
    ) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      return {}
    return parsed as Record<string, PersistedT3Binding>
  } catch {
    return {}
  }
}

async function savePersistedBinding(
  homeDir: string,
  executionId: string,
  binding: PersistedT3Binding
): Promise<void> {
  const next = bindingsQueue.then(async () => {
    const file = bindingsFilePath(homeDir)
    const current = await readSavedBindings(homeDir)
    current[executionId] = binding
    await mkdir(dirname(file), { recursive: true, mode: 0o700 })
    await writeFile(file, JSON.stringify(current, null, 2) + '\n', {
      mode: 0o600,
    })
    await chmod(file, 0o600).catch(() => {})
  })
  bindingsQueue = next.catch(() => {})
  await next
}

async function deletePersistedBinding(
  homeDir: string,
  executionId: string
): Promise<void> {
  const next = bindingsQueue.then(async () => {
    const file = bindingsFilePath(homeDir)
    const current = await readSavedBindings(homeDir)
    if (!(executionId in current)) return
    delete current[executionId]
    await writeFile(file, JSON.stringify(current, null, 2) + '\n', {
      mode: 0o600,
    })
    await chmod(file, 0o600).catch(() => {})
  })
  bindingsQueue = next.catch(() => {})
  await next
}

type Binding = {
  session: T3Session
  threadId: string
  runId: string | null
  stop: () => void
  markAcceptedStop: () => void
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
  launch: LaunchProjectsClient
  homeDir: string
  environmentUrl: string
  brief: Pick<
    Brief,
    'key' | 'title' | 'id' | 'objective' | 'scopePaths' | 'forbiddenPaths'
  > & { bodyMarkdown?: string | null }
  cwd: string
  execution: {
    runId: string
    role?: string | null
    parentExecutionId: string | null
    continuationNote?: string | null
    assignedIssueId?: string | null
    capabilities?: string[]
  }
  route: InstallRoute
  /** The launch's agent type definition. */
  agentType: AgentTypeDefinition
  routeName: string
  initiatingUser?: string | null
  candidates?: readonly { name: string; route: InstallRoute }[]
  env?: Record<string, string | undefined>
  apiBaseUrl?: string
  maxRuntimeMs?: number
  grants?: string[]
  capabilities?: string[]
  allowedFeatures: Parameters<typeof guardWorkerPrompt>[1]
  goal?: FeaturePolicy
  warnings?: string[]
  machineId?: string | null
  harness?: string
  providerInstanceId?: string
  model?: string
  workspaceStrategy?: 'worktree' | 'existing_worktree' | 'root'
  connector?: T3Connector
  timing?: T3Timing
  now?: () => number
  log?: (message: string) => void
}

export type StartT3Result =
  | { ok: true; threadId: string; runId: string | null }
  | { ok: false; code?: string; error: string; endReason: AgentEndReason }

type ObserverContext = {
  launch: LaunchProjectsClient
  credentialId: string
  token: string
  harnessKey: string
  harnessVersion: string | null
  organizationId: string
  threadId: string
  runId: string | null
  nowSeconds: () => number
}

async function emitObserverEvents(
  observer: ObserverContext | null,
  events: RuntimeEventIngest[],
  log?: (message: string) => void
): Promise<void> {
  if (!observer || events.length === 0 || !observer.launch.ingestRuntimeEvents)
    return
  const res = await observer.launch
    .ingestRuntimeEvents(observer.token, events)
    .catch((error) => ({
      data: null,
      error: error instanceof Error ? error.message : String(error),
    }))
  if (res.error) log?.(`t3 runtime event ingest warning: ${res.error}`)
}

function buildT3RuntimeEvent(
  observer: ObserverContext,
  input: {
    sourceEventId: string
    kind: RuntimeEventKind
    occurredAt?: number
    sourceEventName?: string
    nativeItemId?: string | null
    safeAttributes: Record<string, unknown>
  }
): RuntimeEventIngest {
  return {
    sourceEventId: input.sourceEventId.slice(0, 300),
    credentialId: observer.credentialId,
    occurredAt: input.occurredAt ?? observer.nowSeconds(),
    organizationId: observer.organizationId,
    externalSessionId: observer.threadId.slice(0, 300),
    harnessKey: observer.harnessKey,
    ...(observer.harnessVersion
      ? { harnessVersion: observer.harnessVersion.slice(0, 100) }
      : {}),
    source: 't3',
    kind: input.kind,
    ...(input.sourceEventName
      ? { sourceEventName: input.sourceEventName.slice(0, 300) }
      : {}),
    ...(observer.runId ? { turnId: observer.runId.slice(0, 300) } : {}),
    ...(input.nativeItemId
      ? { nativeItemId: input.nativeItemId.slice(0, 300) }
      : {}),
    safeAttributes: input.safeAttributes,
  }
}

/**
 * Launches the delegation as a T3 thread and observes it. Never starts a
 * local process: T3 owns the thread, 876 only binds, watches and cancels.
 */
export async function startT3Delegation(
  options: StartT3Options
): Promise<StartT3Result> {
  const { executionId, organizationId, projects } = options
  const warnings = options.warnings ?? []
  const launch = options.launch
  const granted = await resolveLaunchCapabilities(
    { projects, organizationId },
    options.execution.parentExecutionId ?? executionId,
    options.agentType.authority === 'orchestrator',
    options.grants ?? options.capabilities ?? []
  )
  if (granted.error)
    return {
      ok: false,
      code: 'access-unverified',
      error: granted.error,
      endReason: 'permission-denied',
    }
  const accessed = await resolveLaunchRouteAccess({
    projects,
    organizationId,
    initiatingUser: options.initiatingUser ?? null,
    routeName: options.routeName,
    route: options.route,
    candidates: options.candidates ?? [],
  })
  if (!accessed.ok)
    return {
      ok: false,
      code: accessed.code,
      error: accessed.error,
      endReason: 'permission-denied',
    }
  const { route } = accessed
  warnings.push(...accessWarnings(route, accessed.unverified))

  const maxRuntimeMs = options.maxRuntimeMs ?? route.maxRuntimeMs
  const prompt = (() => {
    const lines = buildLaunchPreamble({
      type: options.agentType,
      brief: options.brief,
      cwd: options.cwd,
      continuationNote: options.execution.continuationNote,
      harness: route.harness,
      goal: options.goal,
    }).split('\n')
    const identity = lines.findIndex((line) => line.startsWith('You are '))
    lines.splice(identity + 1, 0, `876 brief: ${options.brief.id}`)
    return guardWorkerPrompt(
      lines.join('\n'),
      options.allowedFeatures,
      warnings
    )
  })()
  const url = normalizeT3Url(options.environmentUrl)
  const nowSeconds = () => Math.floor((options.now?.() ?? Date.now()) / 1000)
  const token = await readT3Token(options.homeDir, url, nowSeconds())
  if (!token)
    return {
      ok: false,
      code: T3_NOT_CONNECTED_CODE,
      error: t3NotConnectedMessage(url),
      endReason: 'auth',
    }

  // The token is only issued when T3 can hand the worker its environment;
  // otherwise it would be refreshed and never used.
  let revokeLaunch = async () => {}
  let session: T3Session | null = null
  let launched: Record<string, unknown>
  try {
    session = await (options.connector ?? connectT3Mcp)(url, token)
    checkT3ServerVersion(session.serverVersion, options.log)
    let workerEnv: Record<string, string> | null = null
    if (session.launchAcceptsEnv) {
      const issued = await issueLaunchToken({
        launch,
        executionId,
        parentExecutionId: options.execution.parentExecutionId,
        maxRuntimeMs,
        grants: options.grants,
        capabilities:
          granted.capabilities ??
          options.capabilities ??
          options.execution.capabilities,
        warnings,
      })
      if (!issued.ok) {
        await session.close().catch(() => {})
        return {
          ok: false,
          code: 'token-issue-failed',
          error: issued.error,
          endReason: 'crashed',
        }
      }
      const { token: delegationToken, stopRefresh } = issued
      revokeLaunch = async () => {
        await stopRefresh()
        await launch.revokeDelegationToken(delegationToken.id).catch(() => ({}))
      }
      const builtEnv = buildWorkerEnv({
        executionId,
        runId: options.execution.runId,
        briefId: options.brief.id,
        organizationId,
        assignedIssueId: options.execution.assignedIssueId,
        delegationToken: delegationToken.token,
        apiBaseUrl: options.apiBaseUrl,
        cwd: options.cwd,
        route,
        homeDir: options.homeDir,
        env: options.env,
      })
      if (builtEnv.childEnv.error) {
        await session.close().catch(() => {})
        await revokeLaunch()
        return {
          ok: false,
          error: builtEnv.childEnv.error,
          endReason: 'crashed',
        }
      }
      workerEnv = t3WorkerEnv(builtEnv.childEnv.env)
    } else
      warnings.push(
        `T3 Code at ${url} takes no worker environment, so the worker runs under T3's own identity and no delegation token was issued.`
      )
    launched = record(
      await session.callTool('t3_thread_launch', {
        message: prompt,
        workspaceStrategy: options.workspaceStrategy ?? 'existing_worktree',
        ...(options.providerInstanceId
          ? { providerInstanceId: options.providerInstanceId }
          : {}),
        ...(options.model ? { model: options.model } : {}),
        ...(workerEnv ? { env: workerEnv } : {}),
      })
    )
  } catch (error) {
    await session?.close().catch(() => {})
    await revokeLaunch()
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
    await revokeLaunch()
    return {
      ok: false,
      error: `T3 Code at ${url} returned no threadId.`,
      endReason: 'crashed',
    }
  }

  const machineId = options.machineId ?? (await readMachineId(options.homeDir))
  const parent = options.execution.parentExecutionId
    ? { parentExecutionId: options.execution.parentExecutionId }
    : {}
  try {
    await projects.delivery.delegation.bind(organizationId, executionId, {
      ...parent,
      provider: 't3',
      authority: 'external',
      threadRef: threadId,
      runRef: runId,
      ...(machineId ? { machineId } : {}),
      ...(options.harness ? { harness: options.harness } : {}),
      model: options.model ?? null,
      metadata: { environmentUrl: url },
    })
    await projects.delivery.delegation.runtimeUpdate(
      organizationId,
      executionId,
      { ...parent, runtimeStatus: 'running', status: 'running' }
    )
  } catch (error) {
    await revokeLaunch()
    throw error
  }

  let observer: ObserverContext | null = null
  if (
    typeof launch.registerObserver === 'function' &&
    typeof launch.mintObserverCredential === 'function'
  ) {
    const harnessKey = normalizeT3HarnessKey(options.harness)
    const harnessVersion = normalizeT3Version(session.serverVersion)
    const prepared = prepareObserverRegistration({
      executionId,
      adapterInstanceId: executionId,
      externalSessionId: threadId,
      harnessKey,
      ...(harnessVersion ? { harnessVersion } : {}),
      ...(machineId ? { machineId } : {}),
    })
    const registered =
      prepared.error !== null
        ? { data: null as { id: string } | null, error: prepared.error }
        : await launch.registerObserver(prepared.data).catch((error) => ({
            data: null as { id: string } | null,
            error: error instanceof Error ? error.message : String(error),
          }))
    if (registered.error || !registered.data) {
      options.log?.(
        `t3 observer unavailable for ${executionId}: ${registered.error}`
      )
    } else {
      const minted = await launch
        .mintObserverCredential(registered.data.id, {})
        .catch((error) => ({
          data: null as { id: string; token: string; expiresAt: number } | null,
          error: error instanceof Error ? error.message : String(error),
        }))
      if (minted.error || !minted.data) {
        options.log?.(
          `t3 observer credential unavailable for ${executionId}: ${minted.error}`
        )
      } else {
        observer = {
          launch,
          credentialId: minted.data.id,
          token: minted.data.token,
          harnessKey,
          harnessVersion,
          organizationId,
          threadId,
          runId,
          nowSeconds,
        }
        await emitObserverEvents(
          observer,
          [
            buildT3RuntimeEvent(observer, {
              sourceEventId: `t3:${threadId}:session:started`,
              kind: 'session.started',
              sourceEventName: 't3_thread_launch',
              safeAttributes: { provenance: 't3', status: 'running' },
            }),
          ],
          options.log
        )
      }
    }
  }

  const timing = options.timing ?? T3_TIMING
  let stopped = false
  let acceptedStopped = false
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
  const markAcceptedStop = () => {
    acceptedStopped = true
    stop()
  }
  bindings.set(executionId, {
    session,
    threadId,
    runId,
    stop,
    markAcceptedStop,
  })
  await savePersistedBinding(options.homeDir, executionId, {
    environmentUrl: url,
    threadId,
    runId,
  }).catch(() => {})
  void observe(
    options,
    session,
    threadId,
    runId,
    timing,
    observer,
    () => stopped,
    () => acceptedStopped
  ).finally(async () => {
    stop()
    bindings.delete(executionId)
    await deletePersistedBinding(options.homeDir, executionId).catch(() => {})
    await revokeLaunch()
    if (observer)
      await observer.launch
        .revokeObserverCredential(observer.credentialId)
        .catch(() => {})
    await session.close().catch(() => {})
  })
  return { ok: true, threadId, runId }
}

async function observe(
  options: StartT3Options,
  session: T3Session,
  threadId: string,
  runId: string | null,
  timing: T3Timing,
  observer: ObserverContext | null,
  isStopped: () => boolean,
  isAcceptedStop: () => boolean
): Promise<void> {
  const { executionId, organizationId, projects } = options
  const parent = options.execution.parentExecutionId
    ? { parentExecutionId: options.execution.parentExecutionId }
    : {}
  let failures = 0
  let lastStatus: string | null = null
  let turnOpen = false
  let turnSeq = 0
  const seenItems = new Map<string, RuntimeEventKind>()
  while (!isStopped() || isAcceptedStop()) {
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
      if (isStopped()) return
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
      await new Promise((resolveDelay) =>
        setTimeout(resolveDelay, 1000 * failures)
      )
      continue
    }

    const acceptedStop = isAcceptedStop()
    const endReason = acceptedStop ? 'completed' : t3EndReason(status)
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
    if (observer) {
      const batch: RuntimeEventIngest[] = []
      const nowSec = observer.nowSeconds()
      if (status !== lastStatus && !endReason) {
        if (RUNNING_STATUSES.has(status) && !turnOpen) {
          turnOpen = true
          turnSeq += 1
          batch.push(
            buildT3RuntimeEvent(observer, {
              sourceEventId: `t3:${threadId}:turn:${turnSeq}:started`,
              kind: 'turn.started',
              occurredAt: nowSec,
              sourceEventName: 't3_thread_wait',
              safeAttributes: { provenance: 't3', status },
            })
          )
        } else if (IDLE_STATUSES.has(status)) {
          batch.push(
            buildT3RuntimeEvent(observer, {
              sourceEventId: `t3:${threadId}:session:idle:${turnSeq}:${status}`,
              kind: 'session.idle',
              occurredAt: nowSec,
              sourceEventName: 't3_thread_wait',
              safeAttributes: { provenance: 't3', status },
            })
          )
        }
      }
      for (const [index, item] of items.entries()) {
        const nativeId = str(item.itemId) ?? str(item.id)
        const itemKey = nativeId ?? `idx_${index}`
        const itemKind = resolveT3ItemKind(item.type, item.status)
        if (!itemKind || seenItems.get(itemKey) === itemKind) continue
        seenItems.set(itemKey, itemKind)
        const itemType = str(item.type)
        const itemStatus = str(item.status)
        const rawTool = str(item.toolName) ?? str(item.tool) ?? str(item.name)
        const toolName =
          rawTool && SAFE_TOOL_NAME.test(rawTool) ? rawTool : undefined
        batch.push(
          buildT3RuntimeEvent(observer, {
            sourceEventId: `t3:${threadId}:item:${itemKey}:${itemKind}`,
            kind: itemKind,
            occurredAt: parseTimestampSeconds(item.updatedAt, nowSec),
            sourceEventName: 't3_thread_read',
            nativeItemId: nativeId,
            safeAttributes: {
              provenance: 't3',
              ...(itemType ? { itemType } : {}),
              ...(itemStatus ? { itemStatus } : {}),
              ...(toolName ? { toolName } : {}),
            },
          })
        )
      }
      if (endReason) {
        if (turnOpen) {
          turnOpen = false
          batch.push(
            buildT3RuntimeEvent(observer, {
              sourceEventId: `t3:${threadId}:turn:${turnSeq}:${endReason}`,
              kind:
                endReason === 'completed'
                  ? 'turn.completed'
                  : endReason === 'canceled'
                    ? 'turn.cancelled'
                    : 'turn.failed',
              occurredAt: nowSec,
              sourceEventName: 't3_thread_wait',
              safeAttributes: { provenance: 't3', status, endReason },
            })
          )
        }
        batch.push(
          buildT3RuntimeEvent(observer, {
            sourceEventId: `t3:${threadId}:session:ended:${status}`,
            kind: 'session.ended',
            occurredAt: nowSec,
            sourceEventName: 't3_thread_wait',
            safeAttributes: { provenance: 't3', status, endReason },
          })
        )
      }
      lastStatus = status
      await emitObserverEvents(observer, batch, options.log)
    }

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
      if (acceptedStop) {
        await projects.delivery.delegation
          .runtimeUpdate(organizationId, executionId, {
            ...parent,
            runtimeStatus: 'exited',
            endReason: 'completed',
            metadata: { ...metadata, t3Stopped: true },
          })
          .catch(() => {})
        return
      }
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

export type T3CallOptions = {
  homeDir?: string
  connector?: T3Connector
  now?: () => number
  log?: (message: string) => void
}

export type StopT3ThreadOptions = {
  homeDir: string
  threadRef: string
  runRef?: string | null
  environmentUrl?: string | null
  executionId?: string | null
  connector?: T3Connector
  now?: () => number
  log?: (message: string) => void
}

/**
 * Interrupts and requests process stop for a T3 thread (`stop: true`).
 * Reuses an active in-memory session when available; otherwise connects with a
 * stored credential for `environmentUrl` or an unambiguous local credential.
 */
export async function stopT3Thread(
  options: StopT3ThreadOptions
): Promise<boolean> {
  const args: Record<string, unknown> = {
    threadId: options.threadRef,
    ...(options.runRef ? { runId: options.runRef } : {}),
    stop: true,
  }
  if (options.executionId) {
    const owned = bindings.get(options.executionId)
    if (owned && owned.threadId === options.threadRef) {
      owned.markAcceptedStop()
      await owned.session.callTool('t3_thread_interrupt', args)
      return true
    }
  }
  for (const active of bindings.values()) {
    if (active.threadId === options.threadRef) {
      active.markAcceptedStop()
      await active.session.callTool('t3_thread_interrupt', args)
      return true
    }
  }

  const nowSeconds = Math.floor((options.now?.() ?? Date.now()) / 1000)
  let targetUrl = options.environmentUrl
    ? normalizeT3Url(options.environmentUrl)
    : null
  if (!targetUrl) {
    const storedUrls = await listT3Environments(options.homeDir, nowSeconds)
    if (storedUrls.length !== 1) return false
    targetUrl = storedUrls[0]!
  }
  const token = await readT3Token(options.homeDir, targetUrl, nowSeconds)
  if (!token) return false
  const session = await (options.connector ?? connectT3Mcp)(targetUrl, token)
  checkT3ServerVersion(session.serverVersion, options.log)
  try {
    await session.callTool('t3_thread_interrupt', args)
    return true
  } finally {
    await session.close().catch(() => {})
  }
}

/** Cancels a T3-backed delegation; false when no owned or persisted binding exists. */
export async function cancelT3Delegation(
  executionId: string,
  options?: T3CallOptions
): Promise<boolean> {
  const binding = bindings.get(executionId)
  if (binding) {
    await binding.session.callTool('t3_thread_interrupt', {
      threadId: binding.threadId,
      ...(binding.runId ? { runId: binding.runId } : {}),
      stop: true,
    })
    return true
  }
  if (!options?.homeDir) return false
  const saved = (await readSavedBindings(options.homeDir))[executionId]
  if (!saved) return false
  return await stopT3Thread({
    homeDir: options.homeDir,
    threadRef: saved.threadId,
    runRef: saved.runId,
    environmentUrl: saved.environmentUrl,
    connector: options.connector,
    now: options.now,
    log: options.log,
  })
}

/**
 * Matches an active T3 thread by unambiguous workspace/cwd path when `t3_thread_list`
 * is reachable on the single local credentialed T3 environment.
 */
export async function matchT3ThreadByCwd(
  homeDir: string,
  cwd: string,
  options?: {
    connector?: T3Connector
    now?: () => number
    log?: (message: string) => void
  }
): Promise<string | null> {
  if (!cwd) return null
  const nowSeconds = Math.floor((options?.now?.() ?? Date.now()) / 1000)
  const urls = await listT3Environments(homeDir, nowSeconds)
  if (urls.length !== 1) return null
  const token = await readT3Token(homeDir, urls[0]!, nowSeconds)
  if (!token) return null
  let session: T3Session | null = null
  try {
    session = await (options?.connector ?? connectT3Mcp)(urls[0]!, token)
    checkT3ServerVersion(session.serverVersion, options?.log)
    const listed = record(await session.callTool('t3_thread_list', {}))
    const rawThreads = Array.isArray(listed.threads)
      ? listed.threads
      : Array.isArray(listed.items)
        ? listed.items
        : []
    const targetCwd = resolve(cwd)
    const matches: string[] = []
    for (const entry of rawThreads) {
      const item = record(entry)
      const status = str(item.status)
      if (status && !ACTIVE_STATUSES.has(status)) continue
      const threadCwd =
        str(item.worktreePath) ??
        str(item.workspaceRoot) ??
        str(item.cwd) ??
        str(item.workingDirectory) ??
        str(item.path)
      if (!threadCwd || resolve(threadCwd) !== targetCwd) continue
      const threadId = str(item.threadId) ?? str(item.id)
      if (threadId) matches.push(threadId)
    }
    return matches.length === 1 ? matches[0]! : null
  } catch {
    return null
  } finally {
    await session?.close().catch(() => {})
  }
}
