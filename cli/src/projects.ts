import type { Credentials } from './integration/credentials.js'
import { apiVersion } from './api-version.js'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'
import {
  createProjectsClient,
  createProjectsServiceCredential,
  executionRoleSchema,
} from '@876/projects'

/** Projects SDK adapter for harness launch lifecycle operations. */

export type LaunchProjectsConfig = {
  baseUrl: string
  organizationId: string
  secretKey: string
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
  harnessSessionId?: string
  rawModelIdentifier?: string
  rawReasoningEffort?: string
  startedAt?: number
}

export type LaunchExecutionUpdate = {
  status: 'running' | 'completed' | 'failed' | 'canceled'
  exitCode?: number | null
  terminationReason?: string | null
  finishedAt?: number | null
}

export type LaunchTokenInput = {
  ttlSeconds?: number
  capabilities?: string[]
  createdByExecutionId?: string
}

export type LaunchResult<T> =
  { data: T; error: null } | { data: null; error: string }

export type LaunchProjectsClient = {
  apiVersion?(): Promise<string>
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
    createProjectsServiceCredential({
      secretKey: config.secretKey,
      baseUrl: config.baseUrl,
      fetch: fetchImpl,
    })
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
    apiVersion: () => apiVersion(config.baseUrl, fetchImpl),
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
