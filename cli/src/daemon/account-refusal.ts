import type { AgentRouteHealth } from '@876/projects/route-health'
import { hostname } from 'node:os'

import type { UsageLedger } from './usage-ledger.js'
import { machineConfig } from './machine.js'

/** Record the recovery action and machine without publishing provider output. */
export async function authRefusalDetail(
  harness: string,
  detail: string,
  homeDir: string
): Promise<string> {
  if (
    harness !== 'codex' ||
    !/refresh token (?:was |has been )?(?:revoked|already used)/i.test(detail)
  )
    return detail
  const { label } = await machineConfig(homeDir).catch(() => ({
    label: hostname(),
  }))
  return `Codex refresh token revoked on ${label}. Sign in separately on that machine with codex login --device-auth.`
}

/** The newest record per scope across the server's and this machine's route health. */
function latestRoutes(routes: readonly AgentRouteHealth[]): AgentRouteHealth[] {
  const latest = new Map<string, AgentRouteHealth>()
  for (const route of routes) {
    const previous = latest.get(route.scopeKey)
    if (!previous || route.observedAt >= previous.observedAt)
      latest.set(route.scopeKey, route)
  }
  return [...latest.values()]
}

/**
 * The record of a billing or authentication refusal that still holds on an
 * account, or null. A later healthy record (a successful quota read or worker
 * run) replaces it.
 */
export function accountRefusal(
  routes: readonly AgentRouteHealth[],
  harness: string,
  accountRef: string | null | undefined
): AgentRouteHealth | null {
  if (!accountRef) return null
  return (
    latestRoutes(routes).find(
      (route) =>
        route.status === 'suspended' &&
        route.reason === 'auth' &&
        route.harnessKey === harness &&
        route.accountRef === accountRef
    ) ?? null
  )
}

/** The one-line error a delegate gives for a refused account. */
export function refusalMessage(
  account: string,
  record: AgentRouteHealth
): string {
  return `Account ${account} is refused: ${record.detail ?? 'authentication or billing refusal'}. Fix the account, run eight76 usage snapshot --refresh on its machine, then delegate again.`
}

/**
 * Clears a recorded refusal on an account after a successful quota read or
 * worker run. Returns true when a refusal was cleared.
 */
export async function clearAccountRefusal(
  ledger: Pick<UsageLedger, 'routes' | 'recordRoute'>,
  harness: string,
  accountRef: string | null | undefined,
  now: number,
  serverRoutes: readonly AgentRouteHealth[] = []
): Promise<boolean> {
  const routes = await ledger.routes().catch(() => [])
  const refusal = accountRefusal(
    [...serverRoutes, ...routes],
    harness,
    accountRef
  )
  if (!refusal || now <= refusal.observedAt) return false
  await ledger.recordRoute({
    ...refusal,
    status: 'healthy',
    observedByExecutionId: null,
    observedAt: now,
    updatedAt: now,
  })
  return true
}
