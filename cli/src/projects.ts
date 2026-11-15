import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'
import type { RuntimeEventIngest } from '@876/projects/runtime/envelope'
import { createProjectsClient } from '@876/projects'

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
  { data: T; error: null } | { data: null; error: string }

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
  ingestRuntimeEvents?(
    credentialToken: string,
    events: RuntimeEventIngest[]
  ): Promise<LaunchResult<boolean>>
  /** Full URL of the runtime OTLP receiver for this organization. */
  runtimeOtlpEndpoint(): string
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
    async ingestRuntimeEvents(credentialToken, events) {
      if (events.length === 0) return { data: true, error: null }
      try {
        const response = await fetchImpl(
          `${config.baseUrl.replace(/\/+$/, '')}/v1/organizations/${encodeURIComponent(org)}/runtime/events`,
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${credentialToken}`,
            },
            body: JSON.stringify({ events }),
            signal: requestOptions().signal,
          }
        )
        const payload = (await response.json().catch(() => null)) as {
          error?: { message?: string; code?: string } | null
        } | null
        if (!response.ok || payload?.error)
          return {
            data: null,
            error:
              payload?.error?.message ??
              payload?.error?.code ??
              `HTTP ${response.status}`,
          }
        return { data: true, error: null }
      } catch (error) {
        return {
          data: null,
          error: error instanceof Error ? error.message : String(error),
        }
      }
    },
    runtimeOtlpEndpoint() {
      return `${config.baseUrl}/v1/organizations/${encodeURIComponent(org)}/runtime/otlp`
    },
  }
}
