import { createRetryAfterFetch } from '../daemon/retry-after.js'
import {
  createProjectsClient,
  createProjectsServiceCredential,
  readFleetDigest,
  type FleetDigest,
} from '@876/projects'
import type { AgentActivityInput } from '@876/projects/agent-activity'
import type { ExecutionNotice } from '@876/projects/notices'
import type { AgentEndReason } from '@876/projects/agent-end-reason'
import type { AgentSessionParentInput } from '@876/projects'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'

import type { Credentials } from './credentials.js'
import { cachedRead, dropCached, writeCached } from '../local-cache.js'
import { readSessionState, type AgentSessionState } from '../session-state.js'
import {
  flushSessionUpdate,
  isRefusedSessionUpdate,
  queueSessionUpdate,
  SessionUpdateRefusedError,
} from '../session-updates.js'
import { cliClientIdentity } from '../version.js'
import {
  createFileServiceTokenStore,
  retryRejectedServiceToken,
} from './service-token-store.js'

export interface HookIdentity {
  harness?: string
  harnessVersion?: string
  model?: string
  reasoningEffort?: string
  role?: string
  source: 'observed'
}
export interface HookTask {
  title: string
  status: 'pending' | 'in_progress' | 'done' | 'skipped'
}
export interface HookEndInput {
  outcome: 'completed' | 'failed' | 'cancelled'
  summary: string
  endReason?: AgentEndReason
  endDetail?: string
}
export interface HookSessionApi {
  /** True when `update` combines and times sends itself, so callers must not drop any. */
  readonly coalesces?: boolean
  inspectIdentity?(id: string): Promise<{ nativeRef: string | null; model: string | null; effort: string | null }>
  connected(id: string): Promise<void>
  recover(id: string, cwd: string): Promise<void>
  start(input: {
    title: string
    plan?: string[]
    stage?: 'planning' | 'implementing'
    projectId?: string
    projectKey?: string
    parent?: AgentSessionParentInput
    nativeRef?: string
    briefId?: string
    unplanned?: boolean
    identity?: HookIdentity
    threadRef?: string
    runRef?: string
    t3Thread?: boolean
    machineId?: string
    pid?: number
    pidStartTime?: string
  }): Promise<{ id: string }>
  update(
    id: string,
    input: {
      title?: string
      tasks?: HookTask[]
      identity?: HookIdentity
      identityNativeRef?: string
      identityNativePid?: number
      note?: string
      activity?: AgentActivityInput
    }
  ): Promise<void>
  /** Open worker children of a parent session, with start time (ms). */
  listWorkers(
    parentId: string
  ): Promise<{ id: string; startedAt: number; briefTitle?: string }[]>
  /** Unseen notices for an execution, oldest first (the API fallback to the daemon). */
  unseenNotices(id: string, timeoutMs: number): Promise<ExecutionNotice[]>
  /** Marks notices seen; returns the ids the API confirmed. */
  markNoticesSeen(
    id: string,
    ids: string[],
    timeoutMs: number
  ): Promise<string[]>
  /** The fleet digest as this caller may see it; null when the server cannot be read. */
  fleetDigest?(executionId: string | null): Promise<FleetDigest | null>
  /** Returns false when the session is already ended (or unknown). */
  isOpen(id: string): Promise<boolean>
  end(id: string, input: HookEndInput): Promise<void>
}

const REQUEST_TIMEOUT_MS = 3000
/** Starting a root session also creates its Issue and Run, which can take several seconds. */
const START_TIMEOUT_MS = 8000

/** How long hooks trust what another hook read about a session. */
export const SESSION_VIEW_TTL_MS = 60_000
/** A sub-agent burst shares one read of its parent's children. */
const WORKERS_VIEW_TTL_MS = 2_000
/** An ended session never reopens. */
const ENDED_VIEW_TTL_MS = 24 * 60 * 60_000

/** What hooks need to know about a session, and all that is kept on disk. */
type SessionView = {
  found: boolean
  open: boolean
  parentId: string | null
  hasReport: boolean
  nativeRef: string | null
  model: string | null
  effort: string | null
  workers: { id: string; startedAt: number; briefTitle?: string }[]
}

const MISSING_SESSION: SessionView = {
  found: false,
  open: false,
  parentId: null,
  hasReport: false,
  nativeRef: null,
  model: null,
  effort: null,
  workers: [],
}

