import {
  createServiceCredential,
  type ServiceCredential,
} from '@876/core/service-auth/client'

/**
 * Minimal Projects client for the agent launcher. The full `@876/projects`
 * client is server-only (react-server condition); the launcher only needs
 * four delivery endpoints, so it speaks the same HTTP contract directly
 * while reusing the shared service credential (token exchange, caching).
 */

const PROJECTS_AUDIENCE = 'projects' as const

export type LaunchProjectsConfig = {
  baseUrl: string
  organizationId: string
  secretKey: string
  apiUrl: string | undefined
}

export type LaunchExecutionInput = {
  role: string
  parentExecutionId: string
  harnessKey: string
  briefId?: string
  stepId?: string
  harnessSessionId?: string
  rawModelIdentifier?: string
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

export function resolveLaunchProjectsConfig(
  env: Record<string, string | undefined> = process.env
): LaunchResult<LaunchProjectsConfig> {
  const organizationId = env.PROJECTS_ORGANIZATION_ID?.trim()
  if (!organizationId)
    return { data: null, error: 'PROJECTS_ORGANIZATION_ID is not configured' }
  const secretKey =
    env.API_876_SECRET_KEY?.trim() || env.PROJECTS_INTERNAL_KEY?.trim()
  if (!secretKey)
    return {
      data: null,
      error: 'API_876_SECRET_KEY (or PROJECTS_INTERNAL_KEY) is not configured',
    }
  const baseUrl =
    BASE_URL_KEYS.map((key) => env[key]?.trim()).find(Boolean) ??
    'http://localhost:4030'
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

function basePath(organizationId: string): string {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/delivery`
}

function errorMessage(payload: unknown, fallback: string): string {
  if (
    typeof payload === 'object' &&
    payload !== null &&
    'error' in payload &&
    typeof (payload as { error?: unknown }).error === 'object' &&
    (payload as { error?: { message?: unknown } }).error !== null
  ) {
    const message = (payload as { error: { message?: unknown } }).error.message
    if (typeof message === 'string' && message) return message
    const code = (payload as { error: { code?: unknown } }).error.code
    if (typeof code === 'string' && code) return code
  }
  return fallback
}

function stringField(value: unknown, field: string): LaunchResult<string> {
  return typeof value === 'string' && value
    ? { data: value, error: null }
    : { data: null, error: `Projects response is missing ${field}` }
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
    createServiceCredential({
      secretKey: config.secretKey,
      apiUrl: config.apiUrl,
    })
  const base = basePath(config.organizationId)
  const runtimeBase = `/v1/organizations/${encodeURIComponent(config.organizationId)}/runtime`

  async function call(
    method: 'POST' | 'PATCH',
    path: string,
    body: Record<string, unknown>
  ): Promise<LaunchResult<Record<string, unknown>>> {
    const headers = await credential.headersFor(PROJECTS_AUDIENCE)
    if (headers.error || !headers.data)
      return {
        data: null,
        error: headers.error?.message ?? 'service credential unavailable',
      }
    let response: Response
    try {
      response = await fetchImpl(`${config.baseUrl}${path}`, {
        method,
        headers: { ...headers.data, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      })
    } catch (error) {
      return {
        data: null,
        error: error instanceof Error ? error.message : 'Projects unreachable',
      }
    }
    let payload: unknown = null
    try {
      payload = await response.json()
    } catch {
      return {
        data: null,
        error: `Projects returned invalid JSON (HTTP ${response.status})`,
      }
    }
    if (!response.ok)
      return {
        data: null,
        error: errorMessage(
          payload,
          `Projects request failed (HTTP ${response.status})`
        ),
      }
    const data =
      typeof payload === 'object' && payload !== null && 'data' in payload
        ? (payload as { data: unknown }).data
        : payload
    if (typeof data !== 'object' || data === null)
      return { data: null, error: 'Projects response has no data object' }
    return { data: data as Record<string, unknown>, error: null }
  }

  return {
    async createExecution(runId, input) {
      const result = await call(
        'POST',
        `${base}/runs/${encodeURIComponent(runId)}/executions`,
        { ...input }
      )
      if (result.data === null) return { data: null, error: result.error }
      const id = stringField(result.data.id, 'execution id')
      if (id.data === null) return { data: null, error: id.error }
      return { data: { id: id.data }, error: null }
    },
    async updateExecution(executionId, input) {
      const result = await call(
        'PATCH',
        `${base}/executions/${encodeURIComponent(executionId)}`,
        { ...input }
      )
      if (result.data === null) return { data: null, error: result.error }
      const id = stringField(result.data.id, 'execution id')
      if (id.data === null) return { data: null, error: id.error }
      return { data: { id: id.data }, error: null }
    },
    async issueDelegationToken(executionId, input) {
      const result = await call(
        'POST',
        `${base}/executions/${encodeURIComponent(executionId)}/delegation-tokens`,
        { ...input }
      )
      if (result.data === null) return { data: null, error: result.error }
      const id = stringField(result.data.id, 'token id')
      if (id.data === null) return { data: null, error: id.error }
      const token = stringField(result.data.token, 'token')
      if (token.data === null) return { data: null, error: token.error }
      const expiresAt = result.data.expiresAt
      if (typeof expiresAt !== 'number')
        return {
          data: null,
          error: 'Projects response is missing token expiry',
        }
      return {
        data: { id: id.data, token: token.data, expiresAt },
        error: null,
      }
    },
    async revokeDelegationToken(tokenId) {
      const result = await call(
        'POST',
        `${base}/delegation-tokens/${encodeURIComponent(tokenId)}/revoke`,
        {}
      )
      if (result.data === null) return { data: null, error: result.error }
      return { data: result.data.revoked !== false, error: null }
    },
    async registerObserver(input) {
      const result = await call('POST', `${runtimeBase}/observers`, {
        ...input,
      })
      if (result.data === null) return { data: null, error: result.error }
      const id = stringField(result.data.id, 'observer id')
      if (id.data === null) return { data: null, error: id.error }
      return { data: { id: id.data }, error: null }
    },
    async mintObserverCredential(observerId, input) {
      const result = await call(
        'POST',
        `${runtimeBase}/observers/${encodeURIComponent(observerId)}/credentials`,
        { ...input }
      )
      if (result.data === null) return { data: null, error: result.error }
      const id = stringField(result.data.id, 'credential id')
      if (id.data === null) return { data: null, error: id.error }
      const token = stringField(result.data.token, 'credential')
      if (token.data === null) return { data: null, error: token.error }
      const expiresAt = result.data.expiresAt
      if (typeof expiresAt !== 'number')
        return {
          data: null,
          error: 'Projects response is missing credential expiry',
        }
      return {
        data: { id: id.data, token: token.data, expiresAt },
        error: null,
      }
    },
    async revokeObserverCredential(credentialId) {
      const result = await call(
        'POST',
        `${runtimeBase}/observer-credentials/${encodeURIComponent(credentialId)}/revoke`,
        {}
      )
      if (result.data === null) return { data: null, error: result.error }
      return { data: result.data.revoked !== false, error: null }
    },
    runtimeOtlpEndpoint() {
      return `${config.baseUrl}${runtimeBase}/otlp`
    },
  }
}
