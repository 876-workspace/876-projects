import type { Credentials } from './integration/credentials.js'
import type { AgentSessionOutcome } from '@876/projects/contracts'
import type { AgentActivityInput } from '@876/projects/agent-activity'
import { apiVersion } from './api-version.js'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'
import {
  createProjectsClient,
  createProjectsServiceCredential,
  executionRoleSchema,
  type DispatchItem,
  type DispatchAttempt,
  type DispatchProfile,
} from '@876/projects'

/** Projects SDK adapter for harness launch lifecycle operations. */

export type LaunchProjectsConfig = {
  baseUrl: string
  organizationId: string
  secretKey: string
  delegationToken?: string
  apiUrl: string | undefined
}

export type LaunchExecutionInput = {
  taskId?: string
  issueId?: string
  role: string
  parentExecutionId: string
  harnessKey: string
  briefId?: string
  stepId?: string
  sessionTitle?: string
  harnessSessionId?: string
  rawModelIdentifier?: string
  rawReasoningEffort?: string
  startedAt?: number
}

export type LaunchExecutionUpdate = {
  status: 'running' | 'completed' | 'failed' | 'canceled'
  exitCode?: number | null
  terminationReason?: string | null
  outcome?: AgentSessionOutcome
  finishedAt?: number | null
}

export type LaunchSessionUpdate = {
  activity?: AgentActivityInput
  tasks?: {
    title: string
    status: 'pending' | 'in_progress' | 'done' | 'skipped'
  }[]
}

export type LaunchTokenInput = {
  ttlSeconds?: number
  capabilities?: string[]
  createdByExecutionId?: string
}

export type LaunchResult<T> =
  { data: T; error: null } | { data: null; error: string }

export type LaunchProjectsClient = {
  agentRouting?(): Promise<
    LaunchResult<{
      policy: {
        harnessOrder: string[]
        modelsByHarness: Record<string, string>
      }
      resolvedModels: Record<string, string>
    }>
  >
  dispatchSupervisor?(
    runId: string,
    input: {
      parentExecutionId: string
      leaseId?: string
      leaseSeconds?: number
      release?: boolean
    }
  ): Promise<
    LaunchResult<{
      leaseId: string
      expiresAt: number
      concurrency: number
      profiles: Record<string, string>
    }>
  >
  dispatchConfigure?(
    runId: string,
    input: {
      parentExecutionId: string
      concurrency?: number
      profiles?: Record<string, string>
      policy?: DispatchProfile[]
    }
  ): Promise<
    LaunchResult<{
      concurrency: number
      profiles: Record<string, string>
      policy: DispatchProfile[]
    }>
  >
  dispatchClaim?(
    runId: string,
    input: {
      parentExecutionId: string
      supervisorLeaseId: string
      leaseSeconds?: number
    }
  ): Promise<
    LaunchResult<{
      assignment: { item: DispatchItem; attempt: DispatchAttempt } | null
    }>
  >
  dispatchList?(
    runId: string,
    parentExecutionId: string
  ): Promise<LaunchResult<(DispatchItem & { attempts: DispatchAttempt[] })[]>>
  dispatchHeartbeat?(
    runId: string,
    itemId: string,
    input: {
      parentExecutionId: string
      leaseId: string
      leaseSeconds?: number
      executionId?: string
      briefId?: string
      workerPid?: number
      workerHost?: string
      harness?: string
      modelIdentifier?: string
      baseRevision?: string
    }
  ): Promise<LaunchResult<{ accepted: boolean }>>
  dispatchFinish?(
    runId: string,
    itemId: string,
    input: {
      parentExecutionId: string
      leaseId: string
      executionId?: string
      processResult: 'exited' | 'failed' | 'stalled' | 'canceled'
      summary?: string | null
      resultRevision?: string
    }
  ): Promise<LaunchResult<{ state: string; status: string; summary: string }>>
  continuationBrief?(
    runId: string,
    parentExecutionId: string,
    briefId: string,
    itemId: string,
    attemptNumber: number,
    summary: string
  ): Promise<LaunchResult<{ id: string }>>
  prepareDelegation?(
    runId: string,
    input: {
      parentExecutionId: string
      taskId: string
      briefId: string
      issueId: string
      sourceRef: string
      sessionTitle?: string
      role: string
      harness: string
      model?: string
      requestedHarness?: string
      requestedModel?: string
      effort?: string
      access: 'standard' | 'trusted'
      hostSupportsMcp: boolean
      capabilities?: string[]
    }
  ): Promise<
    LaunchResult<{ executionId: string; claim: string; claimExpiresAt: number }>
  >
  exchangeClaim?(claim: string): Promise<
    LaunchResult<{
      tokenId: string
      token: string
      executionId: string
      runId: string
      expiresAt: number
    }>
  >
  bindRuntime?(
    executionId: string,
    input: {
      parentExecutionId: string
      provider: string
      authority: 'projects'
      harness: string
      model?: string
      reasoningEffort?: string
      accessMode: string
    }
  ): Promise<LaunchResult<{ bound: true }>>
  sessionActivity?(executionId: string): Promise<
    LaunchResult<{
      lastActivityAt: string | null
      state: string
      outcome: string | null
      summary: string | null
    }>
  >
  sessionUpdate?(
    executionId: string,
    input: LaunchSessionUpdate
  ): Promise<unknown>
  apiVersion?(): Promise<string>
  finalReport(
    executionId: string
  ): Promise<LaunchResult<{ result: string; summary?: string | null } | null>>
  createExecution(
    runId: string,
    input: LaunchExecutionInput
  ): Promise<LaunchResult<{ id: string }>>
  updateExecution(
    executionId: string,
    input: LaunchExecutionUpdate
  ): Promise<LaunchResult<{ id: string }>>
  issueDelegationToken(
    executionId: string,
    input: LaunchTokenInput
  ): Promise<LaunchResult<{ id: string; token: string; expiresAt: number }>>
  revokeDelegationToken(tokenId: string): Promise<LaunchResult<boolean>>
  refreshDelegationToken?(
    tokenId: string,
    parentExecutionId: string,
    ttlSeconds: number
  ): Promise<LaunchResult<{ expiresAt: number }>>
  registerObserver(input: {
    executionId?: string
    adapterInstanceId?: string
    projectId?: string | null
    externalSessionId: string
    harnessKey: string
    harnessVersion?: string | null
  }): Promise<LaunchResult<{ id: string }>>
  mintObserverCredential(
    observerId: string,
    input: { ttlSeconds?: number }
  ): Promise<LaunchResult<{ id: string; token: string; expiresAt: number }>>
  revokeObserverCredential(credentialId: string): Promise<LaunchResult<boolean>>
  /** Full URL of the runtime OTLP receiver for this organization. */
  runtimeOtlpEndpoint(): string
}