function sessionView(id: string, session: AgentSessionState): SessionView {
  return {
    found: true,
    open: session.endedAt == null && session.state !== 'ended',
    parentId: session.parentId ?? null,
    hasReport: Boolean(session.report),
    nativeRef: session.nativeRef ?? null,
    model: session.identity?.model?.value ?? null,
    effort: session.identity?.reasoningEffort?.value ?? null,
    workers: (session.children ?? [])
      .filter(
        (child) =>
          child.parentId === id &&
          child.state !== 'ended' &&
          child.endedAt == null &&
          child.identity.role === 'worker'
      )
      .map((child) => ({
        id: child.id,
        startedAt: Date.parse(child.startedAt),
        briefTitle: child.assignment?.brief?.title,
      })),
  }
}

/** Constructs the Projects SDK client for one organization + credential. */
export interface HookClientConfig {
  projectsApiUrl: string
  organizationId: string
  credential: ServiceCredential
}

/** Harness hooks use the same Projects SDK as the web and MCP adapters. */
export function createHookClient(
  config: HookClientConfig,
  fetchImpl: typeof fetch = createRetryAfterFetch(),
  /**
   * The machine's shared files. With them, reads are shared between hook
   * processes and updates are combined; without them every call goes out.
   */
  local?: { homeDir: string; selfFlush?: boolean }
): HookSessionApi {
  const projectsFor = (id?: string) =>
    createProjectsClient({
      baseUrl: config.projectsApiUrl,
      credential: config.credential,
      fetch: fetchImpl,
      agentSessionId: id,
      client: cliClientIdentity(),
    })
  const projects = projectsFor()
  const org = config.organizationId
  const options = (ms = REQUEST_TIMEOUT_MS) => ({
    signal: AbortSignal.timeout(ms),
  })
  function unwrap<T>(result: {
    data: T | null
    error: { message: string } | null
  }): T {
    if (result.error || result.data === null)
      throw new Error(result.error?.message ?? 'Projects returned no data')
    return result.data
  }
  const viewName = (id: string) =>
    `session:${config.projectsApiUrl}:${org}:${id}`
  const fetchView = async (id: string): Promise<SessionView> => {
    const result = await readSessionState(
      projects.agentSessions,
      org,
      id,
      options()
    )
    if (result.error) {
      if (result.error.code === 'agent-sessions/not-found')
        return MISSING_SESSION
      throw new Error(result.error.message)
    }
    return sessionView(id, unwrap(result))
  }
  const view = (id: string, maxAgeMs = SESSION_VIEW_TTL_MS) =>
    local
      ? cachedRead<SessionView>({
          homeDir: local.homeDir,
          name: viewName(id),
          ttlMs: (value) => (value.open ? maxAgeMs : ENDED_VIEW_TTL_MS),
          read: () => fetchView(id),
        })
      : fetchView(id)
  /** Before a change: a process killed midway leaves no old answer behind. */
  const forget = async (id: string) => {
    if (local)
      await dropCached(local.homeDir, viewName(id)).catch(() => undefined)
  }
  const remember = async (id: string, value: SessionView) => {
    if (local)
      await writeCached(local.homeDir, viewName(id), value).catch(
        () => undefined
      )
  }
  const sendUpdate = async (
    id: string,
    input: Parameters<typeof projects.agentSessions.update>[2]
  ) => {
    await forget(id)
    const result = await projectsFor(id).agentSessions.update(
      org,
      id,
      input,
      options()
    )
    if (result.error && isRefusedSessionUpdate(result.error.code))
      throw new SessionUpdateRefusedError(result.error.message)
    const session = unwrap(result)
    if (session.identity && session.children)
      await remember(id, sessionView(id, session))
  }
  return {
    coalesces: Boolean(local),
    async inspectIdentity(id) {
      const session = await view(id)
      if (!session.found) throw new Error('Agent session not found')
      return {
        nativeRef: session.nativeRef,
        model: session.model,
        effort: session.effort,
      }
    },
    async connected(id) {
      unwrap(
        await projectsFor(id).delivery.delegation.runtimeUpdate(
          org,
          id,
          { runtimeStatus: 'connected' },
          options()
        )
      )
    },
    async recover(id, cwd) {
      // Read fresh: the worker may have filed its report a moment ago.
      const session = await view(id, 0)
      if (!session.parentId || session.hasReport) return
      let diffStat = ''
      try {
        diffStat = (
          await promisify(execFile)('git', ['diff', '--stat'], {
            cwd,
            timeout: 500,
            maxBuffer: 65536,
          })
        ).stdout.trim()
      } catch {
        /* A non-git cwd has no diff. */
      }
      unwrap(
        await projectsFor(id).delivery.executions.reports.create(
          org,
          id,
          {
            kind: 'recovery',
            sourceRef: `hook:recovery:${id}`,
            status: 'partial',
            title:
              'Recovery report (synthetic): session ended without a report',
            bodyMarkdown: `This report was written by 876 because the worker's session ended without one. It records what 876 observed; it is not the worker's account.\n\n## Exit\n- Cause: unknown (the session ended; 876 did not watch the process)\n\n## Changes\n${diffStat || 'No changes in the working tree.'}\nThis includes any changes that existed before the worker started.\n\n## Checks\nNo checks were observed by 876. Treat every test, build or lint result as unverified until you run it.\n\n## Next action\nReview the diff, then accept it after your own verification, finish it yourself, or re-delegate the same Brief with a continuationNote naming what is left.`,
          },
          options()
        )
      )
    },
    async start(input) {
      const parentId =
        input.parent && 'sessionId' in input.parent
          ? input.parent.sessionId
          : undefined
      if (parentId) await forget(parentId)
      const data = unwrap(
        await projects.agentSessions.start(
          org,
          input,
          options(START_TIMEOUT_MS)
        )
      )
      return { id: data.session.id }
    },
    async update(id, input) {
      if (!local) return sendUpdate(id, input)
      await queueSessionUpdate(
        {
          homeDir: local.homeDir,
          organizationId: org,
          selfFlush: local.selfFlush,
        },
        id,
        input,
        sendUpdate
      )
    },
    async listWorkers(parentId) {
      return (await view(parentId, WORKERS_VIEW_TTL_MS)).workers
    },
    async unseenNotices(id, timeoutMs) {
      return unwrap(
        await projectsFor(id).delivery.executions.notices.list(org, id, {
          unseen: true,
          limit: 20,
          signal: AbortSignal.timeout(timeoutMs),
        })
      ).data
    },
    async markNoticesSeen(id, ids, timeoutMs) {
      return unwrap(
        await projectsFor(id).delivery.executions.notices.seen(
          org,
          id,
          { ids },
          { signal: AbortSignal.timeout(timeoutMs) }
        )
      ).seen
    },
    async fleetDigest(executionId) {
      return readFleetDigest(projects, org, { executionId })
    },
    async isOpen(id) {
      return (await view(id)).open
    },
    async end(id, input) {
      // The last held plan or activity goes out before the session closes.
      if (local)
        await flushSessionUpdate(local.homeDir, id, sendUpdate).catch(
          () => undefined
        )
      await forget(id)
      unwrap(await projectsFor(id).agentSessions.end(org, id, input, options()))
      await remember(id, { ...MISSING_SESSION, found: true })
    },
  }
}

