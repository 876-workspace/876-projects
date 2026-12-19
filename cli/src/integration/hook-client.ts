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

/** Constructs the Projects SDK client for one organization + credential. */
export interface HookClientConfig {
  projectsApiUrl: string
  organizationId: string
  credential: ServiceCredential
}

/** Harness hooks use the same Projects SDK as the web and MCP adapters. */
export function createHookClient(
  config: HookClientConfig,
  fetchImpl: typeof fetch = createRetryAfterFetch()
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
  return {
    async inspectIdentity(id) {
      const session = unwrap(
        await projectsFor(id).agentSessions.retrieve(org, id, options())
      )
      return {
        nativeRef: session.nativeRef ?? null,
        model: session.identity.model.value ?? null,
        effort: session.identity.reasoningEffort.value ?? null,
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
      const session = unwrap(
        await projects.agentSessions.retrieve(org, id, options())
      )
      if (!session.parentId || session.report) return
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
      unwrap(
        await projectsFor(id).agentSessions.update(org, id, input, options())
      )
    },
    async listWorkers(parentId) {
      const parent = unwrap(
        await projects.agentSessions.retrieve(org, parentId, options())
      )
      return (parent.children ?? [])
        .filter(
          (c) =>
            c.parentId === parentId &&
            c.state !== 'ended' &&
            c.endedAt == null &&
            c.identity.role === 'worker'
        )
        .map((c) => ({
          id: c.id,
          startedAt: Date.parse(c.startedAt),
          briefTitle: c.assignment?.brief?.title,
        }))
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
      const result = await projects.agentSessions.retrieve(org, id, options())
      if (result.error) {
        if (result.error.code === 'agent-sessions/not-found') return false
        throw new Error(result.error.message)
      }
      return result.data.endedAt == null && result.data.state !== 'ended'
    },
    async end(id, input) {
      unwrap(await projectsFor(id).agentSessions.end(org, id, input, options()))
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
  /** When set, issued service tokens persist across hook processes. */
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
    retryRejectedServiceToken(credential, fetchImpl)
  )
}