const BASE_URL_KEYS = [
  'NEXT_PUBLIC_PROJECTS_API_URL',
  'PROJECTS_API_URL',
  'NEXT_PUBLIC_PROJECTS_URL',
  'PROJECTS_URL',
] as const

/**
 * Environment wins only when it names a Projects API URL; otherwise the stored
 * `eight76 login` credentials are used, matching doctor and the MCP. Stray
 * dev variables must never point a launch at a dead localhost.
 */
export function resolveLaunchProjectsConfig(
  env: Record<string, string | undefined> = process.env,
  stored: Pick<
    Credentials,
    'apiKey' | 'apiUrl' | 'projectsApiUrl' | 'organizationId'
  > | null = null
): LaunchResult<LaunchProjectsConfig> {
  const envBaseUrl = BASE_URL_KEYS.map((key) => env[key]?.trim()).find(Boolean)
  const delegationToken = env.PROJECTS_DELEGATION_TOKEN?.trim()
  if (delegationToken) {
    const organizationId = env.PROJECTS_ORGANIZATION_ID?.trim()
    if (!organizationId || !envBaseUrl)
      return {
        data: null,
        error:
          'Delegated launches require PROJECTS_ORGANIZATION_ID and PROJECTS_API_URL.',
      }
    return {
      data: {
        baseUrl: envBaseUrl.replace(/\/$/, ''),
        organizationId,
        secretKey: '',
        delegationToken,
        apiUrl: env.API_URL?.trim() || undefined,
      },
      error: null,
    }
  }
  if (!envBaseUrl && stored)
    return {
      data: {
        baseUrl: stored.projectsApiUrl.replace(/\/$/, ''),
        organizationId: stored.organizationId,
        secretKey: stored.apiKey,
        apiUrl: stored.apiUrl,
      },
      error: null,
    }
  const organizationId = env.PROJECTS_ORGANIZATION_ID?.trim()
  if (!organizationId)
    return {
      data: null,
      error:
        'PROJECTS_ORGANIZATION_ID is not configured; run `eight76 login --org <id>`',
    }
  const secretKey =
    env.API_876_SECRET_KEY?.trim() || env.PROJECTS_INTERNAL_KEY?.trim()
  if (!secretKey)
    return {
      data: null,
      error:
        'API_876_SECRET_KEY (or PROJECTS_INTERNAL_KEY) is not configured; run `eight76 login --org <id>`',
    }
  const baseUrl = envBaseUrl ?? 'http://localhost:4030'
  return {
    data: {
      baseUrl: baseUrl.replace(/\/$/, ''),
      organizationId,
      secretKey,
      apiUrl: env.API_URL?.trim() || undefined,
    },
    error: null,
  }
}

