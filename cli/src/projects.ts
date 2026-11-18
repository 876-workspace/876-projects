import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'
import type { RuntimeEventIngest } from '@876/projects/runtime/envelope'
import { createProjectsClient } from '@876/projects'
import { clientIdentityHeaders } from '@876/projects/client-compat'

import { cliClientIdentity } from './version.js'

/** Projects SDK adapter for the credential calls the agent daemon makes per delegation. */

export type LaunchProjectsConfig = {
  baseUrl: string
  organizationId: string
}

export type LaunchTokenInput = {
  ttlSeconds?: number
  capabilities?: string[]
  createdByExecutionId?: string
}

export type LaunchResult<T> =
  | { data: T; error: null }
  | { data: null; error: string; status?: number; code?: string }

export type LaunchProjectsClient = {
  issueDelegationToken(
    executionId: string,
    input: LaunchTokenInput
  ): Promise<LaunchResult<{ id: string; token: string; expiresAt: number }>>
  revokeDelegationToken(tokenId: string): Promise<LaunchResult<boolean>>
  refreshDelegationToken(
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
    machineId?: string | null
  }): Promise<LaunchResult<{ id: string }>>
  mintObserverCredential(
    observerId: string,
    input: { ttlSeconds?: number }
  ): Promise<LaunchResult<{ id: string; token: string; expiresAt: number }>>
  revokeObserverCredential(credentialId: string): Promise<LaunchResult<boolean>>
  ingestRuntimeEvents(
    token: string,
    events: RuntimeEventIngest[]
  ): Promise<LaunchResult<{ accepted: number }>>
  /** Full URL of the runtime OTLP receiver for this organization. */
  runtimeOtlpEndpoint(): string
}

type RawLaunchError = {
  message?: string
  code?: string
  param?: string
  description?: string
}

function formatLaunchError(error: RawLaunchError): string {
  return [
    error.message,
    error.code && `code: ${error.code}`,
    error.param && `param: ${error.param}`,
    error.description,
  ]
    .filter(Boolean)
    .join(' | ')
}

function countAccepted(data: unknown): number | null {
  if (Array.isArray(data))
    return data.filter(
      (item) => !(item as { duplicate?: boolean } | null)?.duplicate
    ).length
  if (
    typeof data === 'object' &&
    data !== null &&
    'accepted' in data &&
    typeof (data as { accepted?: unknown }).accepted === 'number'
  )
    return (data as { accepted: number }).accepted
  return null
}

export function createLaunchProjectsClient(
  config: LaunchProjectsConfig,
  options: { fetch?: typeof fetch; credential: ServiceCredential }
): LaunchProjectsClient {
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis)
  const projects = createProjectsClient({
    baseUrl: config.baseUrl,
    credential: options.credential,
    fetch: fetchImpl,
    client: cliClientIdentity(),
  })
  const org = config.organizationId
  const runtimeBase = () =>
    `${config.baseUrl}/v1/organizations/${encodeURIComponent(org)}/runtime`
  const requestOptions = () => ({ signal: AbortSignal.timeout(15000) })
  function result<T, U>(
    value: {
      data: T | null
      error: RawLaunchError | null
    },
    select: (data: T) => U
  ): LaunchResult<U> {
    if (value.error || value.data === null)
      return {
        data: null,
        error: value.error
          ? formatLaunchError(value.error) || 'Projects returned an error'
          : 'Projects returned no data',
        ...(value.error?.code ? { code: value.error.code } : {}),
      }
    return { data: select(value.data), error: null }
  }
  return {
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
    async ingestRuntimeEvents(token, events) {
      let response: Response
      try {
        response = await fetchImpl(`${runtimeBase()}/events`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
            ...clientIdentityHeaders(cliClientIdentity()),
          },
          body: JSON.stringify({ events }),
          signal: AbortSignal.timeout(15000),
        })
      } catch (error) {
        return {
          data: null,
          error:
            error instanceof Error && error.message
              ? error.message
              : 'Network error',
        }
      }
      const payload = (await response.json().catch(() => null)) as {
        data?: unknown
        error?: RawLaunchError | string | null
      } | null
      const formattedError =
        typeof payload?.error === 'string'
          ? payload.error
          : payload?.error
            ? formatLaunchError(payload.error)
            : ''
      if (!response.ok)
        return {
          data: null,
          error: formattedError || `HTTP ${response.status}`,
          status: response.status,
        }
      if (payload?.error)
        return {
          data: null,
          error: formattedError || 'Projects returned an error',
        }
      const accepted = countAccepted(payload?.data)
      if (accepted === null)
        return { data: null, error: 'Projects returned no data' }
      return { data: { accepted }, error: null }
    },
    runtimeOtlpEndpoint() {
      return `${runtimeBase()}/otlp`
    },
  }
}
