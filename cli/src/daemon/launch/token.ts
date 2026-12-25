import { startDelegationRefresh } from '../credential-refresh.js'
import type { LaunchProjectsClient } from '../../projects.js'

const DEFAULT_TTL_SECONDS = 7200

/** Token lifetime: the maximum runtime in seconds, kept between a minute and a day. */
export function delegationTtlSeconds(maxRuntimeMs: number | undefined): number {
  return maxRuntimeMs
    ? Math.min(86400, Math.max(60, Math.ceil(maxRuntimeMs / 1000)))
    : DEFAULT_TTL_SECONDS
}

export type LaunchToken =
  | {
      ok: true
      token: {
        id: string
        token: string
        expiresAt: string | number
        extraCapabilities?: string[]
      }
      /** Stops keeping a nested launch's token alive. */
      stopRefresh: () => Promise<void>
    }
  | { ok: false; error: string }

/** Issues the worker's delegation token and keeps it alive for nested launches. */
export async function issueLaunchToken(params: {
  launch: Pick<
    LaunchProjectsClient,
    'issueDelegationToken' | 'refreshDelegationToken' | 'revokeDelegationToken'
  >
  executionId: string
  parentExecutionId: string | null
  maxRuntimeMs: number | undefined
  grants?: string[]
  capabilities?: string[]
  warnings: string[]
}): Promise<LaunchToken> {
  const { launch, executionId, parentExecutionId, warnings } = params
  const ttlSeconds = delegationTtlSeconds(params.maxRuntimeMs)
  const issued = await launch.issueDelegationToken(executionId, {
    ttlSeconds,
    createdByExecutionId: parentExecutionId ?? undefined,
    ...(params.grants ? { additionalCapabilities: params.grants } : {}),
    ...(params.capabilities ? { capabilities: params.capabilities } : {}),
  })
  if (issued.error || !issued.data)
    return {
      ok: false,
      error: `delegation token issuance failed: ${issued.error}`,
    }
  const token = issued.data
  const stopRefresh = parentExecutionId
    ? startDelegationRefresh(
        launch,
        token.id,
        parentExecutionId,
        ttlSeconds,
        token.expiresAt,
        warnings
      )
    : async () => {}
  return { ok: true, token, stopRefresh }
}