export function createLaunchProjectsClient(
  config: LaunchProjectsConfig,
  options: {
    fetch?: typeof fetch
    credential?: ServiceCredential
  } = {}
): LaunchProjectsClient {
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis)
  const credential =
    options.credential ??
    (config.delegationToken
      ? {
          headersFor: async () => ({
            data: { authorization: `Bearer ${config.delegationToken}` },
            error: null,
          }),
        }
      : createProjectsServiceCredential({
          secretKey: config.secretKey,
          baseUrl: config.baseUrl,
          fetch: fetchImpl,
        }))
  const projects = createProjectsClient({
    baseUrl: config.baseUrl,
    credential,
    fetch: fetchImpl,
  })
  const org = config.organizationId
  const requestOptions = () => ({ signal: AbortSignal.timeout(15000) })
  function result<T, U>(
    value: {
      data: T | null
      error: {
        message: string
        code?: string
        param?: string
        description?: string
      } | null
    },
    select: (data: T) => U
  ): LaunchResult<U> {
    if (value.error || value.data === null)
      return {
        data: null,
        error: value.error
          ? [
              value.error.message,
              value.error.code && `code: ${value.error.code}`,
              value.error.param && `param: ${value.error.param}`,
              value.error.description,
            ]
              .filter(Boolean)
              .join(' | ')
          : 'Projects returned no data',
      }
    return { data: select(value.data), error: null }
  }
  return {
    async agentRouting() {
      return result(
        await projects.agentConfiguration.routing(org, requestOptions()),
        (data) => data
      )
    },
    async dispatchSupervisor(runId, input) {
      return result(
        await projects.delivery.dispatch.supervisor(
          org,
          runId,
          input,
          requestOptions()
        ),
        (data) => data
      )
    },
    async dispatchConfigure(runId, input) {
      return result(
        await projects.delivery.dispatch.configure(
          org,
          runId,
          input,
          requestOptions()
        ),
        (data) => data
      )
    },
    async dispatchClaim(runId, input) {
      return result(
        await projects.delivery.dispatch.claim(
          org,
          runId,
          input,
          requestOptions()
        ),
        (data) => data
      )
    },
    async dispatchList(runId, parentExecutionId) {
      return result(
        await projects.delivery.dispatch.list(
          org,
          runId,
          parentExecutionId,
          requestOptions()
        ),
        (data) => data
      )
    },
    async dispatchHeartbeat(runId, itemId, input) {
      return result(
        await projects.delivery.dispatch.heartbeat(
          org,
          runId,
          itemId,
          input,
          requestOptions()
        ),
        (data) => data
      )
    },
    async dispatchFinish(runId, itemId, input) {
      return result(
        await projects.delivery.dispatch.finish(
          org,
          runId,
          itemId,
          input,
          requestOptions()
        ),
        (data) => data
      )
    },
    async continuationBrief(
      runId,
      parentExecutionId,
      briefId,
      itemId,
      attemptNumber,
      summary
    ) {
      const original = await projects.delivery.briefs.retrieve(
        org,
        briefId,
        requestOptions()
      )
      if (original.error !== null)
        return { data: null, error: original.error.message }
      const key = `retry-${itemId}-${attemptNumber}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/-+$/g, '')
        .slice(0, 100)
      return result(
        await projects.delivery.briefs.create(
          org,
          runId,
          {
            key,
            kind: original.data.kind,
            title: original.data.title,
            bodyMarkdown: original.data.bodyMarkdown,
            objective: original.data.objective,
            scopePaths: original.data.scopePaths,
            forbiddenPaths: original.data.forbiddenPaths,
            predecessorBriefId: briefId,
            lineageKind: 'continuation',
            continuationReason: summary.slice(0, 1000),
            executionId: parentExecutionId,
          },
          requestOptions()
        ),
        ({ id }) => ({ id })
      )
    },
    async prepareDelegation(runId, input) {
      const role = executionRoleSchema.safeParse(input.role)
      if (!role.success) return { data: null, error: 'Invalid execution role.' }
      return result(
        await projects.delivery.delegation.prepare(
          org,
          runId,
          { ...input, role: role.data },
          requestOptions()
        ),
        (data) => data
      )
    },
    async exchangeClaim(claim) {
      return result(
        await projects.delivery.delegation.exchangeClaim(
          org,
          claim,
          requestOptions()
        ),
        (data) => data
      )
    },
    async bindRuntime(executionId, input) {
      return result(
        await projects.delivery.delegation.bind(
          org,
          executionId,
          input,
          requestOptions()
        ),
        (data) => data
      )
    },
    async sessionActivity(executionId) {
      return result(
        await projects.agentSessions.retrieve(
          org,
          executionId,
          requestOptions()
        ),
        ({ lastActivityAt, state, outcome, summary }) => ({
          lastActivityAt,
          state,
          outcome,
          summary,
        })
      )
    },
    apiVersion: () => apiVersion(config.baseUrl, fetchImpl),
    async finalReport(id) {
      // Scan report history newest-first until a final report with a result
      // appears: a newer interim or superseded report must not hide the
      // worker's final one.
      let startingAfter: string | undefined
      for (;;) {
        const response = await projects.delivery.executions.reports.list(
          org,
          id,
          { limit: 100, startingAfter }
        )
        const page = result(response, (list) => list)
        if (page.error !== null) return page
        const report = page.data.data.find((item) => item.status === 'final')
        if (report?.result)
          return {
            data: { result: report.result, summary: report.summary },
            error: null,
          }
        const cursor = page.data.data.at(-1)?.id
        if (!page.data.has_more || !cursor) return { data: null, error: null }
        startingAfter = cursor
      }
    },
    async createExecution(runId, input) {
      const role = executionRoleSchema.safeParse(input.role)
      if (!role.success) return { data: null, error: 'Invalid execution role' }
      return result(
        await projects.delivery.executions.create(
          org,
          runId,
          { ...input, role: role.data },
          requestOptions()
        ),
        ({ id }) => ({ id })
      )
    },
    async updateExecution(id, input) {
      return result(
        await projects.delivery.executions.update(
          org,
          id,
          input,
          requestOptions()
        ),
        ({ id }) => ({ id })
      )
    },
    async sessionUpdate(id, input) {
      return projects.agentSessions.update(org, id, input, requestOptions())
    },
    async issueDelegationToken(id, input) {
      return result(
        await projects.delivery.delegation.issue(
          org,
          id,
          input,
          requestOptions()
        ),
        ({ id, token, expiresAt }) => ({ id, token, expiresAt })
      )
    },
    async revokeDelegationToken(id) {
      return result(
        await projects.delivery.delegation.revoke(org, id, requestOptions()),
        ({ revoked }) => revoked
      )
    },
    async refreshDelegationToken(id, parentExecutionId, ttlSeconds) {
      return result(
        await projects.delivery.delegation.refresh(
          org,
          id,
          { parentExecutionId, ttlSeconds },
          requestOptions()
        ),
        ({ expiresAt }) => ({ expiresAt })
      )
    },
    async registerObserver(input) {
      return result(
        await projects.runtime.registerObserver(org, input, requestOptions()),
        ({ id }) => ({ id })
      )
    },
    async mintObserverCredential(id, input) {
      return result(
        await projects.runtime.mintObserverCredential(org, id, {
          ...requestOptions(),
          ttlSeconds: input.ttlSeconds,
        }),
        (data) => data
      )
    },
    async revokeObserverCredential(id) {
      return result(
        await projects.runtime.revokeObserverCredential(
          org,
          id,
          requestOptions()
        ),
        ({ revoked }) => revoked
      )
    },
    runtimeOtlpEndpoint() {
      return `${config.baseUrl}/v1/organizations/${encodeURIComponent(org)}/runtime/otlp`
    },
  }
}