export type HookDelegationCredentials = {
  projectsApiUrl: string
  organizationId: string
  delegationToken: string
}

/** Builds a hook client from a legacy API key or a delegation token. */
export function createHookSessionApi(
  credentials: Credentials | HookDelegationCredentials,
  fetchImpl: typeof fetch = createRetryAfterFetch(),
  /**
   * When set, issued service tokens, session reads and pending updates are
   * shared across hook processes.
   */
  homeDir?: string
): HookSessionApi {
  const credential: ServiceCredential =
    'delegationToken' in credentials
      ? {
          headersFor: async () => ({
            data: { authorization: `Bearer ${credentials.delegationToken}` },
            error: null,
          }),
        }
      : createProjectsServiceCredential({
          secretKey: credentials.apiKey,
          baseUrl: credentials.projectsApiUrl,
          fetch: fetchImpl,
          tokenStore:
            homeDir === undefined
              ? undefined
              : createFileServiceTokenStore({
                  homeDir,
                  baseUrl: credentials.projectsApiUrl,
                  secretKey: credentials.apiKey,
                }),
        })
  return createHookClient(
    {
      projectsApiUrl: credentials.projectsApiUrl,
      organizationId: credentials.organizationId,
      credential,
    },
    retryRejectedServiceToken(credential, fetchImpl),
    homeDir === undefined
      ? undefined
      : { homeDir, selfFlush: 'delegationToken' in credentials }
  )
}
